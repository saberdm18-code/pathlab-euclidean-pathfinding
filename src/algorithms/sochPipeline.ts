import type { Environment, Point } from '../geometry/types';
import type { RefinedTriangulation } from '../geometry/cdt';
import {
  buildCH,
  chQuery,
  expandEdgeGeometry,
  type CHStructure,
  type CHQueryResult,
  type ElementarySegment,
} from './ch';
import { optimizeShortcutsSOCH, type SochResult } from './soch';
import { buildPipelineBase, now, type PipelineBase, type SimSettings } from './prereq';
import { pathCollidesWithObstacles } from '../geometry/polygon';
import type { Graph } from '../geometry/graph';

export interface SochPipeline {
  base: PipelineBase;
  ch: CHStructure;
  soch: SochResult;
  query: CHQueryResult; // SO-CH query (record true, with updated weights)
  chQueryResult: CHQueryResult; // standard CH query for comparison (record false)
  segments: ElementarySegment[];
  pathPoints: Point[];
  pathLength: number;
  timings: {
    cdtMs: number;
    graphBuildMs: number;
    chPrepMs: number;
    sochMs: number;
    sochQueryMs: number;
    chQueryMs: number;
    sochTotalPrepMs: number;
    sochQueryTotalMs: number;
  };
  collides: boolean;
}

/** Geometry of a CH/SO-CH query path: visible shortcuts are direct segments; others are expanded. */
export function queryPathGeometry(
  ch: CHStructure,
  tri: RefinedTriangulation,
  query: CHQueryResult,
  source: number,
  weights?: number[],
  visibleShortcuts?: Set<number>,
): { segments: ElementarySegment[]; points: Point[] } {
  const segments: ElementarySegment[] = [];
  let cur = source;
  for (const eid of query.pathEdgeIds) {
    const part = expandEdgeGeometry(
      ch,
      eid,
      cur,
      weights,
      visibleShortcuts ? (id) => visibleShortcuts.has(id) : undefined,
    );
    for (const s of part) segments.push(s);
    if (part.length) cur = part[part.length - 1].to;
  }
  const points: Point[] = [];
  if (segments.length === 0) {
    points.push({ x: ch.vertices[source].x, y: ch.vertices[source].y });
  } else {
    const push = (vid: number) => {
      const v = ch.vertices[vid];
      const p = { x: v.x, y: v.y };
      if (!points.length || Math.hypot(points[points.length - 1].x - p.x, points[points.length - 1].y - p.y) > 1e-7) {
        points.push(p);
      }
    };
    push(segments[0].from);
    for (const s of segments) push(s.to);
  }
  return { segments, points };
}

export function runSochPipeline(env: Environment, settings: SimSettings, recordQuery = true): SochPipeline {
  const base = buildPipelineBase(env, settings);
  const ch = buildCH(base.graph);
  const soch = optimizeShortcutsSOCH(ch, base.tri, env.obstacles, false);
  const t0 = now();
  const query = chQuery(ch, base.graph.source, base.graph.target, { weights: soch.weights, record: recordQuery });
  const t1 = now();
  const chQueryResult = chQuery(ch, base.graph.source, base.graph.target, { record: false });
  const geom = queryPathGeometry(ch, base.tri, query, base.graph.source, soch.weights, soch.visibleShortcuts);
  const collides = pathCollidesWithObstacles(geom.points, env.obstacles);
  return {
    base,
    ch,
    soch,
    query,
    chQueryResult,
    segments: geom.segments,
    pathPoints: geom.points,
    pathLength: query.dist,
    timings: {
      cdtMs: base.cdtMs,
      graphBuildMs: base.graphBuildMs,
      chPrepMs: ch.prepTimeMs,
      sochMs: soch.optimizationTimeMs,
      sochQueryMs: t1 - t0,
      chQueryMs: chQueryResult.queryTimeMs,
      sochTotalPrepMs: ch.prepTimeMs + soch.optimizationTimeMs,
      sochQueryTotalMs: t1 - t0,
    },
    collides,
  };
}

export function graphEdgeWeights(graph: Graph): number[] {
  return graph.edges.map((e) => e.w);
}
