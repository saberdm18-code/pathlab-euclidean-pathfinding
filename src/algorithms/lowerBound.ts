import type { Environment, Obstacle, Point } from '../geometry/types';
import { isConvexCornerWithClearEar, removedAreaAt, pointsVisible, polylineLength, validateEnvironment } from '../geometry/polygon';
import { dist, polygonSignedArea } from '../geometry/predicates';
import { buildVisibilityVertices } from './visibilityGraph';
import { MinHeap, dijkstra } from './dijkstra';
import type { SearchEdge } from './dijkstra';

export interface SimplificationEvent {
  obstacleIndex: number;
  removedVertex: Point;
  remaining: number;
  area: number;
  polygonAfter: Point[];
  discarded: boolean;
}

export interface SimplificationResult {
  simplified: Obstacle[];
  events: SimplificationEvent[];
  originalVertexCount: number;
  simplifiedVertexCount: number;
  discardedPolygons: number;
  timeMs: number;
}

/**
 * Lower-bound polygon simplification (paper Section 5.2).
 * Repeatedly removes convex corners (verified with the clear-ear condition) using a
 * priority queue ordered by removed area; the removed priority is added to the two
 * neighbouring corners to keep the pruning balanced. Polygons with fewer than 4
 * remaining vertices are discarded.
 *
 * `removeFraction` is the fraction of vertices to remove (paper: 0.995 for polygons
 * with more than 2000 vertices, 0.95 otherwise).
 */
export function simplifyForLowerBound(env: Environment, removeFraction: number): SimplificationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const simplified: Obstacle[] = [];
  const events: SimplificationEvent[] = [];
  let originalVertexCount = 0;
  let discardedPolygons = 0;
  const minKeep = 4; // polygons with fewer than 4 remaining vertices are discarded

  env.obstacles.forEach((o, oi) => {
    originalVertexCount += o.vertices.length;
    let poly = o.vertices.map((p) => ({ ...p }));
    const n0 = poly.length;
    const fraction = n0 > 2000 ? Math.max(removeFraction, 0.995) : removeFraction;
    const targetKeep = Math.max(0, Math.floor(n0 * (1 - fraction) + 1e-9));
    // priority queue keyed by removed area + accumulated neighbour penalty
    const penalty = new Map<number, number>();
    // We track corners by vertex index in the *current* polygon; indices are recomputed on deletion.
    // To keep it simple and robust for small polygons we recompute candidate priorities after each
    // deletion using a sorted list (equivalent to a priority queue with lazy updates).
    const removedPrioritySum = new Map<Point, number>();
    const vertexPenalty = new Map<Point, number>();
    const getPriority = (idx: number): number => {
      const v = poly[idx];
      return removedAreaAt(poly, idx) + (vertexPenalty.get(v) ?? 0);
    };
    let iterGuard = 0;
    while (poly.length > Math.max(targetKeep, 3) && poly.length > 3 && iterGuard < n0 * 4 + 20) {
      iterGuard++;
      let bestIdx = -1;
      let bestPrio = Infinity;
      for (let i = 0; i < poly.length; i++) {
        if (!isConvexCornerWithClearEar(poly, i)) continue;
        const p = getPriority(i);
        if (p < bestPrio - 1e-12) {
          bestPrio = p;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break; // no removable convex corner
      const v = poly[bestIdx];
      const area = removedAreaAt(poly, bestIdx);
      const n = poly.length;
      const prev = poly[(bestIdx + n - 1) % n];
      const next = poly[(bestIdx + 1) % n];
      // add removed priority to the two neighbouring corners
      vertexPenalty.set(prev, (vertexPenalty.get(prev) ?? 0) + bestPrio);
      vertexPenalty.set(next, (vertexPenalty.get(next) ?? 0) + bestPrio);
      removedPrioritySum.set(v, bestPrio);
      poly = poly.filter((_, idx) => idx !== bestIdx);
      const discarded = poly.length < minKeep;
      events.push({
        obstacleIndex: oi,
        removedVertex: v,
        remaining: poly.length,
        area,
        polygonAfter: poly.map((p) => ({ ...p })),
        discarded,
      });
    }
    if (poly.length >= minKeep) {
      simplified.push({ id: o.id, vertices: poly });
    } else {
      discardedPolygons++;
    }
  });
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    simplified,
    events,
    originalVertexCount,
    simplifiedVertexCount: simplified.reduce((s, o) => s + o.vertices.length, 0),
    discardedPolygons,
    timeMs: t1 - t0,
  };
}

export interface LowerBoundGraphResult {
  vertices: { x: number; y: number; role: 'obstacle' | 'query' }[];
  source: number;
  target: number;
  edges: { u: number; v: number; w: number }[];
  adj: SearchEdge[][];
  buildTimeMs: number;
}

export function buildLowerBoundVisibilityGraph(env: Environment, simplified: Obstacle[]): LowerBoundGraphResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const tmp: Environment = { ...env, obstacles: simplified };
  const { vertices, source, target } = buildVisibilityVertices(tmp);
  const edges: { u: number; v: number; w: number }[] = [];
  const adj: SearchEdge[][] = vertices.map(() => []);
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (pointsVisible(vertices[i], vertices[j], simplified)) {
        const w = dist(vertices[i], vertices[j]);
        const id = edges.length;
        edges.push({ u: i, v: j, w });
        adj[i].push({ to: j, w, edgeId: id });
        adj[j].push({ to: i, w, edgeId: id });
      }
    }
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { vertices, source, target, edges, adj, buildTimeMs: t1 - t0 };
}

export function lowerBoundDijkstra(g: LowerBoundGraphResult): { length: number; pathIndices: number[]; pathPoints: Point[]; settled: number[]; ops: number } {
  const d = dijkstra(g.adj, g.source, g.target);
  const pts = d.path.map((i) => ({ x: g.vertices[i].x, y: g.vertices[i].y }));
  return { length: d.dist[g.target], pathIndices: d.path, pathPoints: pts, settled: d.settledOrder, ops: d.operations };
}

export function simplifyAtPaperThreshold(env: Environment): SimplificationResult {
  // For the demo instances every polygon has < 2000 vertices, so the paper threshold is 95%.
  return simplifyForLowerBound(env, 0.95);
}

export function validateSimplified(simplified: Obstacle[]): boolean {
  for (const o of simplified) {
    if (polygonSignedArea(o.vertices) === 0) return false;
  }
  return true;
}

export { dijkstra, MinHeap };
