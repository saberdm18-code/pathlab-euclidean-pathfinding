import type { Environment, Point } from '../geometry/types';
import { dist, pointInPolygonStrict, polygonSignedArea } from '../geometry/predicates';
import { pointsVisible, pathCollidesWithObstacles, findFirstCollision, polylineLength, segmentBlockedByObstacles } from '../geometry/polygon';
import {
  buildVisibilityVertices,
  buildVisibilityGraph,
  type VGVertex,
  type VisibilityGraphData,
} from './visibilityGraph';
import { MinHeap, dijkstra, type SearchEdge } from './dijkstra';
import { buildPipelineBase, activeVertexCount, fmt, now, type SimSettings } from './prereq';
import type { EdgeStyle, SceneEdge, ScenePoint, SceneQueueItem, Step, Trace } from './types';

function queueToScene(heap: MinHeap, dist: number[]): SceneQueueItem[] {
  const out: SceneQueueItem[] = [];
  const seen = new Set<number>();
  for (const it of heap.toArray()) {
    if (seen.has(it.node)) continue;
    seen.add(it.node);
    if (isFinite(dist[it.node])) out.push({ v: it.node, label: `رأس ${it.node}`, d: dist[it.node] });
  }
  return out;
}

function queueToLines(heap: MinHeap, dist: number[]): string[] {
  return queueToScene(heap, dist)
    .slice(0, 8)
    .map((q) => `${q.label}: ${fmt(q.d)}`);
}

// ---------- Visibility graph trace ----------

export function buildVisibilityGraphTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const { vertices, source, target } = buildVisibilityVertices(env);
  const n = vertices.length;
  const steps: Step[] = [];
  const obstacleVerts = vertices.filter((v) => v.role === 'obstacle').length;
  const queryVerts = vertices.filter((v) => v.role === 'query').length;
  steps.push({
    phase: 'data',
    title: 'ایجاد داده‌ها: رأس‌های موانع و نقاط مبدأ/مقصد',
    operation: 'همهٔ رأس‌های چندضلعی‌های مانع و نقاط مبدأ و مقصد به‌عنوان رأس‌های گراف دید گردآوری شدند.',
    changed: `${n} رأس ثبت شد (${obstacleVerts} رأس مانع، ${queryVerts} رأس پرس‌وجو).`,
    why: 'مسیر بهینهٔ اقلیدسی فقط در رأس‌های محدب موانع تغییر جهت می‌دهد؛ پس گراف دید روی این رأس‌ها ساخته می‌شود.',
    details: [
      `رأس‌های موانع: ${obstacleVerts}`,
      `مبدأ: رأس ${source} (${env.start.x.toFixed(1)}, ${env.start.y.toFixed(1)}) • مقصد: رأس ${target} (${env.target.x.toFixed(1)}, ${env.target.y.toFixed(1)})`,
      `تعداد کل جفت‌های ممکن برای بررسی دید: ${(n * (n - 1)) / 2}`,
    ],
    metrics: { vertices: n },
    scene: {
      kind: 'visibility',
      vertices,
      visibleEdges: [],
      currentSource: null,
      currentCheck: null,
    },
  });
  const t0 = now();
  const visibleEdges: [number, number][] = [];
  const weights: number[] = [];
  const adj: SearchEdge[][] = vertices.map(() => []);
  const edgeIdByPair = new Map<string, number>();
  let checkCount = 0;
  for (let i = 0; i < n; i++) {
    const newEdges: [number, number][] = [];
    let blocked = 0;
    let checksHere = 0;
    for (let j = i + 1; j < n; j++) {
      checksHere++;
      checkCount++;
      const vis = pointsVisible(vertices[i], vertices[j], env.obstacles);
      if (vis) {
        const id = weights.length;
        const w = dist(vertices[i], vertices[j]);
        weights.push(w);
        visibleEdges.push([i, j]);
        newEdges.push([i, j]);
        edgeIdByPair.set(`${i}-${j}`, id);
        adj[i].push({ to: j, w, edgeId: id });
        adj[j].push({ to: i, w, edgeId: id });
      } else blocked++;
    }
    if (checksHere > 0) {
      steps.push({
        phase: 'process',
        title: `ساخت گراف دید — بررسی دید رأس ${i} با رأس‌های بعدی`,
        operation: `آزمون برخورد پاره‌خط از رأس ${i} (${vertices[i].x.toFixed(1)}, ${vertices[i].y.toFixed(1)}) با هر رأس j>i در برابر همهٔ موانع انجام شد.`,
        changed: `${newEdges.length} یال قابل مشاهده اضافه شد؛ ${blocked} جفت نامرئی بود (${checksHere} بررسی).`,
        why: 'در گراف دید هر جفت رأس قابل مشاهده با یال مستقیم و وزن فاصلهٔ اقلیدسی به هم وصل می‌شوند.',
        details: [
          `طول یال‌های جدید: ${newEdges.slice(0, 6).map(([a, b]) => dist(vertices[a], vertices[b]).toFixed(2)).join('، ')}${newEdges.length > 6 ? '، ...' : ''}`,
          `مجموع یال‌های دید تا این لحظه: ${visibleEdges.length}`,
          `رأس‌های نامرئی از دید رأس ${i}: ${blocked} از ${checksHere}`,
        ],
        metrics: { edges: visibleEdges.length, checks: checkCount, blocked },
        scene: {
          kind: 'visibility',
          vertices,
          visibleEdges: visibleEdges.slice(),
          newEdges,
          currentSource: i,
          currentCheck: null,
        },
      });
    }
  }
  const t1 = now();
  const buildMs = t1 - t0;

  // Dijkstra steps
  const g = new Array<number>(n).fill(Infinity);
  const prevV = new Array<number>(n).fill(-1);
  const prevE = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const heap = new MinHeap();
  g[source] = 0;
  heap.push({ node: source, key: 0 });
  let ops = 0;
  let reached = false;
  steps.push({
    phase: 'search',
    title: 'آغاز دایکسترا روی گراف دید',
    operation: `دایکسترا از رأس مبدأ ${source} روی ${visibleEdges.length} یال قابل مشاهده آغاز شد.`,
    changed: 'فاصلهٔ مبدأ صفر شد؛ صف کمینه با مبدأ مقداردهی شد.',
    why: 'دایکسترا کوتاه‌ترین مسیر را در گراف دید پیدا می‌کند؛ چون گراف دید همهٔ مسیرهای بهینه را شامل می‌شود، پاسخ دقیقاً بهینه است.',
    details: [`رأس‌های گراف: ${n} • یال‌ها: ${visibleEdges.length}`, `وزن یال‌ها = فاصلهٔ اقلیدسی دو سر`],
    metrics: { edges: visibleEdges.length },
    queueForward: queueToLines(heap, g),
    scene: {
      kind: 'visibility',
      vertices,
      visibleEdges: visibleEdges.slice(),
      exploredEdges: [],
      settled: [],
      currentVertex: null,
      queue: queueToScene(heap, g),
      currentSource: null,
      currentCheck: null,
    },
  });
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    ops++;
    const exploredNew: [number, number][] = [];
    if (u === target) {
      steps.push({
        phase: 'search',
        title: `دایکسترا: پردازش رأس مقصد ${u}`,
        operation: 'رأس مقصد از صف کمینه خارج شد؛ کوتاه‌ترین مسیر به آن قطعی است.',
        changed: `فاصلهٔ مقصد = ${fmt(g[u])}`,
        why: 'با قطعی شدن مقصد، جست‌وجوی دایکسترا پایان می‌یابد.',
        details: [`رأس‌های قطعی‌شده: ${settledOrder.length}`, `عملیات تا این لحظه: ${ops}`],
        metrics: { distance: Number(g[u].toFixed(4)), settled: settledOrder.length },
        queueForward: queueToLines(heap, g),
        scene: {
          kind: 'visibility',
          vertices,
          visibleEdges: visibleEdges.slice(),
          exploredEdges: exploredFromSettled(settledOrder, adj, visibleEdges),
          settled: settledOrder.slice(),
          currentVertex: u,
          queue: queueToScene(heap, g),
          currentSource: null,
          currentCheck: null,
        },
      });
      reached = true;
      break;
    }
    for (const e of adj[u]) {
      ops++;
      const nd = g[u] + e.w;
      if (nd + 1e-12 < g[e.to]) {
        g[e.to] = nd;
        prevV[e.to] = u;
        prevE[e.to] = e.edgeId ?? -1;
        heap.push({ node: e.to, key: nd });
        exploredNew.push([u, e.to]);
      }
    }
    steps.push({
      phase: 'search',
      title: `دایکسترا: پردازش رأس ${u} (${vertices[u].role === 'obstacle' ? 'رأس مانع' : 'رأس پرس‌وجو'})`,
      operation: `رأس ${u} با فاصلهٔ ${fmt(g[u])} قطعی شد؛ ${adj[u].length} یال خروجی بررسی و شل شدند.`,
      changed: `مجموعهٔ قطعی‌شده‌ها بزرگ‌تر شد؛ ${exploredNew.length} یال باعث بهبود فاصله شد.`,
      why: 'دایکسترا همیشه رأس با کمترین فاصلهٔ موقت را قطعی می‌کند.',
      details: [
        `فاصلهٔ قطعی: ${fmt(g[u])}`,
        `اندازهٔ صف: ${heap.size} • رأس‌های قطعی‌شده: ${settledOrder.length}`,
        `مختصات: (${vertices[u].x.toFixed(2)}, ${vertices[u].y.toFixed(2)})`,
      ],
      metrics: { distance: Number(g[u].toFixed(4)), settled: settledOrder.length, edgesRelaxed: adj[u].length },
      queueForward: queueToLines(heap, g),
      settledForward: settledOrder.map((v) => `v${v}`),
      scene: {
        kind: 'visibility',
        vertices,
        visibleEdges: visibleEdges.slice(),
        exploredEdges: exploredFromSettled(settledOrder, adj, visibleEdges),
        newEdges: exploredNew,
        settled: settledOrder.slice(),
        currentVertex: u,
        queue: queueToScene(heap, g),
        currentSource: null,
        currentCheck: null,
      },
    });
  }
  const t2 = now();
  const queryMs = t2 - t1;
  // reconstruct path
  const pathIdx: number[] = [];
  if (isFinite(g[target])) {
    let cur = target;
    let guard = 0;
    while (cur !== -1 && guard < n + 3) {
      pathIdx.push(cur);
      if (cur === source) break;
      cur = prevV[cur];
      guard++;
    }
    pathIdx.reverse();
  }
  const pathPoints: Point[] = pathIdx.map((i) => ({ x: vertices[i].x, y: vertices[i].y }));
  const length = polylineLength(pathPoints);
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  const finalScene: Step['scene'] = {
    kind: 'visibility',
    vertices,
    visibleEdges: visibleEdges.map(([u, v]) => [u, v] as [number, number]),
    exploredEdges: [],
    settled: settledOrder.slice(),
    currentVertex: null,
    queue: [],
    pathVertices: pathIdx,
    pathPoints,
    currentSource: null,
    currentCheck: null,
    paths: [{ points: pathPoints, style: 'optimal', width: 0.95 }],
  };
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر گراف دید',
    operation: 'بررسی برخورد پاره‌خط‌های مسیر بهینه با موانع و تطبیق طول.',
    changed: 'مسیر بهینه بررسی شد.',
    why: 'مسیر گراف دید باید بدون برخورد با موانع باشد؛ چون هر یال آن از آزمون دید عبور کرده است.',
    details: [
      collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `طول هندسی مسیر: ${fmt(length)} • طول دایکسترا: ${fmt(g[target])}`,
      `مسیر بهینه: ${pathIdx.join(' → ')}`,
    ],
    metrics: { collision: collides ? 1 : 0, pathLength: Number(length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : 100;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ گراف دید + دایکسترا',
    operation: 'مسیر بهینهٔ اقلیدسی و آمار ساخت/جست‌وجو محاسبه شد.',
    changed: 'مسیر بهینه ثبت شد.',
    why: 'این روش پاسخ دقیق می‌دهد اما اندازهٔ گراف می‌تواند در بدترین حالت Θ(n²) باشد.',
    details: [
      `طول مسیر بهینه: ${fmt(length)}`,
      optimalLength ? `کیفیت نسبت به بهینه: ${quality.toFixed(2)}٪ (دقیق)` : 'این مسیر خود مرجع بهینه است.',
      `رأس‌ها: ${n} • یال‌های قابل مشاهده: ${visibleEdges.length} از ${(n * (n - 1)) / 2} جفت ممکن`,
      `زمان ساخت گراف دید (JS): ${fmt(buildMs, 2)} ms • زمان دایکسترا: ${fmt(queryMs, 3)} ms`,
      `عملیات جست‌وجو: ${ops} • رأس‌های قطعی‌شده: ${settledOrder.length}`,
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: Number(length.toFixed(4)),
      qualityPct: optimalLength ? Number(quality.toFixed(2)) : 100,
      buildTimeMs: Number(buildMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: n,
      edges: visibleEdges.length,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: checkCount,
      pathPoints: pathPoints.length,
    },
    scene: finalScene,
  });
  const maxPairs = (n * (n - 1)) / 2;
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت گراف دید',
    operation: 'بررسی رشد درجهٔ دوم تعداد یال‌ها و هزینهٔ ساخت.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'گراف دید پاسخ بهینه می‌دهد اما در بدترین حالت Θ(n²) یال دارد و برای نمونه‌های بزرگ (مانند Planet با ۱۵٫۴ میلیون رأس) ساختنی نیست.',
    details: [
      `تعداد جفت‌های بررسی‌شده: ${checkCount} = n(n−1)/2 برای n=${n}`,
      `یال‌های قابل مشاهده: ${visibleEdges.length} (${((visibleEdges.length / maxPairs) * 100).toFixed(1)}٪ جفت‌ها)`,
      'در مقاله: Aegaeis با ۲۰۷ هزار رأس ۳۱۰ میلیون یال (۱۵۹ ثانیه)، Medi با ۳۱۶ هزار رأس ۷۲۱ میلیون یال (۴۶۶ ثانیه)، Pata با ۱ میلیون رأس ۳۱۵ میلیون یال (۲۴۰ ثانیه)؛ ساخت گراف دید Planet ناممکن است.',
      'حافظهٔ مورد نیاز O(K) است و با K ~ Θ(n²) به سرعت غیرعملی می‌شود.',
      'زمان‌های مرورگر JS با زمان‌های C++ مقاله قابل مقایسهٔ مستقیم نیستند.',
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      buildTimeMs: Number(buildMs.toFixed(2)),
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: n,
      edges: visibleEdges.length,
      visibilityChecks: checkCount,
    },
    scene: finalScene,
  });
  return {
    methodId: 'visibility',
    title: 'گراف دید + دایکسترا',
    subtitle: 'روش دقیق کلاسیک: اتصال همهٔ جفت رأس‌های قابل مشاهده و دایکسترا روی گراف',
    kind: 'previous',
    implementationNote:
      'دید متقابل با آزمون واقعی برخورد پاره‌خط با داخل موانع چندضلعی (روش مستقیم و مقاوم) بررسی می‌شود. این روش پاسخ دقیقاً بهینه می‌دهد و مرجع کیفیت سایر روش‌ها در شبیه‌ساز است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: Number(length.toFixed(4)),
      qualityPct: optimalLength ? Number(quality.toFixed(2)) : 100,
      buildTimeMs: Number(buildMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: n,
      edges: visibleEdges.length,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: checkCount,
      pathPoints: pathPoints.length,
    },
    limitations: [
      'تعداد یال‌ها در بدترین حالت Θ(n²) است؛ ساخت گراف برای نمونه‌های چند میلیون رأسی ناممکن می‌شود.',
      'هزینهٔ ساخت گراف O(n² · بررسی برخورد) است؛ زمان ساخت در نمونه‌های بزرگ غالب می‌شود.',
      'پرس‌وجوی دایکسترا روی گراف بسیار متراکم کند است (در مقاله برای Planet ۳٬۴۰۶٫۸ ms با گراف مش).',
    ],
  };
}

function exploredFromSettled(settled: number[], adj: SearchEdge[][], _edges: [number, number][]): [number, number][] {
  const s = new Set(settled);
  const out: [number, number][] = [];
  for (const u of settled) {
    for (const e of adj[u]) {
      if (s.has(e.to) && u < e.to) out.push([u, e.to]);
    }
  }
  return out;
}

// ---------- Online lazy visibility trace ----------

export function buildOnlineTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const { vertices, source, target } = buildVisibilityVertices(env);
  const n = vertices.length;
  const steps: Step[] = [];
  steps.push({
    phase: 'data',
    title: 'ایجاد داده‌ها: رأس‌های موانع و مبدأ/مقصد',
    operation: 'رأس‌های موانع و نقاط مبدأ/مقصد گردآوری شدند؛ هیچ یال دیدی پیش‌محاسبه نشده است.',
    changed: `${n} رأس ثبت شد؛ گراف اولیه بدون یال است.`,
    why: 'در محاسبهٔ آنلاین، یال‌های دید فقط هنگام گسترش رأس‌ها در زمان پرس‌وجو محاسبه می‌شوند تا از پیش‌پردازش گراف بزرگ جلوگیری شود.',
    details: [`رأس‌های موانع: ${vertices.filter((v) => v.role === 'obstacle').length}`, `مبدأ: رأس ${source} • مقصد: رأس ${target}`],
    metrics: { vertices: n },
    scene: { kind: 'visibility', vertices, visibleEdges: [], currentSource: null, currentCheck: null },
  });
  const t0 = now();
  const g = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const adj: SearchEdge[][] = vertices.map(() => []);
  const discovered = new Map<string, [number, number]>();
  const heap = new MinHeap();
  const h = (v: number) => dist(vertices[v], vertices[target]);
  g[source] = 0;
  heap.push({ node: source, key: h(source) });
  let checks = 0;
  let ops = 0;
  let reached = false;
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + h(u) + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    ops++;
    const newEdges: [number, number][] = [];
    let visHere = 0;
    let blockedHere = 0;
    // on-demand visibility from u to every vertex not yet settled (or all others)
    for (let v = 0; v < n; v++) {
      if (v === u) continue;
      const k = key(u, v);
      if (discovered.has(k)) continue;
      checks++;
      const vis = pointsVisible(vertices[u], vertices[v], env.obstacles);
      if (vis) {
        const w = dist(vertices[u], vertices[v]);
        discovered.set(k, [Math.min(u, v), Math.max(u, v)]);
        adj[u].push({ to: v, w });
        adj[v].push({ to: u, w });
        newEdges.push([Math.min(u, v), Math.max(u, v)]);
        visHere++;
        if (!settled[v]) {
          const nd = g[u] + w;
          if (nd + 1e-12 < g[v]) {
            g[v] = nd;
            prev[v] = u;
            heap.push({ node: v, key: nd + h(v) });
          }
        }
      } else blockedHere++;
      ops++;
    }
    if (u === target) {
      reached = true;
      steps.push({
        phase: 'search',
        title: `آنلاین: پردازش رأس مقصد ${u}`,
        operation: 'مقصد از صف خارج شد؛ کوتاه‌ترین مسیر در گراف دید تنبل قطعی است.',
        changed: `فاصلهٔ مقصد = ${fmt(g[u])}`,
        why: 'با کنسول‌شدن مقصد، جست‌وجوی آنلاین پایان می‌یابد.',
        details: [`رأس‌های گسترش‌یافته: ${settledOrder.length}`, `بررسی‌های دید انجام‌شده: ${checks}`],
        metrics: { distance: Number(g[u].toFixed(4)), checks },
        queueForward: queueToLines(heap, g),
        scene: {
          kind: 'visibility',
          vertices,
          visibleEdges: [...discovered.values()],
          newEdges,
          exploredEdges: exploredFromSettled(settledOrder, adj, []),
          settled: settledOrder.slice(),
          currentVertex: u,
          queue: queueToScene(heap, g),
          currentSource: u,
          currentCheck: null,
        },
      });
      break;
    }
    steps.push({
      phase: 'process',
      title: `آنلاین: گسترش رأس ${u} و محاسبهٔ دید در زمان اجرا`,
      operation: `دید رأس ${u} با رأس‌های بررسی‌نشده به‌صورت تنبل محاسبه شد؛ ${visHere} یال قابل مشاهده کشف و ${blockedHere} حالت نامرئی رد شد.`,
      changed: `${newEdges.length} یال جدید کشف شد؛ فاصله‌ها به‌روزرسانی شدند (بهترین تخمین f برای ${heap.size} رأس در صف).`,
      why: 'در روش آنلاین، گراف دید کامل از قبل ساخته نمی‌شود؛ فقط یال‌های رأس‌های گسترش‌یافته در زمان پرس‌وجو محاسبه می‌شوند.',
      details: [
        `فاصلهٔ قطعی g(${u}) = ${fmt(g[u])} • تخمین f = ${fmt(it.key)}`,
        `بررسی‌های دید از این رأس: ${checks} تجمعی`,
        `رأس‌های گسترش‌یافته: ${settledOrder.length} • صف: ${heap.size}`,
      ],
      metrics: { checks, newlyDiscovered: visHere, blocked: blockedHere, settled: settledOrder.length },
      queueForward: queueToLines(heap, g),
      settledForward: settledOrder.map((v) => `v${v}`),
      scene: {
        kind: 'visibility',
        vertices,
        visibleEdges: [...discovered.values()],
        newEdges,
        exploredEdges: exploredFromSettled(settledOrder, adj, []),
        settled: settledOrder.slice(),
        currentVertex: u,
        queue: queueToScene(heap, g),
        currentSource: u,
        currentCheck: null,
      },
    });
  }
  const t1 = now();
  const queryMs = t1 - t0;
  const pathIdx: number[] = [];
  if (isFinite(g[target])) {
    let cur = target;
    let guard = 0;
    while (cur !== -1 && guard < n + 3) {
      pathIdx.push(cur);
      if (cur === source) break;
      cur = prev[cur];
      guard++;
    }
    pathIdx.reverse();
  }
  const pathPoints = pathIdx.map((i) => ({ x: vertices[i].x, y: vertices[i].y }));
  const length = polylineLength(pathPoints);
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  const finalScene: Step['scene'] = {
    kind: 'visibility',
    vertices,
    visibleEdges: [...discovered.values()],
    exploredEdges: exploredFromSettled(settledOrder, adj, []),
    settled: settledOrder.slice(),
    currentVertex: null,
    queue: [],
    pathVertices: pathIdx,
    pathPoints,
    currentSource: null,
    currentCheck: null,
    paths: [{ points: pathPoints, style: 'optimal', width: 0.95 }],
  };
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر آنلاین',
    operation: 'بررسی برخورد مسیر با موانع و تطبیق طول.',
    changed: 'مسیر بررسی شد.',
    why: 'هر یال مسیر از آزمون دید زمان اجرا عبور کرده است.',
    details: [
      collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `طول مسیر: ${fmt(length)} • مسیر: ${pathIdx.join(' → ')}`,
    ],
    metrics: { collision: collides ? 1 : 0, pathLength: Number(length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : 100;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ محاسبهٔ آنلاین (گراف دید تنبل)',
    operation: 'طول مسیر، زمان پرس‌وجو و تعداد بررسی‌های دید محاسبه شد.',
    changed: 'مسیر نهایی ثبت شد.',
    why: 'این روش بدون پیش‌پردازش گراف دید کار می‌کند و فقط بخشی از یال‌ها را در زمان پرس‌وجو می‌سازد.',
    details: [
      `طول مسیر: ${fmt(length)}${optimalLength ? ` (${quality.toFixed(2)}٪ بهینه)` : ''}`,
      `بررسی‌های دید در زمان پرس‌وجو: ${checks} (در برابر ${(n * (n - 1)) / 2} جفت در گراف دید کامل)`,
      `یال‌های کشف‌شده: ${discovered.size} • زمان پرس‌وجو (JS): ${fmt(queryMs, 3)} ms`,
      `عملیات جست‌وجو: ${ops}`,
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : Number(length.toFixed(4)),
      qualityPct: optimalLength ? Number(quality.toFixed(2)) : 100,
      buildTimeMs: 0,
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: n,
      edges: discovered.size,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: checks,
      pathPoints: pathPoints.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت محاسبهٔ آنلاین',
    operation: 'بررسی هزینهٔ بررسی‌های دید در زمان پرس‌وجو.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'محاسبهٔ آنلاین برای محیط پویا مناسب است اما بدون پیش‌پردازش، هر پرس‌وجو باید دید لازم را خودش محاسبه کند.',
    details: [
      `در این نمونه ${checks} بررسی دید در زمان پرس‌وجو انجام شد.`,
      'این پیاده‌سازی «گراف دید تنبل» است (نسخهٔ آموزشی هم‌خانواده با ایدهٔ محاسبهٔ آنلاین)، نه بازنویسی دقیق روش Hechenberger و همکاران (۲۰۲۰).',
      'در مقاله، روش آنلاین به‌طور محسوس از Polyanya کندتر است؛ سرعت پرس‌وجوی آن برای محیط‌های بزرگ کافی نیست.',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند.',
    ],
    metrics: { pathLength: Number(length.toFixed(4)), queryTimeMs: Number(queryMs.toFixed(3)), visibilityChecks: checks, searchOps: ops },
    scene: finalScene,
  });
  return {
    methodId: 'online',
    title: 'محاسبهٔ آنلاین (گراف دید تنبل — نسخه آموزشی)',
    subtitle: 'بدون پیش‌پردازش گراف؛ محاسبهٔ دید فقط هنگام گسترش رأس‌ها در زمان پرس‌وجو',
    kind: 'previous',
    implementationNote:
      'این روش یک نسخهٔ آموزشی از ایدهٔ محاسبهٔ آنلاین است: جست‌وجوی A* با دید محاسبه‌شده به‌صورت تنبل. روش دقیق Hechenberger و همکاران (۲۰۲۰) پیاده‌سازی نشده است و این بخش صریحاً ساده‌شده است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : Number(length.toFixed(4)),
      qualityPct: optimalLength ? Number(quality.toFixed(2)) : 100,
      buildTimeMs: 0,
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: n,
      edges: discovered.size,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: checks,
      pathPoints: pathPoints.length,
    },
    limitations: [
      'بدون پیش‌پردازش، زمان پرس‌وجو شامل همهٔ بررسی‌های دید است و در محیط‌های بزرگ کند می‌شود.',
      'پیاده‌سازی حاضر نسخهٔ آموزشی گراف دید تنبل است، نه الگوریتم دقیق مقاله (Hechenberger et al., 2020).',
    ],
  };
}

// ---------- Continuous Dijkstra (educational grid wavefront) ----------

export function buildContinuousTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const stepSize = settings.cdGridStep;
  const nx = Math.floor(env.width / stepSize) + 1;
  const ny = Math.floor(env.height / stepSize) + 1;
  const nodes: { x: number; y: number; role: 'grid' | 's' | 't' }[] = [];
  const gridIndex: number[][] = Array.from({ length: ny }, () => new Array<number>(nx).fill(-1));
  let blockedNodes = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = { x: i * stepSize, y: j * stepSize };
      let inside = false;
      for (const o of env.obstacles) {
        if (pointInPolygonStrict(p, o.vertices)) {
          inside = true;
          break;
        }
      }
      if (inside) {
        blockedNodes++;
        continue;
      }
      const id = nodes.length;
      nodes.push({ x: p.x, y: p.y, role: 'grid' });
      gridIndex[j][i] = id;
    }
  }
  const sNode = nodes.length;
  nodes.push({ x: env.start.x, y: env.start.y, role: 's' });
  const tNode = nodes.length;
  nodes.push({ x: env.target.x, y: env.target.y, role: 't' });
  const n = nodes.length;
  const t0 = now();
  // adjacency: 8-neighbour grid + connections of s/t to nearby visible grid nodes
  const adj: SearchEdge[][] = nodes.map(() => []);
  const gridEdges: [number, number][] = [];
  const addEdge = (a: number, b: number) => {
    const pa = nodes[a];
    const pb = nodes[b];
    if (!pointsVisible(pa, pb, env.obstacles)) return;
    const w = dist(pa, pb);
    adj[a].push({ to: b, w });
    adj[b].push({ to: a, w });
    gridEdges.push(a < b ? [a, b] : [b, a]);
  };
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = gridIndex[j][i];
      if (a < 0) continue;
      for (const [di, dj] of dirs) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const b = gridIndex[jj][ii];
        if (b < 0) continue;
        if (a < b) addEdge(a, b);
      }
    }
  }
  // connect s and t to nearby grid nodes
  for (const special of [sNode, tNode]) {
    for (let v = 0; v < sNode; v++) {
      if (dist(nodes[special], nodes[v]) <= stepSize * 1.9) addEdge(special, v);
    }
  }
  addEdge(sNode, tNode);
  const graphMs = now() - t0;
  const steps: Step[] = [];
  const gridVertices: VGVertex[] = nodes.map((p) => ({ x: p.x, y: p.y, role: 'query' as const }));
  steps.push({
    phase: 'data',
    title: 'گسسته‌سازی فضای آزاد به شبکهٔ جبههٔ موج',
    operation: `صفحه به شبکه‌ای با گام ${stepSize} واحد گسسته شد؛ نقاط داخل موانع حذف شدند و مبدأ/مقصد به نزدیک‌ترین نقاط قابل مشاهده وصل شدند.`,
    changed: `${sNode} نقطهٔ آزاد شبکه (${blockedNodes} نقطه داخل مانع حذف شد) به‌همراه مبدأ و مقصد.`,
    why: 'برای شبیه‌سازی جبههٔ موج در فضای پیوسته، فضا را ریز گسسته می‌کنیم تا انتشار موج با هزینهٔ اقلیدسی تقریب زده شود.',
    details: [
      `ابعاد شبکه: ${nx} × ${ny} با گام ${stepSize}`,
      `نقاط شبکه: ${sNode} نقطهٔ آزاد • نقاط حذف‌شده داخل موانع: ${blockedNodes}`,
      `یال‌های شبکه (۸ همسایگی با وزن اقلیدسی): ${adj.reduce((s, l) => s + l.length, 0) / 2}`,
      'این روش یک تقریب آموزشی از ایدهٔ دایکسترای پیوسته است؛ الگوریتم دقیق Mitchell (۱۹۹۶) و Hershberger–Suri (۱۹۹۹) به‌دلیل پیچیدگی زیاد پیاده‌سازی نشده است.',
    ],
    metrics: { gridNodes: sNode, blockedNodes, gridStep: stepSize },
    scene: {
      kind: 'visibility',
      vertices: gridVertices,
      visibleEdges: [],
      currentSource: null,
      currentCheck: null,
    } as any,
  });
  steps.push({
    phase: 'process',
    title: 'پردازش داده‌ها: ساخت یال‌های شبکه و حذف یال‌های برخوردکننده با موانع',
    operation: 'برای هر نقطهٔ آزاد شبکه، همسایه‌های ۸گانه بررسی شد؛ یال فقط وقتی اضافه شد که پاره‌خط آن مانعی را قطع نکند. مبدأ و مقصد نیز به نقاط نزدیک قابل مشاهده وصل شدند.',
    changed: `${gridEdges.length} یال با وزن اقلیدسی ساخته شد (${blockedNodes} نقطهٔ داخل مانع و یال‌های برخوردکننده حذف شدند).`,
    why: 'جبههٔ موج فقط باید در فضای آزاد منتشر شود؛ پس یال‌های عبوری از داخل موانع حذف می‌شوند.',
    details: [
      `یال‌های شبکه: ${gridEdges.length}`,
      `درجهٔ میانگین: ${(gridEdges.length * 2 / Math.max(1, n)).toFixed(2)}`,
      `گام شبکه: ${stepSize} واحد`,
    ],
    metrics: { edges: gridEdges.length },
    scene: {
      kind: 'visibility',
      vertices: gridVertices,
      visibleEdges: gridEdges,
      currentSource: null,
      currentCheck: null,
    } as any,
  });
  // Dijkstra wavefront
  const tSearch0 = now();
  const g = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const heap = new MinHeap();
  g[sNode] = 0;
  heap.push({ node: sNode, key: 0 });
  let ops = 0;
  const waveSteps: { d: number; nodes: number[]; cumulative: number }[] = [];
  let currentWave: number[] = [];
  let waveDist = 0;
  let cumulative = 0;
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    ops++;
    if (currentWave.length > 0 && it.key - waveDist > stepSize * 1.6) {
      cumulative += currentWave.length;
      waveSteps.push({ d: waveDist, nodes: currentWave, cumulative });
      currentWave = [];
      waveDist = it.key;
    }
    if (currentWave.length === 0) waveDist = it.key;
    currentWave.push(u);
    if (u === tNode) {
      break;
    }
    for (const e of adj[u]) {
      ops++;
      const nd = g[u] + e.w;
      if (nd + 1e-12 < g[e.to]) {
        g[e.to] = nd;
        prev[e.to] = u;
        heap.push({ node: e.to, key: nd });
      }
    }
  }
  if (currentWave.length) {
    cumulative += currentWave.length;
    waveSteps.push({ d: waveDist, nodes: currentWave, cumulative });
  }
  const searchMs = now() - tSearch0;
  // group wave steps further? show each ring
  const seen = new Set<number>();
  for (let wi = 0; wi < waveSteps.length; wi++) {
    const w = waveSteps[wi];
    for (const v of w.nodes) seen.add(v);
    const current = w.nodes[0];
    steps.push({
      phase: 'search',
      title: `جبههٔ موج — گسترش تا فاصلهٔ ${fmt(w.d, 2)}`,
      operation: `نقاط شبکه با فاصلهٔ ${fmt(w.d, 2)} از مبدأ قطعی شدند و موج به همسایه‌های ۸گانه (با وزن اقلیدسی) گسترش یافت.`,
      changed: `${w.nodes.length} نقطهٔ شبکه در این لایه قطعی شد؛ مجموع نقاط قطعی: ${w.cumulative}.`,
      why: 'جبههٔ موج دایکسترای پیوسته از مبدأ به‌صورت دایره‌ای پیش می‌رود؛ در نسخهٔ گسسته، این پیشروی با دایکسترا روی نقاط شبکه تقریب زده می‌شود.',
      details: [
        `فاصلهٔ لایه: ${fmt(w.d, 2)} • نقاط این لایه: ${w.nodes.length}`,
        `مجموع نقاط قطعی: ${w.cumulative} از ${n}`,
        `عملیات تا این لحظه: ${ops}`,
      ],
      metrics: { wave: wi + 1, settled: w.cumulative, ops },
      scene: {
        kind: 'visibility',
        vertices: gridVertices,
        visibleEdges: [],
        points: [...seen].slice(-160).map((v, idx, arr) => ({
          x: nodes[v].x,
          y: nodes[v].y,
          style: idx >= arr.length - w.nodes.length ? ('current' as const) : ('visited' as const),
          r: 0.45,
        })),
        currentSource: null,
        currentCheck: null,
      } as any,
    });
    void current;
  }
  const pathIdx: number[] = [];
  if (isFinite(g[tNode])) {
    let cur = tNode;
    let guard = 0;
    while (cur !== -1 && guard < n + 3) {
      pathIdx.push(cur);
      if (cur === sNode) break;
      cur = prev[cur];
      guard++;
    }
    pathIdx.reverse();
  }
  const pathPoints = pathIdx.map((i) => ({ x: nodes[i].x, y: nodes[i].y }));
  const length = polylineLength(pathPoints);
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  const finalScene: Step['scene'] = {
    kind: 'visibility',
    vertices: gridVertices,
    visibleEdges: [],
    currentSource: null,
    currentCheck: null,
    points: pathIdx.slice(0, 80).map((v) => ({ x: nodes[v].x, y: nodes[v].y, style: 'path' as any, r: 0.4 })),
    paths: [{ points: pathPoints, style: 'network', width: 0.8 }],
  } as any;
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر جبههٔ موج',
    operation: 'بررسی برخورد مسیر شبکه با موانع.',
    changed: 'مسیر بررسی شد.',
    why: 'یال‌های شبکه فقط در صورت عدم برخورد با موانع ساخته شده‌اند.',
    details: [
      collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `طول مسیر شبکه: ${fmt(length)} • تعداد نقاط مسیر: ${pathIdx.length}`,
    ],
    metrics: { collision: collides ? 1 : 0, pathLength: Number(length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ دایکسترای پیوسته (تقریب شبکه‌ای)',
    operation: 'طول مسیر تقریبی، کیفیت و هزینهٔ محاسبه ثبت شد.',
    changed: 'مسیر تقریبی ثبت شد.',
    why: 'گسسته‌سازی جبههٔ موج مسیر را به نقاط شبکه مقید می‌کند و طول را کمی بیش از بهینه می‌کند؛ ریزتر شدن گام دقت را بالا می‌برد اما هزینه را افزایش می‌دهد.',
    details: [
      `طول مسیر: ${fmt(length)}${optimalLength ? ` • بهینه: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪` : ''}`,
      `نقاط شبکه: ${sNode} • گام شبکه: ${stepSize}`,
      `زمان ساخت شبکه (JS): ${fmt(graphMs, 2)} ms • زمان جست‌وجو: ${fmt(searchMs, 2)} ms`,
      `عملیات جست‌وجو: ${ops}`,
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number(graphMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(searchMs.toFixed(2)),
      vertices: sNode,
      edges: adj.reduce((s, l) => s + l.length, 0) / 2,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: 0,
      pathPoints: pathPoints.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت دایکسترای پیوسته (تقریب آموزشی)',
    operation: 'بررسی خطای گسسته‌سازی و رشد حافظه.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'دایکسترای پیوستهٔ دقیق الگوریتم‌های بسیار پیچیده‌ای دارد (O(n log n) در کار Hershberger–Suri) و پیاده‌سازی مستحکم شناخته‌شده‌ای ندارد؛ مقاله نیز به همین اشاره می‌کند.',
    details: [
      `خطای طول نسبت به بهینه در این نمونه: ${quality ? (quality - 100).toFixed(2) + '٪' : '—'} (وابسته به گام شبکه ${stepSize}).`,
      `با نصف شدن گام شبکه، تعداد نقاط و یال‌ها حدود ۴ برابر می‌شود (این نمونه: ${sNode} نقطه، ${adj.reduce((s, l) => s + l.length, 0) / 2} یال).`,
      'این پیاده‌سازی یک تقریب آموزشی با جبههٔ موج گسسته است و ادعای پیاده‌سازی دقیق الگوریتم‌های Mitchell یا Hershberger–Suri را ندارد.',
      'جهت‌های ۸گانهٔ شبکه باعث خطای جهت نیز می‌شوند (مسیر فقط با زاویه‌های مضرب ۴۵ درجه حرکت می‌کند).',
    ],
    metrics: { pathLength: Number(length.toFixed(4)), qualityPct: quality ? Number(quality.toFixed(2)) : undefined, vertices: sNode },
    scene: finalScene,
  });
  return {
    methodId: 'continuous',
    title: 'دایکسترای پیوسته (تقریب شبکه‌ای — آموزشی)',
    subtitle: 'پیشروی جبههٔ موج از مبدأ با گسسته‌سازی فضای آزاد؛ تقریب آموزشی، نه الگوریتم دقیق مقاله',
    kind: 'previous',
    implementationNote:
      'پیاده‌سازی دقیق دایکسترای پیوسته (Mitchell 1996؛ Hershberger–Suri 1999) بسیار پیچیده است و در این شبیه‌ساز انجام نشده است. به‌جای آن یک جبههٔ موج گسسته روی شبکهٔ ۸همسایگی با وزن اقلیدسی اجرا می‌شود. این روش تقریبی است و برای نمایش ایده و محدودیت دقت/حافظه برچسب‌گذاری شده است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number(graphMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(searchMs.toFixed(2)),
      vertices: sNode,
      edges: adj.reduce((s, l) => s + l.length, 0) / 2,
      searchOps: ops,
      pathPoints: pathPoints.length,
    },
    limitations: [
      'تقریب شبکه‌ای است و مسیر دقیق اقلیدسی را تولید نمی‌کند؛ خطا به گام شبکه و جهت‌های ۸گانه وابسته است.',
      'الگوریتم‌های دقیق Mitchell و Hershberger–Suri پیاده‌سازی نشده‌اند (مقاله نیز به پیچیدگی زیاد آن‌ها اشاره می‌کند).',
      'با ریزتر شدن گام، حافظه و زمان به‌سرعت رشد می‌کنند.',
    ],
  };
}

// ---------- FPTAS educational discretization ----------

function sampleBoundaryPoints(env: Environment, spacing: number): { vertices: VGVertex[]; source: number; target: number; perObstacle: number[] } {
  const vertices: VGVertex[] = [];
  const perObstacle: number[] = [];
  const add = (p: Point, role: 'obstacle' | 'query') => {
    for (const v of vertices) {
      if (Math.abs(v.x - p.x) < 1e-6 && Math.abs(v.y - p.y) < 1e-6) return;
    }
    vertices.push({ x: p.x, y: p.y, role });
  };
  env.obstacles.forEach((o) => {
    let count = 0;
    const n = o.vertices.length;
    for (let i = 0; i < n; i++) {
      const a = o.vertices[i];
      const b = o.vertices[(i + 1) % n];
      const before = vertices.length;
      add(a, 'obstacle');
      const len = dist(a, b);
      const pieces = Math.max(1, Math.round(len / spacing));
      for (let k = 1; k < pieces; k++) {
        const t = k / pieces;
        add({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, 'obstacle');
      }
      count += vertices.length - before;
    }
    perObstacle.push(count);
  });
  let source = -1;
  let target = -1;
  for (let i = 0; i < vertices.length; i++) {
    if (Math.abs(vertices[i].x - env.start.x) < 1e-6 && Math.abs(vertices[i].y - env.start.y) < 1e-6) source = i;
    if (Math.abs(vertices[i].x - env.target.x) < 1e-6 && Math.abs(vertices[i].y - env.target.y) < 1e-6) target = i;
  }
  if (source < 0) {
    vertices.push({ x: env.start.x, y: env.start.y, role: 'query' });
    source = vertices.length - 1;
  }
  if (target < 0) {
    vertices.push({ x: env.target.x, y: env.target.y, role: 'query' });
    target = vertices.length - 1;
  }
  return { vertices, source, target, perObstacle };
}

export function buildFptasTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const eps = settings.fptasEps;
  const spacing = Math.max(0.8, eps * 6.0);
  const { vertices, source, target, perObstacle } = sampleBoundaryPoints(env, spacing);
  const n = vertices.length;
  const steps: Step[] = [];
  steps.push({
    phase: 'data',
    title: 'گسسته‌سازی مرزها با پارامتر ε (نسخهٔ آموزشی FPTAS)',
    operation: `نقاط نمونه روی یال‌های موانع با فاصلهٔ تقریبی ${fmt(spacing, 2)} واحد (متناسب با ε=${eps}) ساخته شدند؛ رأس‌های اصلی موانع نیز حفظ شدند.`,
    changed: `${n} نقطه (${n - 2} نقطه روی موانع) برای گراف گسسته‌سازی ساخته شد.`,
    why: 'طرح‌های تقریب FPTAS فضای آزاد را با درج نقاط و دروازه‌ها گسسته می‌کنند و سپس دایکسترا را روی گراف حاصل اجرا می‌کنند؛ ریزتر شدن گسسته‌سازی دقت را بالا و اندازهٔ گراف را بزرگ‌تر می‌کند.',
    details: [
      `ε انتخاب‌شده: ${eps} (مقاله ε=0.5 را آزمایش کرده است)`,
      `فاصلهٔ نمونه‌برداری: ${fmt(spacing, 2)} = max(0.8, 6ε)`,
      `نقاط هر مانع: ${perObstacle.join('، ')}`,
      'این پیاده‌سازی، گسسته‌سازی مرزی ساده‌شده است و گراف «حفظ‌کنندهٔ مسیر» دقیق Aleksandrov و همکاران (۲۰۰۰) نیست.',
    ],
    metrics: { vertices: n, epsilon: eps, spacing: Number(spacing.toFixed(2)) },
    scene: {
      kind: 'visibility',
      vertices,
      visibleEdges: [],
      currentSource: null,
      currentCheck: null,
    } as any,
  });
  const t0 = now();
  const adj: SearchEdge[][] = vertices.map(() => []);
  const visibleEdges: [number, number][] = [];
  let checks = 0;
  const groupSize = 10;
  for (let g0 = 0; g0 < n; g0 += groupSize) {
    const g1 = Math.min(n, g0 + groupSize);
    const newEdges: [number, number][] = [];
    for (let i = g0; i < g1; i++) {
      for (let j = i + 1; j < n; j++) {
        checks++;
        if (pointsVisible(vertices[i], vertices[j], env.obstacles)) {
          const w = dist(vertices[i], vertices[j]);
          const id = visibleEdges.length;
          visibleEdges.push([i, j]);
          newEdges.push([i, j]);
          adj[i].push({ to: j, w, edgeId: id });
          adj[j].push({ to: i, w, edgeId: id });
        }
      }
    }
    steps.push({
      phase: 'process',
      title: `ساخت یال‌های گراف گسسته‌سازی — نقاط ${g0} تا ${g1 - 1}`,
      operation: 'برای هر نقطه، دید متقابل با نقاط بعدی بررسی و یال‌های قابل مشاهده با وزن اقلیدسی اضافه شدند.',
      changed: `${newEdges.length} یال جدید؛ مجموع یال‌ها ${visibleEdges.length}.`,
      why: 'گراف گسسته‌سازی به یال‌های دید با وزن اقلیدسی نیاز دارد تا دایکسترا روی آن مسیر تقریبی را پیدا کند.',
      details: [
        `بررسی‌های دید تجمعی: ${checks}`,
        `یال‌های دید تجمعی: ${visibleEdges.length}`,
        `نقاط پردازش‌شده: ${g1} از ${n}`,
      ],
      metrics: { edges: visibleEdges.length, checks },
      scene: {
        kind: 'visibility',
        vertices,
        visibleEdges: visibleEdges.slice(),
        newEdges,
        currentSource: g0,
        currentCheck: null,
      },
    });
  }
  const t1 = now();
  const buildMs = t1 - t0;
  const d = dijkstra(adj, source, target);
  const t2 = now();
  const queryMs = t2 - t1;
  // search steps: take settled order and emit grouped steps
  const settled = d.settledOrder;
  const evalDist = (v: number) => d.dist[v];
  const makeSearchSteps = () => {
    // Re-run a light Dijkstra to capture queue at each settle? For concise trace, show settle groups using final distances.
    const group = 6;
    for (let s0 = 0; s0 < settled.length; s0 += group) {
      const chunk = settled.slice(s0, s0 + group);
      const lastD = evalDist(chunk[chunk.length - 1]);
      steps.push({
        phase: 'search',
        title: `دایکسترا روی گراف گسسته‌سازی — پردازش ${chunk.length} رأس (تا رأس ${chunk[chunk.length - 1]})`,
        operation: 'رأس‌های با کمترین فاصلهٔ موقت از صف خارج و یال‌های خروجی شل شدند.',
        changed: `مجموع رأس‌های قطعی‌شده: ${Math.min(settled.length, s0 + group)}.`,
        why: 'دایکسترا کوتاه‌ترین مسیر را در گراف گسسته‌سازی پیدا می‌کند؛ این خروجی تقریبی از مسیر اصلی است.',
        details: [
          `رأس‌های این گام: ${chunk.map((v) => v).join('، ')}`,
          `فاصلهٔ آخرین رأس قطعی: ${fmt(lastD)}`,
          `مجموع رأس‌های قطعی‌شده: ${Math.min(settled.length, s0 + group)} از ${n}`,
        ],
        metrics: { settled: Math.min(settled.length, s0 + group), ops: d.operations },
        scene: {
          kind: 'visibility',
          vertices,
          visibleEdges: visibleEdges.slice(),
          exploredEdges: [],
          settled: settled.slice(0, s0 + group),
          currentVertex: chunk[chunk.length - 1],
          queue: [],
          currentSource: null,
          currentCheck: null,
        },
      });
    }
  };
  makeSearchSteps();
  const pathIdx = d.path;
  const pathPoints = pathIdx.map((i) => ({ x: vertices[i].x, y: vertices[i].y }));
  const length = polylineLength(pathPoints);
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  const finalScene: Step['scene'] = {
    kind: 'visibility',
    vertices,
    visibleEdges: visibleEdges.slice(),
    exploredEdges: [],
    settled: settled.slice(),
    currentVertex: null,
    queue: [],
    pathVertices: pathIdx,
    pathPoints,
    currentSource: null,
    currentCheck: null,
    paths: [{ points: pathPoints, style: 'final', width: 0.9 }],
  };
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر FPTAS',
    operation: 'بررسی برخورد مسیر با موانع.',
    changed: 'مسیر بررسی شد.',
    why: 'مسیر باید بدون برخورد با موانع باشد.',
    details: [
      collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `طول مسیر: ${fmt(length)} • طول دایکسترا: ${fmt(d.dist[target])}`,
    ],
    metrics: { collision: collides ? 1 : 0, pathLength: Number(length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ FPTAS (نسخهٔ آموزشی)',
    operation: 'طول مسیر، کیفیت و اندازهٔ گراف گسسته‌سازی محاسبه شد.',
    changed: 'مسیر تقریبی ثبت شد.',
    why: 'FPTAS با گسسته‌سازی ریزتر کیفیت را تضمین می‌کند اما اندازهٔ گراف به‌شدت رشد می‌کند؛ مقاله با ε=0.5 گراف‌هایی با ۱۰^۱۲ تا ۱۰^۱۵ یال گزارش می‌کند.',
    details: [
      `ε = ${eps} • فاصلهٔ نمونه‌برداری = ${fmt(spacing, 2)}`,
      `طول مسیر: ${fmt(length)}${optimalLength ? ` • بهینه: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪` : ''}`,
      `نقاط گسسته‌سازی: ${n} • یال‌های دید ساخته‌شده: ${visibleEdges.length} (${checks} بررسی دید)`,
      `زمان ساخت گراف (JS): ${fmt(buildMs, 2)} ms • زمان دایکسترا: ${fmt(queryMs, 2)} ms`,
      'نکته: چون رأس‌های اصلی موانع در نمونه‌ها حفظ شده‌اند، این گراف می‌تواند مسیر بهینه را نیز در بر بگیرد؛ محدودیت اصلی، انفجار اندازهٔ گراف با ریزتر شدن گسسته‌سازی است.',
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number(buildMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(2)),
      vertices: n,
      edges: visibleEdges.length,
      shortcuts: 0,
      searchOps: d.operations,
      visibilityChecks: checks,
      pathPoints: pathPoints.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت FPTAS',
    operation: 'بررسی رشد انفجاری اندازهٔ گراف و وابستگی به زاویه‌های کوچک.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'گراف دقیق FPTAS (Aleksandrov et al., 2000) به زاویه‌های کوچک شبکه وابستگی شدید دارد و روی داده‌های بزرگ حتی با ε=0.5 ساختنی نیست.',
    details: [
      `در این نمونهٔ کوچک: ${n} نقطه و ${visibleEdges.length} یال؛ در مقاله: Aegaeis با ε=0.5 حدود ۱٫۳×۱۰^۱۲ یال (۵۶٫۳ ثانیه) و Medi حدود ۱٫۲×۱۰^۱۵ یال (۶۹٫۵ ثانیه).`,
      'در مقاله FPTAS روی Pata و Planet اجرا نشد (گراف بسیار بزرگ).',
      'پیاده‌سازی حاضر گسسته‌سازی مرزی ساده‌شده است؛ گراف دقیق حفظ‌کنندهٔ مسیر Aleksandrov با درخت‌های بازه‌ای و دروازه‌ها پیاده‌سازی نشده است.',
      'کیفیت این نسخهٔ آموزشی روی نمونهٔ کوچک بالا است اما هزینهٔ گراف با کاهش ε به‌صورت درجهٔ دوم رشد می‌کند.',
    ],
    metrics: { pathLength: Number(length.toFixed(4)), qualityPct: quality ? Number(quality.toFixed(2)) : undefined, vertices: n, edges: visibleEdges.length },
    scene: finalScene,
  });
  return {
    methodId: 'fptas',
    title: 'FPTAS (گسسته‌سازی مرزی با ε — نسخه آموزشی)',
    subtitle: 'گراف گسسته‌سازی وابسته به ε و دایکسترا؛ نمایش واقعی رشد اندازهٔ گراف',
    kind: 'previous',
    implementationNote:
      'این بخش گسسته‌سازی مرزی ساده‌شده‌ای با فاصلهٔ متناسب با ε است و پیاده‌سازی دقیق گراف حفظ‌کنندهٔ مسیر Aleksandrov و همکاران (۲۰۰۰) نیست. رأس‌های اصلی موانع حفظ می‌شوند؛ محدودیت اصلی، انفجار تعداد نقاط/یال‌ها با کوچک شدن ε است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number(buildMs.toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(2)),
      vertices: n,
      edges: visibleEdges.length,
      searchOps: d.operations,
      visibilityChecks: checks,
      pathPoints: pathPoints.length,
    },
    limitations: [
      'گراف گسسته‌سازی با ریزتر شدن ε به‌سرعت بزرگ می‌شود؛ روی داده‌های مقاله (Aegaeis/Medi) گراف ۱۰^۱۲ تا ۱۰^۱۵ یالی دارد و روی Pata/Planet اجرا نشد.',
      'پیاده‌سازی حاضر نسخهٔ آموزشی ساده‌شده است و تضمین کیفیت (1+O(ε)) الگوریتم اصلی را اثبات نمی‌کند.',
    ],
  };
}

// ---------- Mesh A* (Polyanya-style simplified) ----------

export function buildMeshAstarTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const base = buildPipelineBase(env, settings);
  const { tri, graph } = base;
  const steps: Step[] = [{ ...base.meshStep, phase: 'data' }, { ...base.graphStep, phase: 'process' }];
  const verts = graph.vertices;
  const n = verts.length;
  const baseEdges: SceneEdge[] = graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'faded' as EdgeStyle, width: 0.1 }));
  const h = (v: number) => dist(verts[v], verts[graph.target]);
  const t0 = now();
  const g = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const heap = new MinHeap();
  g[graph.source] = 0;
  heap.push({ node: graph.source, key: h(graph.source) });
  let ops = 0;
  let reached = false;
  const pathScene = (highlightEdges: SceneEdge[], pts: ScenePoint[], paths?: any[]): Step['scene'] => ({
    kind: 'meshGraph',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    showMesh: true,
    showGraph: true,
    vertices: verts,
    edges: highlightEdges,
    points: pts,
    paths,
  });
  steps.push({
    phase: 'search',
    title: 'آغاز A* روی مش ناوبری',
    operation: 'صف کمینه با مبدأ و مقدار f = g + h (h = فاصلهٔ اقلیدسی تا مقصد) مقداردهی شد.',
    changed: 'فاصلهٔ مبدأ صفر شد.',
    why: 'A* با برآورد اقلیدسی، جست‌وجو را به‌سمت مقصد هدایت می‌کند؛ روی گراف مش این جست‌وجو مسیر بهینهٔ مش را می‌دهد.',
    details: [`رأس‌های فعال: ${activeVertexCount(graph)} • یال‌های گراف: ${graph.edges.length}`, 'مبدأ = رأس ' + graph.source + ' • مقصد = رأس ' + graph.target],
    queueForward: queueToLines(heap, g),
    scene: pathScene(baseEdges, [
      { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
      { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
    ]),
  });
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + h(u) + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    ops++;
    const newEdges: SceneEdge[] = [];
    const checked: SceneEdge[] = [];
    if (u === graph.target) {
      reached = true;
    }
    if (!reached) {
      for (const e of graph.adj[u]) {
        const edge = graph.edges[e.edge];
        checked.push({ u: edge.u, v: edge.v, style: 'current', width: 0.55 });
        ops++;
        if (settled[e.to]) continue;
        const nd = g[u] + edge.w;
        if (nd + 1e-12 < g[e.to]) {
          g[e.to] = nd;
          prev[e.to] = u;
          heap.push({ node: e.to, key: nd + h(e.to) });
          newEdges.push({ u: edge.u, v: edge.v, style: 'forward', width: 0.7 });
        }
      }
    }
    const pts: ScenePoint[] = [
      ...settledOrder.map((v) => ({ x: verts[v].x, y: verts[v].y, style: 'settledF' as const, r: 0.65 })),
      { x: verts[u].x, y: verts[u].y, style: 'current' as const, label: `v${u}`, r: 0.9 },
      { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start' as const, label: 's' },
      { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target' as const, label: 't' },
    ];
    steps.push({
      phase: 'search',
      title: `A* روی مش: گسترش رأس ${u}${u === graph.target ? ' (مقصد)' : ''}`,
      operation: `رأس ${u} با g=${fmt(g[u])} و f=${fmt(g[u] + h(u))} از صف خارج شد؛ ${checked.length} یال همسایه بررسی شد.`,
      changed: `مجموع رأس‌های گسترش‌یافته: ${settledOrder.length} • ${newEdges.length} بهبود فاصله.`,
      why: u === graph.target
        ? 'رأس مقصد گسترش یافت؛ مسیر بهینهٔ گراف مش قطعی است.'
        : 'A* رأس با کمترین f = g + h را گسترش می‌دهد تا مسیر بهینهٔ گراف مش را بیابد.',
      details: [
        `g = ${fmt(g[u])} • h = ${fmt(h(u))} • f = ${fmt(g[u] + h(u))}`,
        `اندازهٔ صف: ${heap.size} • رأس‌های گسترش‌یافته: ${settledOrder.length}`,
        `عملیات تجمعی: ${ops}`,
      ],
      metrics: { settled: settledOrder.length, g: Number(g[u].toFixed(3)), f: Number((g[u] + h(u)).toFixed(3)) },
      queueForward: queueToLines(heap, g),
      settledForward: settledOrder.map((v) => `v${v}`),
      scene: pathScene([...baseEdges, ...checked, ...newEdges], pts),
    });
    if (u === graph.target) break;
  }
  const t1 = now();
  const queryMs = t1 - t0;
  const pathIdx: number[] = [];
  if (isFinite(g[graph.target])) {
    let cur = graph.target;
    let guard = 0;
    while (cur !== -1 && guard < n + 3) {
      pathIdx.push(cur);
      if (cur === graph.source) break;
      cur = prev[cur];
      guard++;
    }
    pathIdx.reverse();
  }
  const pathPoints = pathIdx.map((v) => ({ x: verts[v].x, y: verts[v].y }));
  const length = polylineLength(pathPoints);
  const pathEdgeSet = new Set<string>();
  for (let i = 0; i + 1 < pathIdx.length; i++) {
    const a = pathIdx[i];
    const b = pathIdx[i + 1];
    pathEdgeSet.add(a < b ? `${a}-${b}` : `${b}-${a}`);
  }
  const edgesFinal: SceneEdge[] = graph.edges.map((e) => {
    const k = e.u < e.v ? `${e.u}-${e.v}` : `${e.v}-${e.u}`;
    return pathEdgeSet.has(k)
      ? { u: e.u, v: e.v, style: 'path' as EdgeStyle, width: 0.85 }
      : { u: e.u, v: e.v, style: 'faded' as EdgeStyle, width: 0.09 };
  });
  const finalScene: Step['scene'] = {
    kind: 'meshGraph',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    showMesh: true,
    showGraph: true,
    highlightTris: undefined,
    vertices: verts,
    edges: edgesFinal,
    points: [
      { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
      { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
    ],
    paths: [{ points: pathPoints, style: 'network', width: 0.85 }],
  };
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر A* مش',
    operation: 'بررسی برخورد مسیر مش با موانع و اتصال مبدأ به مقصد.',
    changed: 'مسیر بررسی شد.',
    why: 'یال‌های گراف مش فقط در فضای آزاد هستند؛ مسیر باید کاملاً بدون برخورد باشد.',
    details: [
      collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `طول مسیر مش: ${fmt(length)} • تعداد رأس‌های مسیر: ${pathPoints.length}`,
      `مسیر: ${pathIdx.join(' → ')}`,
    ],
    metrics: { collision: collides ? 1 : 0, pathLength: Number(length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ A* روی مش ناوبری',
    operation: 'طول مسیر، کیفیت و هزینهٔ جست‌وجو محاسبه شد.',
    changed: 'مسیر مش ثبت شد.',
    why: 'A* روی گراف مش، کوتاه‌ترین مسیر مش را می‌دهد؛ اما مسیر مش همچنان از مسیر اقلیدسی بهینه بلندتر است.',
    details: [
      `طول مسیر: ${fmt(length)}${optimalLength ? ` • بهینه: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪` : ''}`,
      `رأس‌های گسترش‌یافته: ${settledOrder.length} • عملیات: ${ops}`,
      `زمان جست‌وجو (JS): ${fmt(queryMs, 3)} ms • زمان ساخت مش/گراف: ${fmt(base.cdtMs + base.graphBuildMs, 2)} ms`,
      'این روش A* روی گراف مش است (چارچوب Polyanya به‌صورت ساده‌شده)؛ حالت‌های بازه‌ای any-angle الگوریتم Polyanya پیاده‌سازی نشده‌اند.',
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: activeVertexCount(graph),
      edges: graph.edges.length,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: 0,
      pathPoints: pathPoints.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت A* روی مش (چارچوب Polyanya)',
    operation: 'بررسی تفاوت با Polyanya اصلی و هزینهٔ جست‌وجو بدون پیش‌پردازش.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'Polyanya اصلی با حالت‌های بازه‌ای any-angle جست‌وجو می‌کند و پاسخ دقیق اقلیدسی می‌دهد؛ نسخهٔ حاضر A* روی گراف مش است و بنابراین به رأس‌های مش محدود است.',
    details: [
      `این پیاده‌سازی: A* روی گراف مش با هیوریستیک اقلیدسی؛ ${settledOrder.length} رأس گسترش‌یافته و ${ops} عملیات.`,
      'Polyanya اصلی (Cui et al., 2017) روی جبهه‌های بازه‌ای مش جست‌وجو می‌کند و بدون پیش‌پردازش پاسخ بهینهٔ دقیق می‌دهد؛ آن الگوریتم و ترکیب Polyanya+CPD در این شبیه‌ساز بازنویسی نشده‌اند.',
      'در مقاله: Polyanya روی Aegaeis میانگین ۲۰٫۵ ms، Medi ۷۰٫۳ ms، Pata ۱٫۱ ثانیه و Planet ۵۶٫۶ ثانیه (فقط ۱۰۰ پرس‌وجوی تکمیل‌شده).',
      'بدون پیش‌پردازش، جست‌وجو در مقایسه با CH کندتر است و کیفیت مسیر مش از بهینه کمتر است.',
    ],
    metrics: { pathLength: Number(length.toFixed(4)), qualityPct: quality ? Number(quality.toFixed(2)) : undefined, searchOps: ops, queryTimeMs: Number(queryMs.toFixed(3)) },
    scene: finalScene,
  });
  return {
    methodId: 'meshastar',
    title: 'مش ناوبری + A* (چارچوب Polyanya — ساده‌شده)',
    subtitle: 'جست‌وجوی A* با هیوریستیک اقلیدسی روی گراف مش؛ پاسخ بهینهٔ مش بدون پیش‌پردازش',
    kind: 'previous',
    implementationNote:
      'این روش A* روی گراف مش ناوبری است. الگوریتم اصلی Polyanya (جست‌وجوی بازه‌ای any-angle) پیاده‌سازی نشده و این بخش صریحاً نسخهٔ ساده‌شده است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: 0,
      queryTimeMs: Number(queryMs.toFixed(3)),
      vertices: activeVertexCount(graph),
      edges: graph.edges.length,
      shortcuts: 0,
      searchOps: ops,
      visibilityChecks: 0,
      pathPoints: pathPoints.length,
    },
    limitations: [
      'A* روی گراف مش فقط مسیر مش را می‌دهد و مسیر آن از بهینهٔ اقلیدسی بلندتر است.',
      'پیاده‌سازی کامل و دقیق Polyanya (حالت‌های بازه‌ای any-angle) و Polyanya+CPD انجام نشده است؛ این نسخه ساده‌شده است.',
      'بدون پیش‌پردازش، پرس‌وجو در نمونه‌های بزرگ کندتر از CH/SO-CH است.',
    ],
  };
}

// ---------- Polyanya + CPD (educational all-pairs table) ----------

export function buildCpdTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const base = buildPipelineBase(env, settings);
  const { tri, graph } = base;
  const steps: Step[] = [{ ...base.meshStep, phase: 'data' }, { ...base.graphStep, phase: 'process' }];
  const verts = graph.vertices;
  const n = verts.length;
  const activeVerts = graph.vertices.filter((v) => v.active).map((v) => v.id);
  const m = activeVerts.length;

  // All-pairs Dijkstra from every active vertex (educational all-pairs table).
  const allDist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(Infinity));
  const allNext: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  const baseEdges: SceneEdge[] = graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'faded' as EdgeStyle, width: 0.09 }));
  const t0 = now();
  const cpdStepsStart = steps.length;
  void cpdStepsStart;
  let totalOps = 0;
  activeVerts.forEach((src, si) => {
    const dist = new Array<number>(n).fill(Infinity);
    const prev = new Array<number>(n).fill(-1);
    const settled = new Array<boolean>(n).fill(false);
    const heap = new MinHeap();
    dist[src] = 0;
    heap.push({ node: src, key: 0 });
    const settledOrder: number[] = [];
    while (heap.size) {
      const it = heap.pop()!;
      const u = it.node;
      if (settled[u]) continue;
      if (it.key > dist[u] + 1e-9) continue;
      settled[u] = true;
      settledOrder.push(u);
      totalOps++;
      for (const e of graph.adj[u]) {
        const edge = graph.edges[e.edge];
        totalOps++;
        const nd = dist[u] + edge.w;
        if (nd + 1e-12 < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
          heap.push({ node: e.to, key: nd });
        }
      }
    }
    // store row and first-hop/next matrix: next[u][v] = next vertex after u on shortest path to v
    for (let v = 0; v < n; v++) {
      allDist[src][v] = dist[v];
      if (isFinite(dist[v]) && v !== src) {
        // find first step from src toward v using prev chain (walk back)
        let cur = v;
        let guard = 0;
        while (prev[cur] !== -1 && prev[cur] !== src && guard < n + 2) {
          cur = prev[cur];
          guard++;
        }
        allNext[src][v] = cur;
      }
    }
    // step for this source (every source creates a real Dijkstra and fills one row)
    const treeEdges: SceneEdge[] = graph.edges
      .filter((e) => prev[e.u] === e.v || prev[e.v] === e.u)
      .map((e) => ({ u: e.u, v: e.v, style: 'current' as EdgeStyle, width: 0.45 }));
    steps.push({
      phase: 'process',
      title: `پیش‌محاسبهٔ همه‌جفت (CPD-style) — منبع ${si + 1} از ${m}: رأس ${src}`,
      operation: `دایکسترا از رأس ${src} اجرا و سطر ${src} جدول همه‌جفت پر شد (فاصله و گام بعدی تا هر رأس).`,
      changed: `جدول تا ${si + 1} سطر از ${m} کامل شد؛ ${settledOrder.length} رأس پیمایش شد.`,
      why: 'در ایدهٔ CPD، پرس‌وجو با جست‌وجوی O(1) در جدول پیش‌محاسبه‌شده پاسخ داده می‌شود؛ ما این جدول را به‌صورت آموزشی روی همهٔ رأس‌های مش می‌سازیم.',
      details: [
        `فاصلهٔ بیشترین رأس قابل دسترس از این منبع: ${fmt(Math.max(...dist.filter((d) => isFinite(d))))}`,
        `درخت کوتاه‌ترین مسیر این منبع با ${treeEdges.length} یال نمایش داده شد.`,
        `اندازهٔ جدول تا این لحظه: ${(si + 1) * n} درایه`,
      ],
      metrics: { sourcesDone: si + 1, tableSize: (si + 1) * n, settled: settledOrder.length },
      scene: {
        kind: 'meshGraph',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        showMesh: true,
        showGraph: true,
        vertices: verts,
        edges: [...baseEdges, ...treeEdges],
        points: [
          { x: verts[src].x, y: verts[src].y, style: 'current', label: `src v${src}`, r: 0.9 },
          ...settledOrder.slice(0, 60).map((v) => ({ x: verts[v].x, y: verts[v].y, style: 'settledF' as const, r: 0.5 })),
        ],
      },
    });
  });
  const t1 = now();
  const prepMs = t1 - t0;
  const tableSize = m * n;
  steps.push({
    phase: 'process',
    title: 'جدول همه‌جفت آماده شد',
    operation: 'برای همهٔ رأس‌های فعال، فاصله و گام بعدی تا همهٔ رأس‌ها در جدول ذخیره شد.',
    changed: `${tableSize} درایه (${m} منبع × ${n} مقصد) در حافظه ذخیره شد.`,
    why: 'با این جدول، پرس‌وجو می‌تواند بدون هیچ جست‌وجویی مسیر را از روی گام‌های بعدی بازسازی کند.',
    details: [
      `تعداد منابع: ${m} • تعداد مقاصد: ${n} • درایه‌های جدول فاصله: ${tableSize} • درایه‌های گام بعدی: ${tableSize}`,
      `زمان پیش‌محاسبه (JS): ${fmt(prepMs, 2)} ms • عملیات کل: ${totalOps}`,
      'در CPD اصلی (Strasser و همکاران ۲۰۱۴؛ Shen و همکاران ۲۰۲۲) جدول فقط برای رئوس محدب/جالب ذخیره می‌شود؛ نسخهٔ حاضر آموزشی است و کل رأس‌های مش را ذخیره می‌کند.',
    ],
    metrics: { tableSize, prepTimeMs: Number(prepMs.toFixed(2)), totalOps },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: verts,
      edges: baseEdges,
      points: [
        { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
        { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
      ],
    },
  });
  // O(1) query
  const tq0 = now();
  const pathIdx: number[] = [];
  if (graph.source === graph.target) pathIdx.push(graph.source);
  else {
    let cur = graph.source;
    pathIdx.push(cur);
    let guard = 0;
    while (cur !== graph.target && guard < n + 2) {
      const nx = allNext[cur][graph.target];
      if (nx < 0 || nx === cur) break;
      pathIdx.push(nx);
      cur = nx;
      guard++;
    }
  }
  const length = allDist[graph.source][graph.target];
  const queryMs = now() - tq0;
  const pathPoints = pathIdx.map((v) => ({ x: verts[v].x, y: verts[v].y }));
  const finalScene: Step['scene'] = {
    kind: 'meshGraph',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    showMesh: true,
    showGraph: true,
    vertices: verts,
    edges: graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'faded' as EdgeStyle, width: 0.08 })),
    points: [
      { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
      { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
    ],
    paths: [{ points: pathPoints, style: 'network', width: 0.9 }],
  };
  const collides = pathCollidesWithObstacles(pathPoints, env.obstacles);
  steps.push({
    phase: 'search',
    title: 'پرس‌وجوی O(1) با جدول همه‌جفت',
    operation: 'فاصلهٔ مبدأ–مقصد مستقیماً از جدول خوانده و مسیر با دنبال‌کردن «گام بعدی» بازسازی شد؛ هیچ جست‌وجویی اجرا نشد.',
    changed: `مسیر با ${pathIdx.length} رأس و طول ${fmt(length)} در زمان ${fmt(queryMs, 4)} ms بازسازی شد.`,
    why: 'ایدهٔ CPD این است که پاسخ پرس‌وجو از پیش‌محاسبه‌شده در دسترس باشد؛ هزینه به مرحلهٔ پیش‌پردازش و حافظه منتقل می‌شود.',
    details: [
      `طول مسیر: ${fmt(length)} • مسیر: ${pathIdx.join(' → ')}`,
      `زمان پرس‌وجو (JS): ${fmt(queryMs, 4)} ms • عملیات جست‌وجو: ۰ (فقط خواندن جدول)`,
      `ردیابی مسیر: ${pathIdx.length - 1} گام «بعدی»`,
    ],
    metrics: { pathLength: Number(length.toFixed(4)), queryTimeMs: Number(queryMs.toFixed(4)), pathPoints: pathIdx.length },
    scene: finalScene,
  });
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر CPD-style',
    operation: 'بررسی برخورد مسیر با موانع.',
    changed: 'مسیر بررسی شد.',
    why: 'مسیر بازسازی‌شده از جدول باید معتبر و بدون برخورد باشد.',
    details: [collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر', `طول هندسی: ${fmt(polylineLength(pathPoints))} • طول جدول: ${fmt(length)}`],
    metrics: { collision: collides ? 1 : 0 },
    scene: finalScene,
  });
  const quality = optimalLength ? (length / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ Polyanya + CPD (جدول همه‌جفت — آموزشی)',
    operation: 'پیش‌پردازش، حافظه و زمان پرس‌وجو اندازه‌گیری شد.',
    changed: 'نتیجه ثبت شد.',
    why: 'ثبت جدول همه‌جفت پرس‌وجو را بسیار سریع می‌کند اما حافظه و پیش‌پردازش را به‌صورت درجهٔ دوم رشد می‌دهد.',
    details: [
      `طول مسیر: ${fmt(length)}${optimalLength ? ` • کیفیت نسبت به بهینه: ${quality!.toFixed(2)}٪` : ''}`,
      `درایه‌های جدول: ${tableSize} (برای ${m} منبع و ${n} مقصد) • زمان پیش‌محاسبه: ${fmt(prepMs, 2)} ms`,
      `زمان پرس‌وجو: ${fmt(queryMs, 4)} ms`,
      'در مقاله، Shen و همکاران (۲۰۲۲) Polyanya را با CPD ترکیب می‌کنند و فقط برای رئوس محدب اطلاعات همه‌جفت ذخیره می‌شود؛ برای Planet با ۱۵٫۴ میلیون رأس این رویکرد مقیاس‌پذیر نیست.',
    ],
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(prepMs.toFixed(2)),
      queryTimeMs: Number(queryMs.toFixed(4)),
      vertices: activeVertexCount(graph),
      edges: graph.edges.length,
      shortcuts: 0,
      searchOps: 0,
      tableSize,
      pathPoints: pathIdx.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت‌های Polyanya + CPD (نسخه آموزشی)',
    operation: 'بررسی رشد درجهٔ دوم حافظه و زمان پیش‌محاسبه.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'این رویکرد برای نمونه‌های کوچک پرس‌وجوی فوری می‌دهد اما برای میلیون‌ها رأس مقیاس‌پذیر نیست؛ مقاله نیز همین را دلیل کنارگذاشتن آن می‌داند.',
    details: [
      `در این نمونه: ${tableSize} درایه برای ${m} منبع؛ اگر n ده برابر شود، جدول حدود ۱۰۰ برابر بزرگ‌تر می‌شود.`,
      'پیاده‌سازی حاضر روی همهٔ رأس‌های مش جدول می‌سازد (نه فقط رئوس محدب) و Polyanya اصلی/CPD دقیق Shen و همکاران را بازنویسی نمی‌کند؛ نسخه‌ای آموزشی برای نشان‌دادن تجاری حافظه در برابر سرعت پرس‌وجو است.',
      'در مقاله: Polyanya+CPD پرس‌وجوی سریع و بهینه می‌دهد اما پیش‌محاسبه و ذخیرهٔ اطلاعات همه‌جفت برای رئوس محدب روی نمونه‌های میلیون‌رأسی مقیاس‌پذیر نیست.',
    ],
    metrics: { tableSize, prepTimeMs: Number(prepMs.toFixed(2)), queryTimeMs: Number(queryMs.toFixed(4)) },
    scene: finalScene,
  });
  return {
    methodId: 'cpd',
    title: 'Polyanya + CPD (جدول همه‌جفت — نسخه آموزشی)',
    subtitle: 'پیش‌محاسبهٔ همه‌جفت روی گراف مش و پاسخ فوری بدون جست‌وجو؛ نمایش هزینهٔ حافظه/پیش‌پردازش',
    kind: 'previous',
    implementationNote:
      'این پیاده‌سازی یک جدول همه‌جفت آموزشی روی همهٔ رأس‌های مش است (دایکسترا از هر منبع). الگوریتم دقیق Polyanya و CPD روی رئوس محدب (Shen et al., 2022) پیاده‌سازی نشده و صریحاً به‌عنوان نسخهٔ ساده‌شده/آموزشی برچسب‌گذاری شده است.',
    steps,
    metrics: {
      pathLength: Number(length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(prepMs.toFixed(2)),
      queryTimeMs: Number(queryMs.toFixed(4)),
      vertices: activeVertexCount(graph),
      edges: graph.edges.length,
      searchOps: 0,
      tableSize,
      pathPoints: pathIdx.length,
    },
    limitations: [
      'جدول همه‌جفت O(n²) حافظه و O(n · Dijkstra) پیش‌پردازش دارد؛ برای میلیون‌ها رأس مقیاس‌پذیر نیست.',
      'Polyanya اصلی و CPD دقیق روی رئوس محدب پیاده‌سازی نشده‌اند؛ این نسخه آموزشی است.',
      'کیفیت مسیر همان کیفیت گراف مش است و از بهینهٔ اقلیدسی کمتر است.',
    ],
  };
}
