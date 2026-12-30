import type { Point } from '../geometry/types';
import type { CdtMeshData, CdtSnapshot } from '../geometry/cdt';

export type PhaseKey = 'data' | 'process' | 'search' | 'check' | 'result' | 'limits';

export const PHASE_LABEL: Record<PhaseKey, string> = {
  data: 'ایجاد داده‌ها',
  process: 'پردازش داده‌ها',
  search: 'جست‌وجو',
  check: 'بررسی مسیر',
  result: 'محاسبه نتیجه',
  limits: 'تحلیل محدودیت',
};

export type EdgeStyle =
  | 'base'
  | 'allowed'
  | 'disallowed'
  | 'active'
  | 'removed'
  | 'new'
  | 'shortcut'
  | 'updated'
  | 'forward'
  | 'backward'
  | 'path'
  | 'optimal'
  | 'check-visible'
  | 'check-blocked'
  | 'funnel-left'
  | 'funnel-right'
  | 'portal'
  | 'constraint'
  | 'faded'
  | 'queue'
  | 'current'
  | 'corridor'
  | 'visibility'
  | 'visibility-new'
  | 'lower'
  | 'mesh-edge';

export interface SceneEdge {
  u: number;
  v: number;
  style: EdgeStyle;
  label?: string;
  width?: number;
  dashed?: boolean;
}

export interface SceneSegment {
  a: Point;
  b: Point;
  style: EdgeStyle;
  label?: string;
  width?: number;
  dashed?: boolean;
}

export interface ScenePath {
  points: Point[];
  style:
    | 'final'
    | 'network'
    | 'optimal'
    | 'check'
    | 'intermediate'
    | 'funnel'
    | 'funnel-chain'
    | 'lower'
    | 'greedy'
    | 'full';
  width?: number;
  dashed?: boolean;
}

export type PointStyle =
  | 'plain'
  | 'obstacle'
  | 'query'
  | 'current'
  | 'settled'
  | 'visited'
  | 'contracted'
  | 'new'
  | 'shortcut'
  | 'funnel-apex'
  | 'funnel-left'
  | 'funnel-right'
  | 'portal-left'
  | 'portal-right'
  | 'start'
  | 'target'
  | 'steiner'
  | 'meeting'
  | 'settledF'
  | 'settledB'
  | 'check'
  | 'query-start'
  | 'query-target';

export interface ScenePoint {
  x: number;
  y: number;
  style: PointStyle;
  label?: string;
  r?: number;
}

export interface SceneLabel {
  x: number;
  y: number;
  text: string;
  color?: string;
  size?: number;
}

export interface SceneOverlay {
  vertices?: { x: number; y: number }[];
  edges?: SceneEdge[];
  segments?: SceneSegment[];
  points?: ScenePoint[];
  paths?: ScenePath[];
  labels?: SceneLabel[];
}

export interface SceneQueueItem {
  v: number;
  label: string;
  d: number;
}

export type Scene = SceneOverlay &
  (
    | { kind: 'none' }
    | { kind: 'cdt'; mesh: CdtMeshData; snap: CdtSnapshot }
    | {
        kind: 'visibility';
        vertices: { x: number; y: number; role: 'obstacle' | 'query' }[];
        visibleEdges: [number, number][];
        newEdges?: [number, number][];
        currentSource?: number | null;
        currentCheck?: { a: number; b: number; visible: boolean } | null;
        exploredEdges?: [number, number][];
        settled?: number[];
        currentVertex?: number | null;
        queue?: SceneQueueItem[];
        pathVertices?: number[];
        pathPoints?: Point[];
      }
    | {
        kind: 'mesh';
        mesh: CdtMeshData;
        freeTris: number[];
        highlightTris?: number[];
        showMesh?: boolean;
        title?: string;
      }
    | {
        kind: 'meshGraph';
        mesh: CdtMeshData;
        freeTris: number[];
        highlightTris?: number[];
        showMesh?: boolean;
        showGraph?: boolean;
        currentEdgeIndex?: number;
        hiddenEdges?: [number, number][];
      }
    | {
        kind: 'chPre';
        contracted: number[];
        currentVertex?: number | null;
        activeEdgeIndices: number[];
        removedEdgeIndices?: number[];
        newEdgeIndices?: number[];
        vertexRanks?: (number | null)[];
        round?: number;
      }
    | {
        kind: 'chQuery';
        forwardSettled: number[];
        backwardSettled: number[];
        forwardQueue: SceneQueueItem[];
        backwardQueue: SceneQueueItem[];
        currentVertex?: number | null;
        currentDir?: 'forward' | 'backward' | null;
        checkedEdgeIndices?: number[];
        meeting?: number | null;
        best?: number;
      }
    | {
        kind: 'soch';
        queueShortcuts?: { edgeIndex: number; u: number; v: number; level: number }[];
        currentShortcutEdge?: number | null;
        processedEdgeIndices?: number[];
        updatedEdgeIndices?: number[];
        oldWeight?: number;
        newWeight?: number;
        visible?: boolean | null;
        distance?: number;
        updateStep?: { edgeIndex: number; from: number; to: number }[];
      }
    | {
        kind: 'opt';
        mode: 'full' | 'greedy';
        mesh: CdtMeshData;
        freeTris: number[];
        pathPoints: Point[];
        pathLabels: string[];
        checkedVis: { i: number; j: number; visible: boolean }[];
        currentCheck?: { i: number; j: number; visible: boolean } | null;
        highlightTris?: number[];
        visGraphEdges?: [number, number][];
        dijkstraSettled?: number[];
        dijkstraCurrent?: number | null;
        resultPathIdx?: number[];
        greedyEdges?: [number, number][];
      }
    | {
        kind: 'funnel';
        mesh: CdtMeshData;
        freeTris: number[];
        corridorTris: number[];
        corridorBoundary?: Point[];
        portals: { left: Point; right: Point; shared?: [number, number] }[];
        leftChain?: Point[];
        rightChain?: Point[];
        apex?: number;
        leftIndex?: number;
        rightIndex?: number;
        funnelPath?: Point[];
        finalPath?: Point[];
        networkPath?: Point[];
        currentPortal?: number | null;
        showFunnelVertices?: boolean;
      }
    | {
        kind: 'lower';
        polygons: { points: Point[]; style: 'orig' | 'simplified' }[];
        vertices?: { x: number; y: number; role: 'obstacle' | 'query' }[];
        visibleEdges?: [number, number][];
        lowerPath?: Point[];
        highlight?: Point | null;
      }
    | { kind: 'graph'; showMesh?: boolean }
  );

export interface Step {
  phase: PhaseKey;
  title: string;
  operation: string;
  changed: string;
  why: string;
  details?: string[];
  metrics?: Record<string, number | string | undefined | Record<string, number | string | undefined>>;
  queueForward?: string[];
  queueBackward?: string[];
  settledForward?: string[];
  settledBackward?: string[];
  scene: Scene;
}

export interface RunMetrics {
  pathLength?: number;
  optimalLength?: number;
  qualityPct?: number;
  lowerBoundLength?: number;
  buildTimeMs?: number;
  prepTimeMs?: number;
  queryTimeMs?: number;
  totalTimeMs?: number;
  vertices?: number;
  edges?: number;
  shortcuts?: number;
  searchOps?: number;
  visibilityChecks?: number;
  trianglesWalked?: number;
  pathPoints?: number;
  triangles?: number;
  freeTriangles?: number;
  steinerPoints?: number;
  minAngleDeg?: number;
  tableSize?: number;
  extra?: Record<string, number | string | undefined>;
}

export interface Trace {
  methodId: string;
  title: string;
  subtitle: string;
  kind: 'previous' | 'paper' | 'extra';
  implementationNote?: string;
  steps: Step[];
  metrics: RunMetrics;
  limitations: string[];
  checks?: Record<string, string>;
}

export function sceneBase(overlay: SceneOverlay = {}): SceneOverlay {
  return overlay;
}
