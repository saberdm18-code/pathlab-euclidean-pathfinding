import type { RefinedTriangulation } from './cdt';
import { edgeKey } from './cdt';
import type { Point } from './types';
import { dist } from './predicates';

export interface GraphEdge {
  id: number;
  u: number;
  v: number;
  w: number;
  shortcut?: boolean;
  skip?: number;
  childA?: number; // edge id (u -> skip)
  childB?: number; // edge id (skip -> v)
}

export interface GraphVertex {
  id: number;
  x: number;
  y: number;
  kind: string;
  active: boolean;
}

export interface Graph {
  vertices: GraphVertex[];
  edges: GraphEdge[];
  adj: { to: number; edge: number }[][];
  source: number;
  target: number;
}

export function findVertexIdByPoint(tri: RefinedTriangulation, p: Point, eps = 1e-5): number {
  let best = -1;
  let bestD = Infinity;
  for (const v of tri.mesh.vertices) {
    const d = Math.hypot(v.x - p.x, v.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = v.id;
    }
  }
  if (best >= 0 && bestD <= eps) return best;
  // fallback: nearest vertex (should not happen because query points are inserted)
  return best;
}

/**
 * Build the triangulation graph of the paper:
 * vertices = triangulation vertices (incident to at least one free triangle),
 * edges = triangulation edges incident to a free triangle, weight = Euclidean length.
 * Edges between two blocked triangles are disallowed.
 */
export function buildTriangulationGraph(tri: RefinedTriangulation, sourcePoint: Point, targetPoint: Point): Graph {
  const used = new Set<number>();
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    for (const v of t.v) used.add(v);
  }
  const vertices: GraphVertex[] = tri.mesh.vertices.map((v) => ({
    id: v.id,
    x: v.x,
    y: v.y,
    kind: v.kind,
    active: used.has(v.id),
  }));
  const edgeMap = new Map<string, GraphEdge>();
  const edges: GraphEdge[] = [];
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    for (let i = 0; i < 3; i++) {
      const u = t.v[i];
      const v = t.v[(i + 1) % 3];
      const key = edgeKey(u, v);
      if (edgeMap.has(key)) continue;
      const pu = vertices[u];
      const pv = vertices[v];
      const e: GraphEdge = {
        id: edges.length,
        u,
        v,
        w: dist(pu, pv),
      };
      edgeMap.set(key, e);
      edges.push(e);
    }
  }
  const adj: { to: number; edge: number }[][] = vertices.map(() => []);
  for (const e of edges) {
    adj[e.u].push({ to: e.v, edge: e.id });
    adj[e.v].push({ to: e.u, edge: e.id });
  }
  const source = findVertexIdByPoint(tri, sourcePoint);
  const target = findVertexIdByPoint(tri, targetPoint);
  return { vertices, edges, adj, source, target };
}

/** Edges of the triangulation that are NOT allowed in the graph (interior to obstacles). */
export function disallowedTriangulationEdges(tri: RefinedTriangulation): { allowed: [number, number][]; disallowed: [number, number][] } {
  const allowed = new Set<string>();
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    for (let i = 0; i < 3; i++) allowed.add(edgeKey(t.v[i], t.v[(i + 1) % 3]));
  }
  const disallowed = new Map<string, [number, number]>();
  for (const tid of tri.aliveTriangles) {
    const t = tri.mesh.triangles[tid];
    if (!t.blocked) continue;
    for (let i = 0; i < 3; i++) {
      const u = t.v[i];
      const v = t.v[(i + 1) % 3];
      const key = edgeKey(u, v);
      if (!allowed.has(key) && !disallowed.has(key)) disallowed.set(key, [u, v]);
    }
  }
  return { allowed: [...allowed].map((k) => k.split('-').map(Number) as [number, number]), disallowed: [...disallowed.values()] };
}
