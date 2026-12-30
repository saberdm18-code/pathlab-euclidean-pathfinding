import type { Environment } from '../geometry/types';
import { buildVisibilityGraph } from './visibilityGraph';
import { dijkstra } from './dijkstra';
import type { RunMetrics, Trace } from './types';
import { DEFAULT_SETTINGS, type SimSettings } from './prereq';
import {
  buildCdtTrace,
  buildGraphTrace,
  buildCHTrace,
  buildSOCHTrace,
} from './traceCore';
import {
  buildFullTrace,
  buildGreedyTrace,
  buildFunnelTrace,
  buildLowerBoundTrace,
} from './traceOptim';
import {
  buildVisibilityGraphTrace,
  buildOnlineTrace,
  buildContinuousTrace,
  buildFptasTrace,
  buildMeshAstarTrace,
  buildCpdTrace,
} from './tracePrevious';

export type MethodId =
  | 'visibility'
  | 'continuous'
  | 'fptas'
  | 'meshastar'
  | 'cpd'
  | 'online'
  | 'cdt'
  | 'graph'
  | 'ch'
  | 'soch'
  | 'full'
  | 'greedy'
  | 'funnel'
  | 'lower';

export type MethodGroup = 'previous' | 'paper' | 'extra';
export type MethodBadge = 'دقیق' | 'تقریبی/آموزشی' | 'ساده‌شده/آموزشی' | 'پیاده‌سازی مقاله' | 'کمکی';

export interface MethodInfo {
  id: MethodId;
  label: string;
  shortLabel: string;
  group: MethodGroup;
  badge: MethodBadge;
  description: string;
  statusNote?: string;
}

export const METHODS: MethodInfo[] = [
  {
    id: 'visibility',
    label: 'گراف دید + دایکسترا',
    shortLabel: 'Visibility Graph',
    group: 'previous',
    badge: 'دقیق',
    description: 'ساخت گراف دید کامل روی رأس‌های موانع و دایکسترا برای مسیر دقیقاً بهینه.',
  },
  {
    id: 'continuous',
    label: 'دایکسترای پیوسته (شبکه‌ای)',
    shortLabel: 'Continuous Dijkstra',
    group: 'previous',
    badge: 'تقریبی/آموزشی',
    description: 'پیشروی جبههٔ موج گسسته از مبدأ روی شبکهٔ آزاد برای نمایش ایدهٔ دایکسترای پیوسته.',
    statusNote: 'پیاده‌سازی دقیق Mitchell / Hershberger–Suri انجام نشده است؛ این بخش تقریب آموزشی است.',
  },
  {
    id: 'fptas',
    label: 'FPTAS (گسسته‌سازی مرزی)',
    shortLabel: 'FPTAS',
    group: 'previous',
    badge: 'ساده‌شده/آموزشی',
    description: 'گسسته‌سازی مرز موانع با پارامتر ε و دایکسترا برای نمایش رشد اندازهٔ گراف.',
    statusNote: 'گراف دقیق حفظ‌کنندهٔ مسیر Aleksandrov et al. پیاده‌سازی نشده است؛ نسخهٔ آموزشی ساده‌شده.',
  },
  {
    id: 'meshastar',
    label: 'مش ناوبری + A* (چارچوب Polyanya)',
    shortLabel: 'Polyanya / Mesh A*',
    group: 'previous',
    badge: 'ساده‌شده/آموزشی',
    description: 'جست‌وجوی A* با هیوریستیک اقلیدسی روی گراف مش ناوبری بدون پیش‌پردازش.',
    statusNote: 'الگوریتم اصلی Polyanya با حالت‌های بازه‌ای any-angle پیاده‌سازی نشده است؛ این A* روی گراف مش است.',
  },
  {
    id: 'cpd',
    label: 'Polyanya + CPD (جدول همه‌جفت)',
    shortLabel: 'Polyanya + CPD',
    group: 'previous',
    badge: 'ساده‌شده/آموزشی',
    description: 'پیش‌محاسبهٔ همه‌جفت روی گراف مش و پاسخ فوری بدون جست‌وجو؛ نمایش تجاری حافظه در برابر سرعت.',
    statusNote: 'CPD دقیق روی رئوس محدب (Shen et al., 2022) پیاده‌سازی نشده است؛ جدول آموزشی روی همهٔ رأس‌های مش است.',
  },
  {
    id: 'online',
    label: 'محاسبهٔ آنلاین (گراف دید تنبل)',
    shortLabel: 'Online',
    group: 'previous',
    badge: 'ساده‌شده/آموزشی',
    description: 'بدون پیش‌پردازش؛ محاسبهٔ دید فقط هنگام گسترش رأس‌ها در زمان پرس‌وجو.',
    statusNote: 'نسخهٔ آموزشی هم‌خانواده با ایدهٔ محاسبهٔ آنلاین؛ روش دقیق Hechenberger et al. پیاده‌سازی نشده است.',
  },
  {
    id: 'cdt',
    label: 'CDT + پالایش روپرت',
    shortLabel: 'CDT + Ruppert',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'مثلث‌بندی مقید دِلونی روی موانع و پالایش با نقاط اشتاینر برای مش ناوبری خوش‌شکل.',
  },
  {
    id: 'graph',
    label: 'ساخت گراف از مثلث‌بندی',
    shortLabel: 'Graph Build',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'استخراج رأس‌ها، یال‌های مجاز/غیرمجاز و وزن‌های اقلیدسی از مثلث‌بندی.',
  },
  {
    id: 'ch',
    label: 'سلسله‌مراتب انقباضی (CH)',
    shortLabel: 'CH',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'ترتیب انقباض با اختلاف یال، ساخت میان‌برها، پرس‌وجوی دوطرفهٔ رو به بالا و بازگشایی مسیر.',
  },
  {
    id: 'soch',
    label: 'SO-CH',
    shortLabel: 'SO-CH',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'بهینه‌سازی وزن میان‌برها با دید مستقیم و وزن‌های به‌روزشده به ترتیب سطح صعودی.',
  },
  {
    id: 'full',
    label: 'Full-Opt',
    shortLabel: 'Full-Opt',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'گراف دید روی رأس‌های مسیر و دایکسترا؛ کیفیت بالا با هزینهٔ Θ(k²) بررسی دید.',
  },
  {
    id: 'greedy',
    label: 'Greedy-Opt',
    shortLabel: 'Greedy-Opt',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'پرش حریصانه به رأس قبل از نخستین رأس نامرئی؛ O(k) بررسی دید.',
  },
  {
    id: 'funnel',
    label: 'الگوریتم قیفی (Funnel)',
    shortLabel: 'Funnel',
    group: 'paper',
    badge: 'پیاده‌سازی مقاله',
    description: 'استخراج راهروی مثلثی و اجرای زندهٔ الگوریتم قیف برای کوتاه‌ترین مسیر هندسی داخل راهرو.',
  },
  {
    id: 'lower',
    label: 'کران پایین با ساده‌سازی موانع',
    shortLabel: 'Lower Bound',
    group: 'extra',
    badge: 'کمکی',
    description: 'بریدن گوشه‌های محدب، گراف دید نمونهٔ ساده‌شده و دایکسترا برای کران پایین طول بهینه.',
  },
];

export const METHOD_MAP: Record<MethodId, MethodInfo> = Object.fromEntries(METHODS.map((m) => [m.id, m])) as any;

export const COMPARISON_METHODS: MethodId[] = [
  'visibility',
  'continuous',
  'fptas',
  'meshastar',
  'cpd',
  'online',
  'ch',
  'soch',
  'full',
  'greedy',
  'funnel',
];

export interface OptimalInfo {
  length: number;
  vertices: number;
  edges: number;
  timeMs: number;
}

export function computeOptimal(env: Environment): OptimalInfo {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const vg = buildVisibilityGraph(env);
  const d = dijkstra(vg.adj, vg.source, vg.target);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { length: d.dist[vg.target], vertices: vg.vertices.length, edges: vg.edges.length, timeMs: t1 - t0 };
}

export function runMethod(id: MethodId, env: Environment, settings: SimSettings = DEFAULT_SETTINGS, optimal?: OptimalInfo): Trace {
  const opt = optimal ?? computeOptimal(env);
  const L = isFinite(opt.length) ? opt.length : undefined;
  switch (id) {
    case 'visibility':
      return buildVisibilityGraphTrace(env, settings, L);
    case 'continuous':
      return buildContinuousTrace(env, settings, L);
    case 'fptas':
      return buildFptasTrace(env, settings, L);
    case 'meshastar':
      return buildMeshAstarTrace(env, settings, L);
    case 'cpd':
      return buildCpdTrace(env, settings, L);
    case 'online':
      return buildOnlineTrace(env, settings, L);
    case 'cdt':
      return buildCdtTrace(env, settings);
    case 'graph':
      return buildGraphTrace(env, settings);
    case 'ch':
      return buildCHTrace(env, settings, L);
    case 'soch':
      return buildSOCHTrace(env, settings, L);
    case 'full':
      return buildFullTrace(env, settings, L);
    case 'greedy':
      return buildGreedyTrace(env, settings, L);
    case 'funnel':
      return buildFunnelTrace(env, settings, L);
    case 'lower':
      return buildLowerBoundTrace(env, settings, L);
  }
}

export interface ComparisonRow {
  methodId: MethodId;
  label: string;
  badge: MethodBadge;
  group: MethodGroup;
  pathLength?: number;
  qualityPct?: number;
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
  steps: number;
  notes?: string;
}

export interface ComparisonResult {
  optimal: OptimalInfo;
  rows: ComparisonRow[];
  totalRunMs: number;
}

export function runComparison(env: Environment, settings: SimSettings): ComparisonResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const optimal = computeOptimal(env);
  const rows: ComparisonRow[] = [];
  for (const id of COMPARISON_METHODS) {
    const info = METHOD_MAP[id];
    const trace = runMethod(id, env, settings, optimal);
    const m: RunMetrics = trace.metrics;
    rows.push({
      methodId: id,
      label: info.label,
      badge: info.badge,
      group: info.group,
      pathLength: m.pathLength,
      qualityPct: m.qualityPct,
      buildTimeMs: m.buildTimeMs,
      prepTimeMs: m.prepTimeMs,
      queryTimeMs: m.queryTimeMs,
      totalTimeMs:
        m.pathLength !== undefined && m.queryTimeMs !== undefined
          ? (m.buildTimeMs ?? 0) + (m.prepTimeMs ?? 0) + m.queryTimeMs
          : undefined,
      vertices: m.vertices,
      edges: m.edges,
      shortcuts: m.shortcuts,
      searchOps: m.searchOps,
      visibilityChecks: m.visibilityChecks,
      trianglesWalked: m.trianglesWalked,
      pathPoints: m.pathPoints,
      steps: trace.steps.length,
      notes: info.statusNote,
    });
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { optimal, rows, totalRunMs: t1 - t0 };
}
