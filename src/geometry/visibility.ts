import type { RefinedTriangulation, CdtMeshData } from './cdt';
import type { Obstacle, Point } from './types';
import { orient } from './predicates';
import { segmentBlockedByObstacles } from './polygon';

export interface VisibilityResult {
  visible: boolean;
  traversed: number[]; // triangle ids visited along the segment (in order)
  traversedCount: number;
  blockedAt?: number; // triangle id where blocked
  intervals?: { tid: number; t0: number; t1: number }[];
}

function clipInterval(
  a: Point,
  b: Point,
  v0: Point,
  v1: Point,
  v2: Point,
  margin: number,
): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const vs = [v0, v1, v2];
  for (let i = 0; i < 3; i++) {
    const p = vs[i];
    const q = vs[(i + 1) % 3];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const num = ex * (a.y - p.y) - ey * (a.x - p.x);
    const den = ex * dy - ey * dx;
    // need num + t*den > margin (strict interior for margin > 0)
    if (Math.abs(den) < 1e-14) {
      if (num <= margin) return null;
    } else if (den > 0) {
      const t = (margin - num) / den;
      if (t > t0) t0 = t;
    } else {
      const t = (margin - num) / den;
      if (t < t1) t1 = t;
    }
  }
  if (t1 - t0 <= 1e-10) return null;
  return [t0, t1];
}

/**
 * Paper-style visibility check: traverse the triangulation along the segment a-b.
 *
 * Triangles whose strict interior is crossed are visited in order. A segment that
 * runs exactly along triangulation edges (e.g. inside an obstacle polygon or along
 * an obstacle boundary) is resolved with the direct obstacle test so that
 * degenerate collinear cases stay correct.
 */
export function checkVisibilityTriangulation(
  tri: Pick<RefinedTriangulation, 'mesh' | 'aliveTriangles' | 'blockedSet'>,
  aPoint: Point,
  bPoint: Point,
  obstacles?: Obstacle[],
): VisibilityResult {
  const mesh = tri.mesh;
  const dx = bPoint.x - aPoint.x;
  const dy = bPoint.y - aPoint.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-16) {
    return { visible: true, traversed: [], traversedCount: 0 };
  }
  const strictHits: { tid: number; t0: number; t1: number }[] = [];
  const overlapHits: { tid: number; t0: number; t1: number }[] = [];
  for (const tid of tri.aliveTriangles) {
    const t = mesh.triangles[tid];
    if (!t.alive) continue;
    const v0 = mesh.vertices[t.v[0]];
    const v1 = mesh.vertices[t.v[1]];
    const v2 = mesh.vertices[t.v[2]];
    const strict = clipInterval(aPoint, bPoint, v0, v1, v2, 1e-9);
    if (strict) {
      strictHits.push({ tid, t0: strict[0], t1: strict[1] });
      continue;
    }
    // Check if an edge of this triangle overlaps a sub-segment of a-b (collinear).
    const vs = [v0, v1, v2];
    for (let i = 0; i < 3; i++) {
      const p = vs[i];
      const q = vs[(i + 1) % 3];
      if (Math.abs(orient(aPoint, bPoint, p)) > 1e-7 || Math.abs(orient(aPoint, bPoint, q)) > 1e-7) continue;
      const tp = ((p.x - aPoint.x) * dx + (p.y - aPoint.y) * dy) / len2;
      const tq = ((q.x - aPoint.x) * dx + (q.y - aPoint.y) * dy) / len2;
      let lo = Math.max(0, Math.min(tp, tq));
      let hi = Math.min(1, Math.max(tp, tq));
      if (hi - lo > 1e-8) {
        overlapHits.push({ tid, t0: lo, t1: hi });
        break;
      }
    }
  }
  strictHits.sort((x, y) => x.t0 - y.t0);
  const closedHits = [...strictHits, ...overlapHits].sort((x, y) => x.t0 - y.t0);
  // 1) blocked strict-interior triangle hit in traversal order
  for (let i = 0; i < strictHits.length; i++) {
    const hit = strictHits[i];
    if (tri.blockedSet.has(hit.tid)) {
      const blockedT0 = hit.t0;
      const traversed = closedHits.filter((h) => h.t0 <= blockedT0 + 1e-9 && h.t1 <= hit.t1 + 1e-7 || h.tid === hit.tid);
      // keep order; ensure blocked triangle included
      if (!traversed.some((h) => h.tid === hit.tid)) traversed.push(hit);
      traversed.sort((x, y) => x.t0 - y.t0);
      const tids = uniqTids(traversed.map((h) => h.tid));
      return { visible: false, traversed: tids, traversedCount: tids.length, blockedAt: hit.tid };
    }
  }
  // 2) Direct test (needed for segments along interior edges of obstacle triangles)
  if (obstacles && segmentBlockedByObstacles(aPoint, bPoint, obstacles)) {
    const blockedOverlap = closedHits.find((h) => tri.blockedSet.has(h.tid));
    const traversed = blockedOverlap
      ? closedHits.filter((h) => h.t0 <= blockedOverlap.t0 + 1e-9 || h.tid === blockedOverlap.tid)
      : closedHits;
    const tids = uniqTids(traversed.map((h) => h.tid));
    return {
      visible: false,
      traversed: tids,
      traversedCount: tids.length,
      blockedAt: blockedOverlap?.tid,
    };
  }
  const tids = uniqTids(closedHits.map((h) => h.tid));
  return { visible: true, traversed: tids, traversedCount: tids.length };
}

function uniqTids(ids: number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** Visibility check using raw mesh arrays + alive list + blocked set. */
export function checkVisibilityRaw(
  mesh: CdtMeshData,
  alive: number[],
  blocked: Set<number>,
  aPoint: Point,
  bPoint: Point,
  obstacles?: Obstacle[],
): VisibilityResult {
  return checkVisibilityTriangulation(
    { mesh, aliveTriangles: alive, blockedSet: blocked } as any,
    aPoint,
    bPoint,
    obstacles,
  );
}

/** Free triangles incident to a triangulation vertex. */
export function trianglesIncidentToVertex(
  tri: Pick<RefinedTriangulation, 'mesh' | 'freeTriangles'>,
  vid: number,
): number[] {
  const res: number[] = [];
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    if (t.v.includes(vid)) res.push(tid);
  }
  return res;
}
