import type { CHStructure } from './ch';
import type { RefinedTriangulation } from '../geometry/cdt';
import type { Obstacle, Point } from '../geometry/types';
import { checkVisibilityTriangulation } from '../geometry/visibility';
import { dist } from '../geometry/predicates';

export interface SochEvent {
  edgeId: number;
  u: number;
  v: number;
  skip: number;
  level: number;
  visible: boolean;
  oldWeight: number;
  newWeight: number;
  finalWeight: number;
  euclidean: number;
  traversedTriangles: number[];
  traversedCount: number;
  childA: number;
  childB: number;
  childWeightA: number;
  childWeightB: number;
}

export interface SochResult {
  weights: number[];
  visibleShortcuts: Set<number>;
  events: SochEvent[];
  optimizationTimeMs: number;
  updatedCount: number;
  visibleCount: number;
  hiddenCount: number;
  order: number[];
}

/**
 * Shortcut-Optimized CH (paper Section 5.1):
 * process all shortcuts in increasing order of their level (rank of the skip vertex).
 * If the endpoints of a shortcut are mutually visible, set its weight to their
 * Euclidean distance. Otherwise set its weight to the sum of the (updated) weights
 * of the two edges it bridges.
 */
export function optimizeShortcutsSOCH(
  ch: CHStructure,
  tri: RefinedTriangulation,
  obstacles: Obstacle[],
  recordWalk: boolean = true,
): SochResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const weights = ch.edges.map((e) => e.w);
  const visibleShortcuts = new Set<number>();
  const events: SochEvent[] = [];
  const shortcutIds = ch.shortcuts.slice();
  const levelOf = (edgeId: number): number => {
    const e = ch.edges[edgeId];
    return e.skip !== undefined ? ch.rank[e.skip] : Infinity;
  };
  shortcutIds.sort((a, b) => levelOf(a) - levelOf(b) || a - b);
  let updatedCount = 0;
  let visibleCount = 0;
  for (const eid of shortcutIds) {
    const e = ch.edges[eid];
    if (!e.shortcut || e.skip === undefined || e.childA === undefined || e.childB === undefined) continue;
    const pa: Point = { x: ch.vertices[e.u].x, y: ch.vertices[e.u].y };
    const pb: Point = { x: ch.vertices[e.v].x, y: ch.vertices[e.v].y };
    const oldWeight = weights[eid];
    const euclidean = dist(pa, pb);
    const vis = checkVisibilityTriangulation(tri, pa, pb, obstacles);
    let newWeight: number;
    let visible = false;
    if (vis.visible) {
      visible = true;
      newWeight = euclidean;
      visibleShortcuts.add(eid);
      visibleCount++;
    } else {
      newWeight = weights[e.childA] + weights[e.childB];
      visibleShortcuts.delete(eid);
    }
    if (Math.abs(newWeight - oldWeight) > 1e-9) updatedCount++;
    weights[eid] = newWeight;
    events.push({
      edgeId: eid,
      u: e.u,
      v: e.v,
      skip: e.skip,
      level: ch.rank[e.skip],
      visible,
      oldWeight,
      newWeight,
      finalWeight: newWeight,
      euclidean,
      traversedTriangles: recordWalk ? vis.traversed : [],
      traversedCount: vis.traversedCount,
      childA: e.childA,
      childB: e.childB,
      childWeightA: weights[e.childA],
      childWeightB: weights[e.childB],
    });
  }
  // Collapse consecutive duplicate weights updates? Not needed.
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    weights,
    visibleShortcuts,
    events,
    optimizationTimeMs: t1 - t0,
    updatedCount,
    visibleCount,
    hiddenCount: shortcutIds.length - visibleCount,
    order: shortcutIds,
  };
}
