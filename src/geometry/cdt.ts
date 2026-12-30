import type { Environment, Obstacle, Point } from './types';
import {
  GEOM_EPS,
  circumcenter,
  dist,
  inCircle,
  minAngleDeg,
  orient,
  pointInPolygonStrict,
  pointInTriangleStrict,
  segmentTriangleInteriorInterval,
  dot,
  sub,
} from './predicates';

/**
 * Constrained Delaunay Triangulation (CDT) with an optional Ruppert-style
 * circumcenter refinement variant (no constrained-segment splitting).
 *
 * The mesh keeps all triangles ever created (dead ones are flagged), so traces can
 * reference immutable triangle ids. Triangles are stored counter-clockwise (y-up).
 */

export type VertexKind = 'box' | 'obstacle' | 'steiner' | 'query';

export interface TVertex {
  id: number;
  x: number;
  y: number;
  kind: VertexKind;
  obstacle?: number;
}

export interface TriRec {
  id: number;
  v: [number, number, number];
  adj: [number, number, number];
  alive: boolean;
  blocked: boolean;
}

export interface CdtSnapshot {
  vertexCount: number;
  aliveTris: number[];
  constraints: [number, number][];
  newTris?: number[];
  highlightEdge?: [number, number];
  highlightPoint?: Point;
  highlightVertex?: number;
  highlightTris?: number[];
  raw?: boolean;
}

export interface CdtEvent {
  type: 'init' | 'insert-vertex' | 'recover-edge' | 'refine' | 'finalize';
  title: string;
  operation: string;
  changed: string;
  why: string;
  snapshot: CdtSnapshot;
  details?: string[];
  metrics?: Record<string, string | number>;
}

export interface CdtMeshData {
  width: number;
  height: number;
  vertices: TVertex[];
  triangles: TriRec[];
}

export interface RefinedTriangulation {
  mesh: CdtMeshData;
  aliveTriangles: number[];
  constraints: Map<string, [number, number]>;
  constraintList: [number, number][];
  blockedSet: Set<number>;
  freeTriangles: number[];
  steinerVertices: number[];
  events: CdtEvent[];
  minAngle: number;
  refinementInsertions: number;
  skippedSkinny: number;
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

interface BuildOptions {
  refine?: boolean;
  maxSteiner?: number;
  minAngleThreshold?: number;
  record?: boolean;
  queryPoints?: Point[];
  maxEvents?: number;
}

export class CDTBuilder {
  width: number;
  height: number;
  vertices: TVertex[] = [];
  tris: TriRec[] = [];
  constraints = new Map<string, [number, number]>();
  constraintList: [number, number][] = [];
  obstacles: Obstacle[];
  events: CdtEvent[] = [];
  record: boolean;
  private lastSnapshotKey = '';

  constructor(width: number, height: number, obstacles: Obstacle[], record = false) {
    this.width = width;
    this.height = height;
    this.obstacles = obstacles;
    this.record = record;
    this.initBox();
  }

  private isBlockedPoint(p: Point): boolean {
    for (const o of this.obstacles) {
      if (pointInPolygonStrict(p, o.vertices)) return true;
    }
    return false;
  }

  private addVertex(x: number, y: number, kind: VertexKind, obstacle?: number): number {
    const id = this.vertices.length;
    this.vertices.push({ id, x, y, kind, obstacle });
    return id;
  }

  private vert(id: number): Point {
    const v = this.vertices[id];
    return { x: v.x, y: v.y };
  }

  private initBox(): void {
    // Box corners: 0=(0,0), 1=(W,0), 2=(W,H), 3=(0,H)
    this.addVertex(0, 0, 'box');
    this.addVertex(this.width, 0, 'box');
    this.addVertex(this.width, this.height, 'box');
    this.addVertex(0, this.height, 'box');
    const t0 = this.addTriInternal(0, 1, 2);
    const t1 = this.addTriInternal(0, 2, 3);
    // Shared diagonal is edge (0,2)
    this.linkAcross(0, 2, 1, t0, 2, t1);
    // Box edges as constraints
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ] as [number, number][]) {
      this.addConstraint(a, b);
    }
  }

  private addTriInternal(a: number, b: number, c: number, blockedOverride?: boolean): number {
    const pa = this.vert(a);
    const pb = this.vert(b);
    const pc = this.vert(c);
    let verts: [number, number, number] = [a, b, c];
    if (orient(pa, pb, pc) < 0) {
      verts = [a, c, b];
    }
    const id = this.tris.length;
    const p0 = this.vert(verts[0]);
    const p1 = this.vert(verts[1]);
    const p2 = this.vert(verts[2]);
    const centroid = { x: (p0.x + p1.x + p2.x) / 3, y: (p0.y + p1.y + p2.y) / 3 };
    const blocked = blockedOverride ?? this.isBlockedPoint(centroid);
    this.tris.push({ id, v: verts, adj: [-1, -1, -1], alive: true, blocked });
    return id;
  }

  private linkAcross(u: number, v: number, _w: number, tA: number, edgeA: number, tB: number): void {
    const t = this.tris[tA];
    const idx = this.edgeIndex(t, u, v);
    if (idx !== edgeA) {
      // caller's index hint was wrong; still link correctly
    }
    t.adj[idx] = tB;
    const tb = this.tris[tB];
    const j = this.edgeIndex(tb, u, v);
    tb.adj[j] = tA;
  }

  private edgeIndex(t: TriRec, u: number, v: number): number {
    for (let i = 0; i < 3; i++) {
      const a = t.v[i];
      const b = t.v[(i + 1) % 3];
      if ((a === u && b === v) || (a === v && b === u)) return i;
    }
    throw new Error(`edge (${u},${v}) not in triangle ${t.id}`);
  }

  private setAdj(triId: number, u: number, v: number, neighbor: number): void {
    const t = this.tris[triId];
    const idx = this.edgeIndex(t, u, v);
    t.adj[idx] = neighbor;
  }

  private replaceAdj(neighborId: number, oldTri: number, newTri: number): void {
    if (neighborId < 0) return;
    const n = this.tris[neighborId];
    for (let i = 0; i < 3; i++) {
      if (n.adj[i] === oldTri) {
        n.adj[i] = newTri;
        return;
      }
    }
  }

  private addConstraint(a: number, b: number): void {
    const key = edgeKey(a, b);
    if (!this.constraints.has(key)) {
      this.constraints.set(key, [a, b]);
      this.constraintList.push([a, b]);
    }
  }

  private isConstraintEdge(u: number, v: number): boolean {
    return this.constraints.has(edgeKey(u, v));
  }

  // ---------- Point location & insertion ----------

  private locate(p: Point): { tri: number; onEdge: [number, number] | null; onEdgeTri2?: number } | null {
    for (const t of this.tris) {
      if (!t.alive) continue;
      const a = this.vert(t.v[0]);
      const b = this.vert(t.v[1]);
      const c = this.vert(t.v[2]);
      const o0 = orient(a, b, p);
      const o1 = orient(b, c, p);
      const o2 = orient(c, a, p);
      const eps = 1e-8;
      if (o0 >= -eps && o1 >= -eps && o2 >= -eps) {
        // Check if on an edge
        const zeros: number[] = [];
        if (Math.abs(o0) <= eps) zeros.push(0);
        if (Math.abs(o1) <= eps) zeros.push(1);
        if (Math.abs(o2) <= eps) zeros.push(2);
        // If near a vertex, treat as existing vertex
        if (zeros.length >= 2) return { tri: t.id, onEdge: null };
        if (zeros.length === 1) {
          const ei = zeros[0];
          const u = t.v[ei];
          const v = t.v[(ei + 1) % 3];
          return { tri: t.id, onEdge: [u, v], onEdgeTri2: t.adj[ei] };
        }
        return { tri: t.id, onEdge: null };
      }
    }
    return null;
  }

  private findExistingVertex(p: Point, eps = 1e-7): number | null {
    for (const v of this.vertices) {
      if (Math.abs(v.x - p.x) <= eps && Math.abs(v.y - p.y) <= eps) return v.id;
    }
    return null;
  }

  /**
   * Insert a point into the current constrained Delaunay triangulation.
   * Returns the vertex id and the new triangle ids.
   */
  insertPoint(p: Point, kind: VertexKind, obstacle?: number): { vertex: number; existed: boolean; newTris: number[] } {
    const existing = this.findExistingVertex(p);
    if (existing !== null) {
      return { vertex: existing, existed: true, newTris: [] };
    }
    const loc = this.locate(p);
    if (!loc) {
      throw new Error('point outside triangulation domain');
    }
    const vid = this.addVertex(p.x, p.y, kind, obstacle);
    const t = this.tris[loc.tri];
    if (!t.alive) throw new Error('located dead triangle');
    if (loc.onEdge) {
      const [u, v] = loc.onEdge;
      const newTris = this.splitEdgeWithPoint(t.id, u, v, vid);
      this.legalizeAll();
      return { vertex: vid, existed: false, newTris };
    }
    // Check near a vertex (should have been caught by findExistingVertex)
    for (const tv of t.v) {
      const q = this.vert(tv);
      if (dist(q, p) < 1e-7) {
        // revert the added vertex
        this.vertices.pop();
        return { vertex: tv, existed: true, newTris: [] };
      }
    }
    const a = t.v[0];
    const b = t.v[1];
    const c = t.v[2];
    const nAB = t.adj[0];
    const nBC = t.adj[1];
    const nCA = t.adj[2];
    t.alive = false;
    const t0 = this.addTriInternal(a, b, vid);
    const t1 = this.addTriInternal(b, c, vid);
    const t2 = this.addTriInternal(c, a, vid);
    // link inner
    const link = (ta: number, tb: number) => {
      const A = this.tris[ta];
      const B = this.tris[tb];
      const shared = A.v.filter((x) => B.v.includes(x));
      if (shared.length === 2) {
        this.setAdj(ta, shared[0], shared[1], tb);
        this.setAdj(tb, shared[0], shared[1], ta);
      }
    };
    link(t0, t1);
    link(t1, t2);
    link(t2, t0);
    // link outer
    this.setAdj(t0, a, b, nAB);
    if (nAB >= 0) this.replaceAdj(nAB, t.id, t0);
    this.setAdj(t1, b, c, nBC);
    if (nBC >= 0) this.replaceAdj(nBC, t.id, t1);
    this.setAdj(t2, c, a, nCA);
    if (nCA >= 0) this.replaceAdj(nCA, t.id, t2);
    this.legalizeAll();
    return { vertex: vid, existed: false, newTris: [t0, t1, t2] };
  }

  private splitEdgeWithPoint(triId: number, u: number, v: number, p: number): number[] {
    const t = this.tris[triId];
    const ei = this.edgeIndex(t, u, v);
    const a = t.v[ei];
    const b = t.v[(ei + 1) % 3];
    const w = t.v[(ei + 2) % 3];
    // make sure orientation: triangle (a,b,w) is CCW
    const nAcross = t.adj[ei];
    const wOpp = (ei + 1) % 3;
    const wPrev = (ei + 2) % 3;
    // edges of t: ei: a-b, wOpp: b-w, wPrev: w-a
    const n_bw = t.adj[wOpp];
    const n_wa = t.adj[wPrev];
    const newIds: number[] = [];
    t.alive = false;
    const tA = this.addTriInternal(a, p, w);
    const tB = this.addTriInternal(p, b, w);
    newIds.push(tA, tB);
    // inner tA-tB share (p,w)
    this.setAdj(tA, p, w, tB);
    this.setAdj(tB, p, w, tA);
    // outer for tA: (a,p) -> neighbor across (a,b) portion, (w,a) -> n_wa
    this.setAdj(tA, w, a, n_wa);
    if (n_wa >= 0) this.replaceAdj(n_wa, triId, tA);
    this.setAdj(tB, b, w, n_bw);
    if (n_bw >= 0) this.replaceAdj(n_bw, triId, tB);
    // If the original edge was a constrained (obstacle/box) edge, split the constraint.
    const wasConstraint = this.isConstraintEdge(a, b);
    if (wasConstraint) {
      const key = edgeKey(a, b);
      this.constraints.delete(key);
      this.constraintList = this.constraintList.filter(([x, y]) => edgeKey(x, y) !== key);
      this.addConstraint(a, p);
      this.addConstraint(p, b);
    }
    // portion across (a,b): shared (a,p) with neighbor across; if none -> -1
    // neighbor across original edge (a,b) has edge (b,a)
    let tC = -1;
    let tD = -1;
    if (nAcross >= 0) {
      const tn = this.tris[nAcross];
      const j = this.edgeIndex(tn, b, a);
      const z = tn.v[(j + 2) % 3];
      const n_az = tn.adj[(j + 1) % 3]; // edge (a,z)
      const n_zb = tn.adj[(j + 2) % 3]; // edge (z,b)
      tn.alive = false;
      tC = this.addTriInternal(b, p, z);
      tD = this.addTriInternal(p, a, z);
      newIds.push(tC, tD);
      this.setAdj(tC, p, z, tD);
      this.setAdj(tD, p, z, tC);
      // tC edges: (b,p) -> tB, (p,z)->tD, (z,b)->n_zb
      this.setAdj(tC, b, p, tB);
      this.setAdj(tB, p, b, tC);
      this.setAdj(tC, z, b, n_zb);
      if (n_zb >= 0) this.replaceAdj(n_zb, nAcross, tC);
      // tD edges: (p,a)->tA, (a,z)->n_az, (z,p)->tC
      this.setAdj(tD, p, a, tA);
      this.setAdj(tA, a, p, tD);
      this.setAdj(tD, a, z, n_az);
      if (n_az >= 0) this.replaceAdj(n_az, nAcross, tD);
      // constraint preservation on split edge? original edge wasn't constraint usually
    } else {
      this.setAdj(tA, a, p, -1);
      this.setAdj(tB, p, b, -1);
    }
    return newIds;
  }

  /** Global Lawson legalization: flip illegal non-constraint edges until stable. */
  legalizeAll(): void {
    let changed = true;
    let guard = 0;
    while (changed && guard < 20000) {
      changed = false;
      guard++;
      const ids = this.tris.length;
      for (let tid = 0; tid < ids; tid++) {
        const t = this.tris[tid];
        if (!t.alive) continue;
        for (let e = 0; e < 3; e++) {
          if (!t.alive) break;
          const nb = t.adj[e];
          if (nb < 0 || nb < tid) continue; // process each internal edge once
          const tn = this.tris[nb];
          if (!tn.alive) continue;
          const u = t.v[e];
          const v = t.v[(e + 1) % 3];
          if (this.isConstraintEdge(u, v)) continue;
          // find opposite vertex in tn
          const j = this.edgeIndex(tn, u, v);
          const w = t.v[(e + 2) % 3];
          const z = tn.v[(j + 2) % 3];
          if (w === z) continue;
          const pw = this.vert(w);
          const pz = this.vert(z);
          if (!this.quadConvex(u, v, w, z)) continue;
          const pu = this.vert(u);
          const pv = this.vert(v);
          // t is CCW (u,v,w) -> tn is CCW (v,u,z)
          if (inCircle(pu, pv, pw, pz) > 1e-9) {
            this.flipEdge(tid, e, nb, j, u, v, w, z);
            changed = true;
            break;
          }
        }
      }
    }
  }

  private quadConvex(u: number, v: number, w: number, z: number): boolean {
    const pw = this.vert(w);
    const pz = this.vert(z);
    const pu = this.vert(u);
    const pv = this.vert(v);
    // new diagonal w-z must lie inside the quad: u and v on opposite sides of w-z
    const o1 = orient(pw, pz, pu);
    const o2 = orient(pw, pz, pv);
    return (o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9);
  }

  private flipEdge(
    t1Id: number,
    e: number,
    t2Id: number,
    j: number,
    u: number,
    v: number,
    w: number,
    z: number,
  ): void {
    // t1 = (u,v,w); t2 = (v,u,z)
    const t1 = this.tris[t1Id];
    const t2 = this.tris[t2Id];
    const n_bw = t1.adj[(e + 1) % 3]; // across (v,w)
    const n_wu = t1.adj[(e + 2) % 3]; // across (w,u)
    const n_uz = t2.adj[(j + 1) % 3]; // across (u,z)
    const n_zv = t2.adj[(j + 2) % 3]; // across (z,v)
    t1.alive = false;
    t2.alive = false;
    // New triangles: tA=(u,z,w), tB=(v,w,z)  (verified CCW when quad convex)
    const tA = this.addTriInternal(u, z, w);
    const tB = this.addTriInternal(v, w, z);
    // tA edges: (u,z)->n_uz, (z,w)->tB, (w,u)->n_wu
    this.setAdj(tA, u, z, n_uz);
    this.setAdj(tA, z, w, tB);
    this.setAdj(tA, w, u, n_wu);
    this.setAdj(tB, v, w, n_bw);
    this.setAdj(tB, w, z, tA);
    this.setAdj(tB, z, v, n_zv);
    if (n_uz >= 0) this.replaceAdj(n_uz, t2Id, tA);
    if (n_wu >= 0) this.replaceAdj(n_wu, t1Id, tA);
    if (n_bw >= 0) this.replaceAdj(n_bw, t1Id, tB);
    if (n_zv >= 0) this.replaceAdj(n_zv, t2Id, tB);
  }

  // ---------- Constraint recovery ----------

  hasEdgeBetween(a: number, b: number): { tri: number; neighbor: number } | null {
    for (const t of this.tris) {
      if (!t.alive) continue;
      for (let i = 0; i < 3; i++) {
        const u = t.v[i];
        const v = t.v[(i + 1) % 3];
        if ((u === a && v === b) || (u === b && v === a)) {
          return { tri: t.id, neighbor: t.adj[i] };
        }
      }
    }
    return null;
  }

  recoverConstraint(a: number, b: number): { already: boolean; removed: number[]; added: number[]; traversed: number[] } {
    const existing = this.hasEdgeBetween(a, b);
    if (existing) {
      this.addConstraint(a, b);
      return { already: true, removed: [], added: [], traversed: [] };
    }
    const pa = this.vert(a);
    const pb = this.vert(b);
    // Collect triangles whose interior is crossed by open segment a->b.
    const traversed: { tid: number; t0: number; t1: number }[] = [];
    for (const t of this.tris) {
      if (!t.alive) continue;
      const p0 = this.vert(t.v[0]);
      const p1 = this.vert(t.v[1]);
      const p2 = this.vert(t.v[2]);
      const iv = segmentTriangleInteriorInterval(pa, pb, p0, p1, p2);
      if (iv) traversed.push({ tid: t.id, t0: iv[0], t1: iv[1] });
    }
    traversed.sort((x, y) => x.t1 - y.t1);
    const removedSet = new Set(traversed.map((x) => x.tid));
    if (removedSet.size === 0) {
      // Degenerate: segment lies along existing edges. If a chain of edges connects a to b
      // collinearly, mark those edges as constraints.
      const chain = this.findCollinearChain(a, b);
      if (chain) {
        for (const [u, v] of chain) this.addConstraint(u, v);
        return { already: false, removed: [], added: [], traversed: [] };
      }
      throw new Error(`constraint recovery failed: no triangle crossed for (${a},${b})`);
    }
    // Build directed boundary of the hole (removed triangles CCW -> boundary edges CCW around hole).
    const nextMap = new Map<number, { to: number; outside: number }>();
    const boundaryOut: { u: number; v: number; outside: number }[] = [];
    for (const tid of removedSet) {
      const t = this.tris[tid];
      for (let i = 0; i < 3; i++) {
        const u = t.v[i];
        const v = t.v[(i + 1) % 3];
        const nb = t.adj[i];
        if (nb < 0 || !removedSet.has(nb)) {
          boundaryOut.push({ u, v, outside: nb });
          nextMap.set(u, { to: v, outside: nb });
        }
      }
    }
    // Follow boundary cycle starting from vertex a until back to a.
    const cycle: { to: number; outside: number }[] = [];
    const cycleVerts: number[] = [a];
    let cur = a;
    const seen = new Set<number>();
    for (let step = 0; step < boundaryOut.length + 5; step++) {
      const nx = nextMap.get(cur);
      if (!nx) break;
      seen.add(cur);
      cycle.push(nx);
      cycleVerts.push(nx.to);
      cur = nx.to;
      if (cur === a) break;
    }
    if (cur !== a) {
      throw new Error(`constraint recovery failed: hole boundary is not a single cycle for (${a},${b})`);
    }
    // Find vertex b on cycle
    let bIdx = -1;
    for (let i = 0; i < cycleVerts.length - 1; i++) {
      if (cycleVerts[i] === b) {
        bIdx = i;
        break;
      }
    }
    if (bIdx < 0) {
      throw new Error(`constraint recovery failed: endpoint b not on hole boundary for (${a},${b})`);
    }
    // Chain 1: cycleVerts[0..bIdx] (a ... b). Chain 2: cycleVerts[bIdx..end-1] then back to a (b ... a).
    const chain1 = cycleVerts.slice(0, bIdx + 1); // a -> b
    const chain2 = cycleVerts.slice(bIdx, cycleVerts.length - 1); // b -> a
    // Polygon 1 = chain1 + (b->a); polygon 2 = chain2 + (a->b). Both should be CCW? Let's compute and normalize.
    const poly1 = [...chain1];
    const poly2 = [...chain2];
    // Remove old triangles
    for (const tid of removedSet) {
      const t = this.tris[tid];
      t.alive = false;
    }
    // Outside boundary edges for relinking; they must connect to new triangles.
    const outsideEdges = new Map<string, number>(); // edge key -> outside tri
    for (const be of boundaryOut) {
      outsideEdges.set(edgeKey(be.u, be.v), be.outside);
    }
    const added: number[] = [];
    const addPolygon = (poly: number[]) => {
      let pts = poly.filter((v, i) => v !== poly[(i + 1) % poly.length]);
      if (pts.length < 3) return;
      // determine orientation
      let area = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = this.vert(pts[i]);
        const q = this.vert(pts[(i + 1) % pts.length]);
        area += p.x * q.y - q.x * p.y;
      }
      if (area < 0) pts = [...pts].reverse();
      const tris = earClip(pts);
      for (const [x, y, z] of tris) {
        const tid = this.addTriInternal(x, y, z);
        added.push(tid);
      }
    };
    addPolygon(poly1);
    addPolygon(poly2);
    // Link adjacency: map every edge of new triangles
    const edgeToTri = new Map<string, { tid: number; edge: number }>();
    for (const tid of added) {
      const t = this.tris[tid];
      for (let i = 0; i < 3; i++) {
        const key = edgeKey(t.v[i], t.v[(i + 1) % 3]);
        const prev = edgeToTri.get(key);
        if (prev) {
          // internal shared edge
          t.adj[i] = prev.tid;
          this.tris[prev.tid].adj[prev.edge] = tid;
        } else {
          edgeToTri.set(key, { tid, edge: i });
        }
      }
    }
    // Link boundary edges to outside neighbors
    for (const tid of added) {
      const t = this.tris[tid];
      for (let i = 0; i < 3; i++) {
        const key = edgeKey(t.v[i], t.v[(i + 1) % 3]);
        const outside = outsideEdges.get(key);
        if (outside !== undefined) {
          t.adj[i] = outside;
          if (outside >= 0) {
            const nt = this.tris[outside];
            for (let k = 0; k < 3; k++) {
              if (nt.adj[k] !== -1) continue;
              const ku = edgeKey(nt.v[k], nt.v[(k + 1) % 3]);
              if (ku === key) nt.adj[k] = tid;
            }
          }
        }
      }
    }
    // Fix outside neighbor refs that might still point to dead triangles
    for (const be of boundaryOut) {
      if (be.outside >= 0) {
        const nt = this.tris[be.outside];
        const key = edgeKey(be.u, be.v);
        for (let k = 0; k < 3; k++) {
          if (edgeKey(nt.v[k], nt.v[(k + 1) % 3]) === key) {
            if (nt.adj[k] < 0 || !this.tris[nt.adj[k]]?.alive) {
              const found = edgeToTri.get(key);
              if (found) nt.adj[k] = found.tid;
            }
          }
        }
      }
    }
    this.addConstraint(a, b);
    // Mark constraint edge as present and never flip it.
    this.legalizeAll();
    // The constraint edge (a,b) must exist now.
    const has = this.hasEdgeBetween(a, b);
    if (!has) {
      throw new Error(`constraint recovery failed: edge (${a},${b}) missing after retriangulation`);
    }
    return { already: false, removed: [...removedSet], added, traversed: traversed.map((x) => x.tid) };
  }

  private findCollinearChain(a: number, b: number): [number, number][] | null {
    // BFS along existing edges where vertices lie on segment ab
    const pa = this.vert(a);
    const pb = this.vert(b);
    const onSeg = new Set<number>();
    for (const v of this.vertices) {
      const p = { x: v.x, y: v.y };
      if (Math.abs(orient(pa, pb, p)) < 1e-7) {
        const t = dot(sub(p, pa), sub(pb, pa)) / dot(sub(pb, pa), sub(pb, pa));
        if (t >= -1e-7 && t <= 1 + 1e-7) onSeg.add(v.id);
      }
    }
    const edges: [number, number][] = [];
    const visited = new Set<number>([a]);
    const queue = [a];
    while (queue.length) {
      const u = queue.shift()!;
      if (u === b) break;
      for (const t of this.tris) {
        if (!t.alive) continue;
        for (let i = 0; i < 3; i++) {
          const x = t.v[i];
          const y = t.v[(i + 1) % 3];
          if (x === u && onSeg.has(y) && !visited.has(y)) {
            visited.add(y);
            queue.push(y);
            edges.push([x, y]);
          } else if (y === u && onSeg.has(x) && !visited.has(x)) {
            visited.add(x);
            queue.push(x);
            edges.push([y, x]);
          }
        }
      }
    }
    return visited.has(b) ? edges : null;
  }

  /** Recompute blocked classification for all alive triangles. */
  reclassify(): void {
    for (const t of this.tris) {
      if (!t.alive) continue;
      const p0 = this.vert(t.v[0]);
      const p1 = this.vert(t.v[1]);
      const p2 = this.vert(t.v[2]);
      const centroid = { x: (p0.x + p1.x + p2.x) / 3, y: (p0.y + p1.y + p2.y) / 3 };
      t.blocked = this.isBlockedPoint(centroid);
    }
  }

  snapshot(extra?: Partial<CdtSnapshot>): CdtSnapshot {
    const aliveTris = this.tris.filter((t) => t.alive).map((t) => t.id);
    return {
      vertexCount: this.vertices.length,
      aliveTris,
      constraints: [...this.constraintList],
      ...extra,
    };
  }

  pushEvent(
    type: CdtEvent['type'],
    title: string,
    operation: string,
    changed: string,
    why: string,
    snapshotExtra?: Partial<CdtSnapshot>,
    details?: string[],
    metrics?: Record<string, string | number>,
  ): void {
    if (!this.record) return;
    this.events.push({
      type,
      title,
      operation,
      changed,
      why,
      snapshot: this.snapshot(snapshotExtra),
      details,
      metrics,
    });
  }

  /** Check whether a candidate Steiner point encroaches any constraint segment. */
  private encroachesConstraint(p: Point, eps = 1e-7): boolean {
    for (const [a, b] of this.constraintList) {
      const pa = this.vert(a);
      const pb = this.vert(b);
      // Inside the diametral circle of segment ab?
      const d = dot(sub(p, pa), sub(p, pb));
      if (d < -eps * eps) return true;
    }
    return false;
  }

  /**
   * Ruppert-style Delaunay refinement (conforming variant).
   * For the skinniest free triangle we compute its circumcenter. If the circumcenter
   * encroaches a constrained segment (obstacle/box edge) or lies outside the free
   * domain, the constrained segment is split at its midpoint (standard Ruppert step).
   * Otherwise the circumcenter is inserted as a Steiner point. Segments shorter than
   * a minimum length are not split, and the total number of insertions is capped.
   */
  refine(opts: { maxSteiner?: number; minAngleThreshold?: number; queryPoints?: Point[]; minSplitLen?: number }): {
    insertions: number;
    skipped: number;
    minAngle: number;
  } {
    const maxSteiner = opts.maxSteiner ?? 160;
    const threshold = opts.minAngleThreshold ?? 20;
    const minSplitLen = opts.minSplitLen ?? 1.2;
    let insertions = 0;
    let skipped = 0;
    const rejected: Point[] = [];
    const wasRecording = this.record;

    while (insertions < maxSteiner) {
      this.reclassify();
      // find skinniest free triangle whose candidate is not rejected
      let best: { tid: number; angle: number; cc: Point; triVertices: [number, number, number] } | null = null;
      let candidateCount = 0;
      for (const t of this.tris) {
        if (!t.alive || t.blocked) continue;
        const p0 = this.vert(t.v[0]);
        const p1 = this.vert(t.v[1]);
        const p2 = this.vert(t.v[2]);
        const ang = minAngleDeg(p0, p1, p2);
        if (ang >= threshold) continue;
        candidateCount++;
        if (best && ang >= best.angle) continue;
        const cc = circumcenter(p0, p1, p2);
        if (rejected.some((r) => dist(r, cc) < 0.2)) continue;
        best = { tid: t.id, angle: ang, cc, triVertices: [t.v[0], t.v[1], t.v[2]] };
      }
      if (!best) {
        skipped = candidateCount;
        break;
      }
      const cc = best.cc;
      // Encroached constraints?
      const encroached: { a: number; b: number; len: number; amount: number }[] = [];
      for (const [a, b] of this.constraintList) {
        const pa = this.vert(a);
        const pb = this.vert(b);
        const d = dot(sub(cc, pa), sub(cc, pb));
        if (d < 0) {
          encroached.push({ a, b, len: dist(pa, pb), amount: -d });
        }
      }
      const ccInside = cc.x > 0.2 && cc.x < this.width - 0.2 && cc.y > 0.2 && cc.y < this.height - 0.2 && !this.isBlockedPoint(cc);

      // Choose action: split an encroached constraint if any, otherwise insert circumcenter.
      if (encroached.length > 0 || !ccInside) {
        // prefer shortest splittable encroached segment (Ruppert-ish) to keep mesh balanced
        const splittable = encroached.filter((e) => e.len >= minSplitLen).sort((x, y) => y.amount - x.amount);
        if (splittable.length === 0) {
          rejected.push(cc);
          continue;
        }
        const e = splittable[0];
        const pa = this.vert(e.a);
        const pb = this.vert(e.b);
        const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
        // avoid coinciding with an existing vertex
        if (this.findExistingVertex(mid) !== null) {
          rejected.push(cc);
          continue;
        }
        // Split the constraint at its midpoint. insertPoint detects the on-edge case
        // and splitEdgeWithPoint updates constraint bookkeeping.
        const res = this.insertPoint(mid, 'steiner');
        if (res.existed) {
          rejected.push(cc);
          continue;
        }
        insertions++;
        rejected.length = 0;
        if (wasRecording) {
          this.pushEvent(
            'refine',
            `پالایش روپرت — شکستن یال اجباری #${insertions}`,
            `مرکز دایرهٔ محیطی مثلث باریک #${best.tid} (زاویه ${best.angle.toFixed(1)}°) روی یال اجباری (${e.a}, ${e.b}) افتاد؛ یال در نقطهٔ میانی شکسته شد.`,
            `یال اجباری (${e.a}, ${e.b}) با دو یال (${e.a}, ${res.vertex}) و (${res.vertex}, ${e.b}) جایگزین شد؛ ${res.newTris.length} مثلث جدید ساخته شد.`,
            'در الگوریتم روپرت اگر نقطهٔ درج‌شونده یال اجباری را نقض کند (داخل دایرهٔ قطری آن باشد)، ابتدا یال در نقطهٔ میانی شکسته می‌شود تا مش منطبق بماند.',
            {
              newTris: res.newTris.filter((id) => this.tris[id]?.alive),
              highlightPoint: mid,
              highlightTris: [best.tid],
              highlightEdge: [e.a, e.b],
              highlightVertex: res.vertex,
              raw: false,
            },
            [
              `طول یال اجباری پیش از شکستن: ${e.len.toFixed(2)}`,
              `نقطهٔ میانی: (${mid.x.toFixed(2)}, ${mid.y.toFixed(2)})`,
              `کمینه زاویهٔ مثلث باریک: ${best.angle.toFixed(1)}°`,
            ],
            {
              insertions,
              triangles: this.tris.filter((t) => t.alive).length,
              minAngleBefore: Number(best.angle.toFixed(1)),
            },
          );
        }
        continue;
      }
      // Insert circumcenter as Steiner point
      let tooClose = false;
      for (const v of this.vertices) {
        if (dist({ x: v.x, y: v.y }, cc) < 0.35) {
          tooClose = true;
          break;
        }
      }
      if (tooClose || dist(cc, this.vert(best.triVertices[0])) < 0.5) {
        rejected.push(cc);
        continue;
      }
      const res = this.insertPoint(cc, 'steiner');
      if (res.existed) {
        rejected.push(cc);
        continue;
      }
      insertions++;
      rejected.length = 0;
      if (wasRecording) {
        const newTris = res.newTris.filter((id) => this.tris[id]?.alive);
        this.pushEvent(
          'refine',
          `پالایش روپرت — درج نقطه اشتاینر #${insertions}`,
          `درج مرکز دایرهٔ محیطی مثلث باریک #${best.tid} با کمینه زاویه ${best.angle.toFixed(1)}°.`,
          `یک رأس اشتاینر جدید (id=${res.vertex}) و ${newTris.length} مثلث جدید اضافه شد.`,
          'مثلث باریک با درج نقطهٔ اشتاینر در مرکز دایرهٔ محیطی خوش‌شکل‌تر می‌شود.',
          {
            newTris,
            highlightPoint: cc,
            highlightTris: [best.tid],
            highlightVertex: res.vertex,
            raw: false,
          },
          [
            `مرکز دایرهٔ محیطی: (${cc.x.toFixed(2)}, ${cc.y.toFixed(2)})`,
            `کمینه زاویهٔ مثلث پیش از درج: ${best.angle.toFixed(1)}°`,
            `آستانهٔ خوش‌شکلی: ${threshold}°`,
          ],
          {
            insertions,
            triangles: this.tris.filter((t) => t.alive).length,
            minAngleBefore: Number(best.angle.toFixed(1)),
          },
        );
      }
    }
    this.reclassify();
    // Query points inserted after refinement (not obstacle vertices; extension beyond paper domain)
    if (opts.queryPoints) {
      let qi = 0;
      for (const q of opts.queryPoints) {
        qi++;
        const r = this.insertPoint(q, 'query');
        if (wasRecording && !r.existed) {
          this.pushEvent(
            'insert-vertex',
            `درج نقطهٔ پرس‌وجو (${qi === 1 ? 'مبدأ' : 'مقصد'})`,
            `نقطهٔ ${qi === 1 ? 'مبدأ' : 'مقصد'} به‌عنوان رأس مکمل مثلث‌بندی درج شد (id=${r.vertex}).`,
            `یک رأس پرس‌وجو اضافه شد؛ این حالت توسعه‌ای فراتر از دامنهٔ مقاله (مبدأ/مقصد روی رأس موانع) است.`,
            'برای آن‌که پرس‌وجو از نقطهٔ آزاد ممکن باشد، نقطه به مثلث‌بندی و گراف اضافه می‌شود.',
            { newTris: r.newTris.filter((id) => this.tris[id]?.alive), highlightVertex: r.vertex, raw: false },
          );
        }
      }
      this.reclassify();
    }
    const finalAlive = this.tris.filter((t) => t.alive);
    let minAngle = 180;
    for (const t of finalAlive) {
      if (t.blocked) continue;
      const p0 = this.vert(t.v[0]);
      const p1 = this.vert(t.v[1]);
      const p2 = this.vert(t.v[2]);
      minAngle = Math.min(minAngle, minAngleDeg(p0, p1, p2));
    }
    if (!isFinite(minAngle)) minAngle = 0;
    return { insertions, skipped, minAngle };
  }

  private countUnrejectableSkinny(threshold: number): number {
    let c = 0;
    for (const t of this.tris) {
      if (!t.alive || t.blocked) continue;
      const p0 = this.vert(t.v[0]);
      const p1 = this.vert(t.v[1]);
      const p2 = this.vert(t.v[2]);
      if (minAngleDeg(p0, p1, p2) < threshold) c++;
    }
    return c;
  }

  private hasAcceptableSkinny(threshold: number, rejected: Point[]): boolean {
    for (const t of this.tris) {
      if (!t.alive || t.blocked) continue;
      const p0 = this.vert(t.v[0]);
      const p1 = this.vert(t.v[1]);
      const p2 = this.vert(t.v[2]);
      if (minAngleDeg(p0, p1, p2) >= threshold) continue;
      const cc = circumcenter(p0, p1, p2);
      if (cc.x <= 0.2 || cc.x >= this.width - 0.2 || cc.y <= 0.2 || cc.y >= this.height - 0.2) continue;
      if (this.isBlockedPoint(cc)) continue;
      if (this.encroachesConstraint(cc)) continue;
      let close = false;
      for (const v of this.vertices) {
        if (dist({ x: v.x, y: v.y }, cc) < 0.35) {
          close = true;
          break;
        }
      }
      if (close) continue;
      for (const r of rejected) {
        if (dist(r, cc) < 0.25) {
          close = true;
          break;
        }
      }
      if (close) continue;
      if (dist(cc, p0) < 0.5) continue;
      return true;
    }
    return false;
  }
}

/** Ear clipping for a simple CCW polygon given as vertex ids. */
export function earClip(poly: number[]): [number, number, number][] {
  const pts = poly.slice();
  const result: [number, number, number][] = [];
  let guard = 0;
  while (pts.length > 3 && guard < 10000) {
    guard++;
    let clipped = false;
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      // We need coordinates; passed via a module-level hook is ugly, so this
      // function receives only ids. The builder passes ids and we use a coordinate
      // resolver attached to the array via a WeakMap-like property.
      const coords = (earClip as any).__coords as (id: number) => Point;
      const a = coords(pts[(i + m - 1) % m]);
      const b = coords(pts[i]);
      const c = coords(pts[(i + 1) % m]);
      const turn = orient(a, b, c);
      if (turn <= 1e-9) continue; // reflex or collinear
      let contains = false;
      for (let j = 0; j < m; j++) {
        if (j === i || j === (i + m - 1) % m || j === (i + 1) % m) continue;
        const p = coords(pts[j]);
        if (pointInTriangleStrict(p, a, b, c, 1e-10)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;
      result.push([pts[(i + m - 1) % m], pts[i], pts[(i + 1) % m]]);
      pts.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // Remove collinear vertices if any and retry
      let removed = false;
      for (let i = 0; i < pts.length; i++) {
        const coords = (earClip as any).__coords as (id: number) => Point;
        const a = coords(pts[(i + pts.length - 1) % pts.length]);
        const b = coords(pts[i]);
        const c = coords(pts[(i + 1) % pts.length]);
        if (Math.abs(orient(a, b, c)) < 1e-9) {
          pts.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (!removed) {
        throw new Error('ear clipping failed');
      }
    }
  }
  if (pts.length === 3) {
    result.push([pts[0], pts[1], pts[2]]);
  }
  return result;
}

// Attach coordinates resolver to earClip via wrapper used by builder
const originalEarClip = earClip;
function earClipWithCoords(poly: number[], coords: (id: number) => Point): [number, number, number][] {
  (originalEarClip as any).__coords = coords;
  try {
    return originalEarClip(poly);
  } finally {
    (originalEarClip as any).__coords = null;
  }
}

// Patch builder to use wrapper (monkey-patch method on prototype for simplicity)
(CDTBuilder.prototype as any).__earClipWithCoords = earClipWithCoords;

export interface BuildResult extends RefinedTriangulation {
  builder: CDTBuilder;
}

export function buildTriangulation(env: Environment, options: BuildOptions = {}): BuildResult {
  const {
    refine = true,
    maxSteiner = 160,
    minAngleThreshold = 20,
    record = false,
    queryPoints,
  } = options;
  const builder = new CDTBuilder(env.width, env.height, env.obstacles, record);
  const snapInit = builder.snapshot({
    raw: true,
    newTris: builder.tris.filter((t) => t.alive).map((t) => t.id),
  });
  builder.pushEvent(
    'init',
    'ایجاد کادر محیط و ذخیرهٔ داده‌های موانع',
    'کادر محیط به دو مثلث تقسیم شد و رأس‌ها و یال‌های موانع به‌عنوان قید هندسی ثبت شدند.',
    '۴ رأس کادر و ۲ مثلث اولیه ساخته شد.',
    'مثلث‌بندی باید از یک ناحیهٔ محدود (کادر محیط) شروع کند و یال‌های موانع بعداً به‌عنوان یال اجباری بازیابی شوند.',
    undefined,
    [
      `تعداد موانع: ${env.obstacles.length}`,
      `تعداد کل رأس‌های موانع: ${env.obstacles.reduce((s, o) => s + o.vertices.length, 0)}`,
      `تعداد یال‌های اجباری: ${env.obstacles.reduce((s, o) => s + o.vertices.length, 0)}`,
    ],
  );

  // Insert obstacle vertices
  let vCounter = 0;
  for (let oi = 0; oi < env.obstacles.length; oi++) {
    const o = env.obstacles[oi];
    for (let vi = 0; vi < o.vertices.length; vi++) {
      const p = o.vertices[vi];
      vCounter++;
      const res = builder.insertPoint(p, 'obstacle', oi);
      builder.pushEvent(
        'insert-vertex',
        `درج رأس ${vi + 1} از مانع ${oi + 1} (رأس کلی ${vCounter})`,
        `درج نقطه (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) در مثلث‌بندی دِلونی و انجام وارون‌سازی‌های قانونی.`,
        `رأس جدید id=${res.vertex} و ${res.newTris.length} مثلث جدید اضافه شد.`,
        'رأس‌های موانع باید در مثلث‌بندی حاضر باشند تا سپس یال‌های اجباری بازیابی شوند.',
        { newTris: res.newTris.filter((id) => builder.tris[id]?.alive), highlightVertex: res.vertex, raw: true },
        undefined,
        {
          vertices: builder.vertices.length,
          triangles: builder.tris.filter((t) => t.alive).length,
        },
      );
    }
  }

  // Recover constraints (obstacle edges). Box edges are already present constraints.
  let cCounter = 0;
  for (let oi = 0; oi < env.obstacles.length; oi++) {
    const o = env.obstacles[oi];
    const n = o.vertices.length;
    for (let vi = 0; vi < n; vi++) {
      const aPoint = o.vertices[vi];
      const bPoint = o.vertices[(vi + 1) % n];
      const a = builder.findExistingVertexPublic(aPoint)!;
      const b = builder.findExistingVertexPublic(bPoint)!;
      cCounter++;
      const res = builder.recoverConstraint(a, b);
      builder.reclassify();
      builder.pushEvent(
        'recover-edge',
        `بازیابی یال اجباری ${cCounter}: (${a}, ${b}) از مانع ${oi + 1}`,
        res.already
          ? 'یال از قبل در مثلث‌بندی موجود بود؛ به‌عنوان یال اجباری علامت‌گذاری شد.'
          : `مثلث‌های تقاطع‌یافته با پاره‌خط حذف (${res.removed.length} مثلث) و دو ناحیهٔ حاصل با یال اجباری بازمثلث‌بندی شدند.`,
        res.already
          ? 'وضعیت قید یال ثبت شد.'
          : `${res.removed.length} مثلث حذف و ${res.added.length} مثلث جدید اضافه شد؛ یال اجباری اکنون در مثلث‌بندی حاضر است.`,
        'یال‌های موانع باید بدون عبور از داخل مانع در مثلث‌بندی حفظ شوند (قید CDT).',
        {
          newTris: res.added,
          highlightTris: res.removed,
          highlightEdge: [a, b],
          raw: false,
        },
        [
          res.already ? 'یال از قبل موجود بود.' : `مثلث‌های پیمایش‌شده توسط پاره‌خط: ${res.traversed.length}`,
          `مثلث‌های حذف‌شده: ${res.removed.length}`,
          `مثلث‌های جدید: ${res.added.length}`,
        ],
        {
          constraints: builder.constraintList.length,
          triangles: builder.tris.filter((t) => t.alive).length,
        },
      );
    }
  }

  // Also ensure box constraints marked
  builder.reclassify();

  let refinementInsertions = 0;
  let skippedSkinny = 0;
  if (refine) {
    const qp = queryPoints ? [...queryPoints] : undefined;
    const beforeEvents = builder.events.length;
    const r = builder.refine({ maxSteiner, minAngleThreshold, queryPoints: qp });
    refinementInsertions = r.insertions;
    skippedSkinny = r.skipped;
    void beforeEvents;
  } else if (queryPoints) {
    for (let qi = 0; qi < queryPoints.length; qi++) {
      const q = queryPoints[qi];
      const res = builder.insertPoint(q, 'query');
      builder.pushEvent(
        'insert-vertex',
        `درج نقطهٔ پرس‌وجو (${qi === 0 ? 'مبدأ' : 'مقصد'})`,
        `نقطهٔ ${qi === 0 ? 'مبدأ' : 'مقصد'} به‌عنوان رأس مکمل مثلث‌بندی درج شد (id=${res.vertex}).`,
        `یک رأس پرس‌وجو اضافه شد؛ این حالت توسعه‌ای فراتر از دامنهٔ مقاله است.`,
        'برای آن‌که پرس‌وجو از نقطهٔ آزاد ممکن باشد، نقطه به مثلث‌بندی و گراف اضافه می‌شود.',
        { newTris: res.newTris.filter((id) => builder.tris[id]?.alive), highlightVertex: res.vertex, raw: false },
      );
    }
    builder.reclassify();
  }

  const aliveTriangles = builder.tris.filter((t) => t.alive).map((t) => t.id);
  const blockedSet = new Set<number>();
  const freeTriangles: number[] = [];
  let minAngle = 180;
  for (const tid of aliveTriangles) {
    const t = builder.tris[tid];
    if (t.blocked) blockedSet.add(tid);
    else {
      freeTriangles.push(tid);
      const p0 = builder.vertices[t.v[0]];
      const p1 = builder.vertices[t.v[1]];
      const p2 = builder.vertices[t.v[2]];
      minAngle = Math.min(minAngle, minAngleDeg(p0, p1, p2));
    }
  }
  if (!isFinite(minAngle)) minAngle = 0;
  const steinerVertices = builder.vertices.filter((v) => v.kind === 'steiner').map((v) => v.id);
  builder.pushEvent(
    'finalize',
    'مثلث‌بندی نهایی آماده شد',
    `مثلث‌بندی مقید دِلونی ${refine ? 'با پالایش روپرت' : 'بدون پالایش'} نهایی شد.`,
    `${aliveTriangles.length} مثلث (${freeTriangles.length} آزاد، ${blockedSet.size} داخل مانع) و ${builder.vertices.length} رأس.`,
    'خروجی این مرحله ساختار مش ناوبری برای ساخت گراف و مسیریابی است.',
    { raw: false },
    [
      `مثلث‌های آزاد: ${freeTriangles.length}`,
      `مثلث‌های داخل مانع: ${blockedSet.size}`,
      `نقاط اشتاینر: ${steinerVertices.length}`,
      `کمینه زاویهٔ مثلث‌های آزاد: ${minAngle.toFixed(2)}°`,
    ],
    {
      triangles: aliveTriangles.length,
      freeTriangles: freeTriangles.length,
      steiner: steinerVertices.length,
      minAngle: Number(minAngle.toFixed(2)),
    },
  );

  return {
    mesh: { width: builder.width, height: builder.height, vertices: builder.vertices, triangles: builder.tris },
    aliveTriangles,
    constraints: builder.constraints,
    constraintList: builder.constraintList,
    blockedSet,
    freeTriangles,
    steinerVertices,
    events: builder.events,
    minAngle,
    refinementInsertions,
    skippedSkinny,
    builder,
  };
}

// Add public helper to builder class (findExistingVertex is private)
declare module './cdt' {
  interface CDTBuilder {
    findExistingVertexPublic(p: Point): number | null;
  }
}
(CDTBuilder.prototype as any).findExistingVertexPublic = function (p: Point) {
  return (this as any).findExistingVertex(p);
};

// Override recoverConstraint's addPolygon to use earClipWithCoords; easiest is monkey-patching earClip to read coords set per call.
// We redefine earClip globally wrapper by patching the builder method's closure via prototype replacement is complex;
// instead, the builder sets (earClip as any).__coords before calling. See patch below.
const origRecover = CDTBuilder.prototype.recoverConstraint;
CDTBuilder.prototype.recoverConstraint = function (this: CDTBuilder, a: number, b: number) {
  const self = this as any;
  const prev = (earClip as any).__coords;
  (earClip as any).__coords = (id: number) => {
    const v = self.vertices[id];
    return { x: v.x, y: v.y };
  };
  try {
    return origRecover.call(this, a, b);
  } finally {
    (earClip as any).__coords = prev;
  }
};
