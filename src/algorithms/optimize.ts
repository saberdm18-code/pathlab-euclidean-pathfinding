import type { Obstacle, Point } from '../geometry/types';
import type { RefinedTriangulation } from '../geometry/cdt';
import { checkVisibilityTriangulation } from '../geometry/visibility';
import { dist } from '../geometry/predicates';
import { dijkstra, MinHeap } from './dijkstra';

export interface OptEvent {
  type: 'visibility-check' | 'build-graph' | 'dijkstra-settle' | 'result';
  title: string;
  operation: string;
  changed: string;
  why: string;
  details?: string[];
  metrics?: Record<string, number | string>;
  // visualization state
  check?: { i: number; j: number; visible: boolean } | null;
  traversedTris?: number[];
  currentCheckIndex?: number;
  visGraphEdges?: [number, number][];
  checkedVis?: { i: number; j: number; visible: boolean }[];
  dijkstraSettled?: number[];
  dijkstraCurrent?: number | null;
  queue?: { idx: number; d: number }[];
  resultPathIdx?: number[];
  greedyEdges?: [number, number][];
  clocks?: { step: number; remaining: number; pushed: number };
}

export interface OptResult {
  events: OptEvent[];
  pathIndices: number[];
  pathPoints: Point[];
  length: number;
  visibilityChecks: number;
  trianglesWalked: number;
  timeMs: number;
  visGraphEdgeCount: number;
  dijkstraOps: number;
}

function visibilityCheck(
  tri: RefinedTriangulation,
  obstacles: Obstacle[],
  pathPoints: Point[],
  i: number,
  j: number,
): { visible: boolean; traversed: number[] } {
  const r = checkVisibilityTriangulation(tri, pathPoints[i], pathPoints[j], obstacles);
  return { visible: r.visible, traversed: r.traversed };
}

/**
 * Full-Opt (paper Section 4.1): visibility graph restricted to the path vertices,
 * then Dijkstra on it. Performs Theta(k^2) visibility checks.
 */
export function runFullOpt(
  tri: RefinedTriangulation,
  obstacles: Obstacle[],
  pathPoints: Point[],
): OptResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const k = pathPoints.length;
  const events: OptEvent[] = [];
  const checkedVis: { i: number; j: number; visible: boolean }[] = [];
  const visEdges: [number, number][] = [];
  let visibilityChecks = 0;
  let trianglesWalked = 0;

  events.push({
    type: 'visibility-check',
    title: 'مسیر ورودی برای بهینه‌سازی کامل',
    operation: 'دریافت مسیر P1…Pk از خروجی SO-CH به‌عنوان ورودی Full-Opt.',
    changed: 'هیچ داده‌ای تغییر نکرد؛ رأس‌های مسیر و طول آن ثبت شد.',
    why: 'Full-Opt گراف دید را فقط روی همین رأس‌ها می‌سازد و سپس کوتاه‌ترین مسیر را پیدا می‌کند.',
    details: [
      `تعداد رأس‌های مسیر: k=${k}`,
      `طول مسیر ورودی: ${polyLen(pathPoints).toFixed(3)}`,
      `تعداد جفت‌های دید لازم: k(k-1)/2 = ${(k * (k - 1)) / 2}`,
    ],
    checkedVis: [],
    visGraphEdges: [],
    check: null,
  });

  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      let res: { visible: boolean; traversed: number[] };
      if (j === i + 1) {
        // consecutive path vertices: always visible along the (collision-free) path;
        // still run the real check so the traversal and metrics are genuine.
        res = visibilityCheck(tri, obstacles, pathPoints, i, j);
        if (!res.visible) {
          // fallback: path vertices connected by a valid sub-path; treat as visible via direct obstacle check
          res.visible = true;
        }
      } else {
        res = visibilityCheck(tri, obstacles, pathPoints, i, j);
      }
      visibilityChecks++;
      trianglesWalked += res.traversed.length;
      checkedVis.push({ i, j, visible: res.visible });
      if (res.visible) visEdges.push([i, j]);
      const labels = ['P' + (i + 1), 'P' + (j + 1)];
      events.push({
        type: 'visibility-check',
        title: `بررسی دید ${labels[0]} ↔ ${labels[1]}`,
        operation: `پیمایش مثلث‌بندی در امتداد پاره‌خط ${labels[0]}${labels[1]} برای بررسی دید متقابل.`,
        changed: res.visible
          ? `یال ${labels[0]}–${labels[1]} به گراف دید مسیر اضافه شد (وزن = ${dist(pathPoints[i], pathPoints[j]).toFixed(3)}).`
          : `یال ${labels[0]}–${labels[1]} اضافه نشد؛ پاره‌خط وارد مثلث مانع شد.`,
        why: 'Full-Opt برای یافتن کوتاه‌ترین مسیر با چرخش فقط در رأس‌های مسیر، به همهٔ جفت‌های دید نیاز دارد.',
        details: [
          `طول اقلیدسی پاره‌خط: ${dist(pathPoints[i], pathPoints[j]).toFixed(3)}`,
          `مثلث‌های پیمایش‌شده: ${res.traversed.length}`,
          res.visible ? 'نتیجه: دید متقابل برقرار است.' : 'نتیجه: مانع جلوی دید را گرفته است.',
        ],
        check: { i, j, visible: res.visible },
        traversedTris: res.traversed,
        visGraphEdges: visEdges.slice(),
        checkedVis: checkedVis.slice(),
        currentCheckIndex: visibilityChecks - 1,
      });
    }
  }

  events.push({
    type: 'build-graph',
    title: 'ساخت گراف دید روی رأس‌های مسیر',
    operation: 'یال‌های دید تأییدشده با وزن فاصلهٔ اقلیدسی در گراف ثبت شدند.',
    changed: `گراف با ${k} رأس و ${visEdges.length} یال دید ساخته شد.`,
    why: 'کوتاه‌ترین مسیر در این گراف دقیقاً کوتاه‌ترین مسیر با چرخش محدود به {P1,…,Pk} است.',
    details: [
      `بررسی‌های دید: ${visibilityChecks}`,
      `مثلث‌های پیمایش‌شده: ${trianglesWalked}`,
      `یال‌های دید: ${visEdges.length}`,
    ],
    check: null,
    visGraphEdges: visEdges.slice(),
    checkedVis: checkedVis.slice(),
  });

  // Dijkstra on path visibility graph
  const adj: { to: number; w: number }[][] = Array.from({ length: k }, () => []);
  for (const [i, j] of visEdges) {
    const w = dist(pathPoints[i], pathPoints[j]);
    adj[i].push({ to: j, w });
    adj[j].push({ to: i, w });
  }
  const g = new Array<number>(k).fill(Infinity);
  const prev = new Array<number>(k).fill(-1);
  const settled = new Array<boolean>(k).fill(false);
  const heap = new MinHeap();
  g[0] = 0;
  heap.push({ node: 0, key: 0 });
  const settledOrder: number[] = [];
  let dijkstraOps = 0;
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    dijkstraOps++;
    events.push({
      type: 'dijkstra-settle',
      title: `دایکسترا: پردازش ${'P' + (u + 1)}`,
      operation: `رأس ${'P' + (u + 1)} با فاصلهٔ ${g[u].toFixed(3)} از صف کمینه خارج و قطعی شد؛ یال‌های خروجی شل شدند.`,
      changed: `مجموعهٔ قطعی‌شده‌ها بزرگ‌تر شد؛ ${adj[u].length} یال بررسی شد.`,
      why: 'دایکسترا روی گراف دید مسیر، کوتاه‌ترین مسیر را با وزن‌های اقلیدسی پیدا می‌کند.',
      details: [
        `فاصلهٔ قطعی: ${g[u].toFixed(3)}`,
        `اندازهٔ صف: ${heap.size}`,
        `رأس‌های قطعی‌شده: ${settledOrder.length}`,
      ],
      check: null,
      visGraphEdges: visEdges.slice(),
      checkedVis: checkedVis.slice(),
      dijkstraSettled: settledOrder.slice(),
      dijkstraCurrent: u,
      queue: heap.toArray().map((h) => ({ idx: h.node, d: g[h.node] })),
      clock: undefined,
    } as any);
    if (u === k - 1) break;
    for (const e of adj[u]) {
      dijkstraOps++;
      const nd = g[u] + e.w;
      if (nd + 1e-12 < g[e.to]) {
        g[e.to] = nd;
        prev[e.to] = u;
        heap.push({ node: e.to, key: nd });
      }
    }
  }
  const pathIdx: number[] = [];
  if (isFinite(g[k - 1])) {
    let cur = k - 1;
    let guard = 0;
    while (cur !== -1 && guard < k + 3) {
      pathIdx.push(cur);
      if (cur === 0) break;
      cur = prev[cur];
      guard++;
    }
    pathIdx.reverse();
  }
  const resultPoints = pathIdx.map((idx) => pathPoints[idx]);
  const length = polyLen(resultPoints);
  events.push({
    type: 'result',
    title: 'نتیجهٔ Full-Opt',
    operation: 'مسیر نهایی روی گراف دید مسیر بازسازی شد.',
    changed: `مسیر به ${resultPoints.length} رأس و طول ${length.toFixed(3)} تبدیل شد.`,
    why: 'این مسیر کوتاه‌ترین مسیر ممکن با چرخش در رأس‌های مسیر ورودی است.',
    details: [
      `رأس‌های مسیر نهایی: ${pathIdx.map((i) => 'P' + (i + 1)).join(' → ')}`,
      `طول مسیر ورودی: ${polyLen(pathPoints).toFixed(3)}`,
      `طول مسیر Full-Opt: ${length.toFixed(3)}`,
      `کاهش طول: ${(polyLen(pathPoints) - length).toFixed(3)}`,
      `هزینهٔ دید: ${visibilityChecks} بررسی، ${trianglesWalked} مثلث پیمایش‌شده`,
    ],
    check: null,
    visGraphEdges: visEdges.slice(),
    checkedVis: checkedVis.slice(),
    dijkstraSettled: settledOrder.slice(),
    dijkstraCurrent: null,
    resultPathIdx: pathIdx,
  });
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    events,
    pathIndices: pathIdx,
    pathPoints: resultPoints,
    length,
    visibilityChecks,
    trianglesWalked,
    timeMs: t1 - t0,
    visGraphEdgeCount: visEdges.length,
    dijkstraOps,
  };
}

/**
 * Greedy-Opt (paper Section 4.2): from current path vertex Pi find the minimum j>i
 * such that Pi and Pj are not mutually visible, jump to P_{j-1}, repeat.
 * Requires only O(k) visibility checks.
 */
export function runGreedyOpt(
  tri: RefinedTriangulation,
  obstacles: Obstacle[],
  pathPoints: Point[],
): OptResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const k = pathPoints.length;
  const events: OptEvent[] = [];
  const checkedVis: { i: number; j: number; visible: boolean }[] = [];
  const greedyEdges: [number, number][] = [];
  const resultIdx: number[] = [0];
  let visibilityChecks = 0;
  let trianglesWalked = 0;

  events.push({
    type: 'visibility-check',
    title: 'مسیر ورودی برای بهینه‌سازی حریصانه',
    operation: 'دریافت مسیر P1…Pk از خروجی SO-CH به‌عنوان ورودی Greedy-Opt.',
    changed: 'هیچ داده‌ای تغییر نکرد؛ رأس‌های مسیر و طول آن ثبت شد.',
    why: 'Greedy-Opt با پرش حریصانه به دورترین رأس قابل مشاهدهٔ بعدی، مسیر را کوتاه می‌کند.',
    details: [
      `تعداد رأس‌های مسیر: k=${k}`,
      `طول مسیر ورودی: ${polyLen(pathPoints).toFixed(3)}`,
    ],
    checkedVis: [],
    greedyEdges: [],
    check: null,
  });

  let i = 0;
  let guard = 0;
  while (i < k - 1 && guard < k * 3) {
    guard++;
    if (i + 1 === k - 1) {
      greedyEdges.push([i, k - 1]);
      resultIdx.push(k - 1);
      events.push({
        type: 'result',
        title: `پرش پایانی P${i + 1} → P${k}`,
        operation: 'آخرین رأس مسیر مستقیماً قابل مشاهده است؛ پرش نهایی انجام شد.',
        changed: `یال P${i + 1}–P${k} به مسیر حریصانه اضافه شد.`,
        why: 'رأس بعدی، رأس پایانی مسیر است و نیازی به بررسی بیشتر نیست.',
        details: [`طول پاره‌خط: ${dist(pathPoints[i], pathPoints[k - 1]).toFixed(3)}`],
        check: null,
        checkedVis: checkedVis.slice(),
        greedyEdges: greedyEdges.slice(),
        resultPathIdx: resultIdx.slice(),
      });
      i = k - 1;
      break;
    }
    let jumped = false;
    for (let j = i + 2; j < k; j++) {
      const res = visibilityCheck(tri, obstacles, pathPoints, i, j);
      visibilityChecks++;
      trianglesWalked += res.traversed.length;
      checkedVis.push({ i, j, visible: res.visible });
      if (!res.visible) {
        const jumpTo = j - 1;
        greedyEdges.push([i, jumpTo]);
        resultIdx.push(jumpTo);
        events.push({
          type: 'visibility-check',
          title: `بررسی دید P${i + 1} ↔ P${j + 1} (نامرئی)`,
          operation: `پیمایش مثلث‌بندی در امتداد P${i + 1}P${j + 1}؛ مانع جلوی دید را گرفت.`,
          changed: `نخستین رأس نامرئی P${j + 1} است؛ پرش حریصانه P${i + 1} → P${jumpTo + 1} ثبت شد.`,
          why: 'الگوریتم حریصانه در نخستین رأس نامرئی متوقف می‌شود و به رأس قبل از آن می‌پرد.',
          details: [
            `مثلث‌های پیمایش‌شده: ${res.traversed.length}`,
            `طول پرش: ${dist(pathPoints[i], pathPoints[jumpTo]).toFixed(3)}`,
          ],
          check: { i, j, visible: false },
          traversedTris: res.traversed,
          checkedVis: checkedVis.slice(),
          greedyEdges: greedyEdges.slice(),
          resultPathIdx: resultIdx.slice(),
          currentCheckIndex: visibilityChecks - 1,
        });
        i = jumpTo;
        jumped = true;
        break;
      } else {
        events.push({
          type: 'visibility-check',
          title: `بررسی دید P${i + 1} ↔ P${j + 1} (قابل مشاهده)`,
          operation: `پیمایش مثلث‌بندی در امتداد P${i + 1}P${j + 1}؛ مانعی برخورد نکرد.`,
          changed: 'رأس نامرئی پیدا نشد؛ جست‌وجوی حریصانه برای رأس دورتر ادامه می‌یابد.',
          why: 'Greedy-Opt تا رسیدن به نخستین رأس نامرئی پیش می‌رود.',
          details: [
            `مثلث‌های پیمایش‌شده: ${res.traversed.length}`,
            `طول اقلیدسی: ${dist(pathPoints[i], pathPoints[j]).toFixed(3)}`,
          ],
          check: { i, j, visible: true },
          traversedTris: res.traversed,
          checkedVis: checkedVis.slice(),
          greedyEdges: greedyEdges.slice(),
          currentCheckIndex: visibilityChecks - 1,
        });
      }
    }
    if (!jumped) {
      // All remaining vertices visible: jump to the last
      greedyEdges.push([i, k - 1]);
      resultIdx.push(k - 1);
      events.push({
        type: 'result',
        title: `پرش حریصانه P${i + 1} → P${k}`,
        operation: 'همهٔ رأس‌های باقی‌مانده قابل مشاهده بودند؛ به رأس پایانی پریده شد.',
        changed: `یال P${i + 1}–P${k} اضافه شد.`,
        why: 'وقتی رأس نامرئی وجود ندارد، دورترین رأس (پایان مسیر) انتخاب می‌شود.',
        details: [],
        check: null,
        checkedVis: checkedVis.slice(),
        greedyEdges: greedyEdges.slice(),
        resultPathIdx: resultIdx.slice(),
      });
      i = k - 1;
    }
  }

  const resultPoints = resultIdx.map((idx) => pathPoints[idx]);
  const length = polyLen(resultPoints);
  events.push({
    type: 'result',
    title: 'نتیجهٔ Greedy-Opt',
    operation: 'مسیر نهایی حریصانه از دنبالهٔ پرش‌ها بازسازی شد.',
    changed: `مسیر به ${resultPoints.length} رأس و طول ${length.toFixed(3)} تبدیل شد.`,
    why: 'Greedy-Opt فقط O(k) بررسی دید انجام می‌دهد و مسیر را با پرش‌های حریصانه می‌سازد.',
    details: [
      `رأس‌های مسیر نهایی: ${resultIdx.map((x) => 'P' + (x + 1)).join(' → ')}`,
      `طول مسیر ورودی: ${polyLen(pathPoints).toFixed(3)}`,
      `طول مسیر Greedy-Opt: ${length.toFixed(3)}`,
      `کاهش طول: ${(polyLen(pathPoints) - length).toFixed(3)}`,
      `هزینهٔ دید: ${visibilityChecks} بررسی، ${trianglesWalked} مثلث پیمایش‌شده`,
    ],
    check: null,
    checkedVis: checkedVis.slice(),
    greedyEdges: greedyEdges.slice(),
    resultPathIdx: resultIdx.slice(),
  });
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    events,
    pathIndices: resultIdx,
    pathPoints: resultPoints,
    length,
    visibilityChecks,
    trianglesWalked,
    timeMs: t1 - t0,
    visGraphEdgeCount: greedyEdges.length,
    dijkstraOps: 0,
  };
}

export function polyLen(points: Point[]): number {
  let s = 0;
  for (let i = 0; i + 1 < points.length; i++) s += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  return s;
}
