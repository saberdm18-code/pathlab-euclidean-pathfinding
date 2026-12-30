import type { Environment } from '../geometry/types';
import { buildTriangulation, type RefinedTriangulation } from '../geometry/cdt';
import { buildTriangulationGraph, type Graph } from '../geometry/graph';
import type { Scene, Step, SceneEdge } from './types';

export interface SimSettings {
  refine: boolean;
  maxSteiner: number;
  minAngleThreshold: number;
  fptasEps: number;
  cdGridStep: number;
  lowerRemovePct: number;
  freeEndpoints: boolean;
}

export const DEFAULT_SETTINGS: SimSettings = {
  refine: true,
  maxSteiner: 140,
  minAngleThreshold: 22,
  fptasEps: 0.5,
  cdGridStep: 2.5,
  lowerRemovePct: 0.4,
  freeEndpoints: false,
};

export interface PipelineBase {
  env: Environment;
  settings: SimSettings;
  tri: RefinedTriangulation;
  graph: Graph;
  cdtMs: number;
  graphBuildMs: number;
  meshStep: Step;
  graphStep: Step;
}

export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function fmt(n: number, digits = 3): string {
  if (!isFinite(n)) return '∞';
  return n.toFixed(digits);
}

export function buildPipelineBase(env: Environment, settings: SimSettings, opts: { recordCdt?: boolean; buildGraph?: boolean } = {}): PipelineBase {
  const t0 = now();
  const queryPoints = [env.start, env.target];
  const tri = buildTriangulation(env, {
    refine: settings.refine,
    maxSteiner: settings.maxSteiner,
    minAngleThreshold: settings.minAngleThreshold,
    record: opts.recordCdt ?? false,
    queryPoints,
  });
  const t1 = now();
  const graph = buildTriangulationGraph(tri, env.start, env.target);
  const t2 = now();
  const cdtMs = t1 - t0;
  const graphBuildMs = t2 - t1;
  const activeVerts = graph.vertices.filter((v) => v.active).length;
  const meshStep: Step = {
    phase: 'data',
    title: 'ساخت مش ناوبری: CDT مقید + پالایش روپرت',
    operation: opts.recordCdt
      ? 'مثلث‌بندی مقید دِلونی روی رأس‌های موانع و پالایش با نقاط اشتاینر اجرا شد.'
      : 'پیش‌نیاز: مثلث‌بندی مقید دِلونی و پالایش روپرت به‌صورت واقعی محاسبه شد.',
    changed: `${tri.aliveTriangles.length} مثلث (${tri.freeTriangles.length} آزاد، ${tri.blockedSet.size} داخل مانع)، ${tri.mesh.vertices.length} رأس و ${tri.steinerVertices.length} نقطهٔ اشتاینر.`,
    why: 'مثلث‌بندی پالایش‌شده مش ناوبری مقاله را می‌سازد و ورودی ساخت گراف و CH است.',
    details: [
      `مثلث‌های آزاد: ${tri.freeTriangles.length}`,
      `مثلث‌های داخل موانع: ${tri.blockedSet.size}`,
      `نقاط اشتاینر: ${tri.steinerVertices.length}`,
      `کمینه زاویهٔ مثلث‌های آزاد: ${tri.minAngle.toFixed(2)}°`,
      `زمان ساخت CDT + پالایش (JS): ${fmt(cdtMs, 2)} ms`,
    ],
    metrics: {
      triangles: tri.aliveTriangles.length,
      freeTriangles: tri.freeTriangles.length,
      steiner: tri.steinerVertices.length,
      minAngle: Number(tri.minAngle.toFixed(2)),
      cdtMs: Number(cdtMs.toFixed(2)),
    },
    scene: {
      kind: 'cdt',
      mesh: tri.mesh,
      snap: {
        vertexCount: tri.mesh.vertices.length,
        aliveTris: tri.aliveTriangles,
        constraints: tri.constraintList,
        raw: false,
      },
    },
  };
  const edgesScene: SceneEdge[] = graph.edges.map((e) => ({
    u: e.u,
    v: e.v,
    style: 'allowed',
    width: 0.18,
  }));
  const graphStep: Step = {
    phase: 'data',
    title: 'استخراج گراف مش ناوبری از مثلث‌بندی',
    operation: 'از مثلث‌بندی پالایش‌شده، رأس‌ها و یال‌های مجاز با وزن فاصلهٔ اقلیدسی استخراج شدند.',
    changed: `${activeVerts} رأس فعال و ${graph.edges.length} یال مجاز در گراف ثبت شد.`,
    why: 'الگوریتم‌های CH و SO-CH روی این گراف وزن‌دار اجرا می‌شوند.',
    details: [
      `رأس‌های فعال: ${activeVerts}`,
      `یال‌های مجاز (متصل به مثلث آزاد): ${graph.edges.length}`,
      `مبدأ: رأس ${graph.source} • مقصد: رأس ${graph.target}`,
    ],
    metrics: {
      vertices: activeVerts,
      edges: graph.edges.length,
    },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: tri.mesh.vertices,
      edges: edgesScene,
      points: [
        { x: tri.mesh.vertices[graph.source].x, y: tri.mesh.vertices[graph.source].y, style: 'start', label: 's' },
        { x: tri.mesh.vertices[graph.target].x, y: tri.mesh.vertices[graph.target].y, style: 'target', label: 't' },
      ],
    },
  };
  return { env, settings, tri, graph, cdtMs, graphBuildMs, meshStep, graphStep };
}

export function activeVertexCount(graph: Graph): number {
  return graph.vertices.filter((v) => v.active).length;
}

export function meshGraphScene(
  tri: RefinedTriangulation,
  graph: Graph,
  overlay: {
    edges?: SceneEdge[];
    points?: { x: number; y: number; style: any; label?: string; r?: number }[];
    paths?: any[];
    highlightTris?: number[];
    label?: string;
  } = {},
): Scene {
  return {
    kind: 'meshGraph',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    showMesh: true,
    showGraph: true,
    highlightTris: overlay.highlightTris,
    vertices: graph.vertices.map((v) => ({ x: v.x, y: v.y })),
    edges:
      overlay.edges ??
      graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'allowed' as const, width: 0.15 })),
    points: overlay.points,
    paths: overlay.paths,
  };
}
