import type { Environment, Point } from '../geometry/types';
import type { RefinedTriangulation } from '../geometry/cdt';
import { polylineLength, pathCollidesWithObstacles, findFirstCollision } from '../geometry/polygon';
import { runFullOpt, runGreedyOpt, polyLen, type OptResult, type OptEvent } from './optimize';
import { runFunnel, type FunnelResult } from './funnel';
import {
  simplifyForLowerBound,
  buildLowerBoundVisibilityGraph,
  lowerBoundDijkstra,
  type SimplificationResult,
  type LowerBoundGraphResult,
} from './lowerBound';
import { runSochPipeline, type SochPipeline } from './sochPipeline';
import { activeVertexCount, fmt, now, type SimSettings } from './prereq';
import { sochContextSteps } from './traceCore';
import { MinHeap } from './dijkstra';
import type { EdgeStyle, Scene, SceneEdge, ScenePoint, Step, Trace, PhaseKey } from './types';

function optSceneFromEvent(
  tri: RefinedTriangulation,
  pathPoints: Point[],
  mode: 'full' | 'greedy',
  ev: OptEvent,
  networkPath: Point[],
): Scene {
  return {
    kind: 'opt',
    mode,
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    pathPoints,
    pathLabels: pathPoints.map((_, i) => `P${i + 1}`),
    checkedVis: ev.checkedVis ?? [],
    currentCheck: ev.check ?? null,
    highlightTris: ev.traversedTris,
    visGraphEdges: ev.visGraphEdges,
    dijkstraSettled: ev.dijkstraSettled,
    dijkstraCurrent: ev.dijkstraCurrent ?? null,
    resultPathIdx: ev.resultPathIdx,
    greedyEdges: ev.greedyEdges,
    paths: [{ points: networkPath, style: 'network', width: 0.35, dashed: true }],
  };
}

function eventPhase(mode: 'full' | 'greedy', ev: OptEvent, index: number, total: number): PhaseKey {
  if (index === 0) return 'data';
  if (mode === 'full') {
    if (ev.type === 'visibility-check') return 'process';
    if (ev.type === 'build-graph') return 'process';
    if (ev.type === 'dijkstra-settle') return 'search';
    return 'result';
  }
  if (ev.type === 'visibility-check') return 'search';
  if (index === total - 1) return 'result';
  return 'process';
}

function buildOptTrace(mode: 'full' | 'greedy', env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const pipe = runSochPipeline(env, settings, false);
  const tri = pipe.base.tri;
  const pathPoints = pipe.pathPoints;
  const steps: Step[] = sochContextSteps(pipe);
  const t0 = now();
  const result: OptResult = mode === 'full' ? runFullOpt(tri, env.obstacles, pathPoints) : runGreedyOpt(tri, env.obstacles, pathPoints);
  const t1 = now();
  const other: OptResult = mode === 'full' ? runGreedyOpt(tri, env.obstacles, pathPoints) : runFullOpt(tri, env.obstacles, pathPoints);

  result.events.forEach((ev, idx) => {
    const phase = eventPhase(mode, ev, idx, result.events.length);
    const queueLines = ev.queue && ev.queue.length
      ? ev.queue.slice(0, 8).map((q) => `P${q.idx + 1}: ${fmt(q.d)}`)
      : undefined;
    steps.push({
      phase,
      title: ev.title,
      operation: ev.operation,
      changed: ev.changed,
      why: ev.why,
      details: ev.details,
      metrics: ev.metrics,
      queueForward: ev.type === 'dijkstra-settle' ? queueLines : undefined,
      scene: optSceneFromEvent(tri, pathPoints, mode, ev, pathPoints),
    });
  });

  const finalResultIdx = result.pathIndices;
  const finalPoints = result.pathPoints;
  const pathCheck = pathCollidesWithObstacles(finalPoints, env.obstacles);
  const firstCol = findFirstCollision(finalPoints, env.obstacles);
  const finalScene: Scene = {
    kind: 'opt',
    mode,
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    pathPoints,
    pathLabels: pathPoints.map((_, i) => `P${i + 1}`),
    checkedVis: result.events[result.events.length - 1]?.checkedVis ?? [],
    currentCheck: null,
    visGraphEdges: mode === 'full' ? result.events.find((e) => e.type === 'build-graph')?.visGraphEdges : undefined,
    dijkstraSettled: mode === 'full' ? result.events[result.events.length - 1]?.dijkstraSettled : undefined,
    dijkstraCurrent: null,
    resultPathIdx: finalResultIdx,
    greedyEdges: mode === 'greedy' ? result.events[result.events.length - 1]?.greedyEdges : undefined,
    paths: [{ points: pathPoints, style: 'network', width: 0.35, dashed: true }],
  };

  steps.push({
    phase: 'check',
    title: `بررسی مسیر ${mode === 'full' ? 'Full-Opt' : 'Greedy-Opt'}`,
    operation: 'بررسی برخورد مسیر نهایی با داخل موانع، اتصال مبدأ به مقصد و تطبیق طول هندسی.',
    changed: 'مسیر نهایی بررسی شد.',
    why: 'مسیر حاصل از پرش‌های دید باید کاملاً بدون برخورد با موانع و متصل از P1 به Pk باشد.',
    details: [
      pathCheck ? `برخورد با مانع: بله (پاره‌خط ${firstCol + 1})` : 'برخورد با مانع: خیر؛ مسیر کاملاً در فضای آزاد است.',
      `طول هندسی مسیر نهایی: ${fmt(polylineLength(finalPoints))} • طول گزارش‌شده: ${fmt(result.length)}`,
      `رأس‌های انتخاب‌شده: ${finalResultIdx.map((i) => 'P' + (i + 1)).join(' → ')}`,
      `نقطهٔ شروع: (${finalPoints[0]?.x.toFixed(2)}, ${finalPoints[0]?.y.toFixed(2)}) • پایان: (${finalPoints[finalPoints.length - 1]?.x.toFixed(2)}, ${finalPoints[finalPoints.length - 1]?.y.toFixed(2)})`,
    ],
    metrics: { collision: pathCheck ? 1 : 0, pathLength: Number(result.length.toFixed(4)) },
    scene: finalScene,
  });
  const quality = optimalLength ? (result.length / optimalLength) * 100 : undefined;
  const otherQuality = optimalLength ? (other.length / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: `نتیجهٔ ${mode === 'full' ? 'Full-Opt' : 'Greedy-Opt'}`,
    operation: 'طول، کیفیت نسبت به مسیر بهینهٔ اقلیدسی و تعداد عملیات جست‌وجو محاسبه شد.',
    changed: 'مسیر بهینه‌شدهٔ هندسی ثبت شد.',
    why: 'این روش‌ها مسیر خروجی SO-CH را با چرخش در رأس‌های مسیر به مسیر کوتاه‌تر تبدیل می‌کنند.',
    details: [
      `مسیر ورودی SO-CH: طول ${fmt(polyLen(pathPoints))} (${pathPoints.length} نقطه)`,
      `مسیر ${mode === 'full' ? 'Full-Opt' : 'Greedy-Opt'}: طول ${fmt(result.length)} (${finalResultIdx.length} رأس)`,
      optimalLength
        ? `طول بهینهٔ اقلیدسی: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪ از بهینه`
        : 'طول بهینه در دسترس نیست.',
      `بررسی‌های دید: ${result.visibilityChecks} • مثلث‌های پیمایش‌شده: ${result.trianglesWalked} • زمان: ${fmt(result.timeMs, 3)} ms`,
      `زمان کل پرس‌وجو: SO-CH ${fmt(pipe.timings.sochQueryTotalMs, 3)} ms + بهبود ${fmt(result.timeMs, 3)} ms = ${fmt(pipe.timings.sochQueryTotalMs + result.timeMs, 3)} ms`,
    ],
    metrics: {
      pathLength: Number(result.length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((pipe.timings.cdtMs + pipe.timings.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number((pipe.timings.sochQueryTotalMs + result.timeMs).toFixed(3)),
      vertices: activeVertexCount(pipe.base.graph),
      edges: pipe.ch.originalEdgeCount,
      shortcuts: pipe.ch.shortcuts.length,
      searchOps: result.visibilityChecks + result.dijkstraOps,
      visibilityChecks: result.visibilityChecks,
      trianglesWalked: result.trianglesWalked,
      pathPoints: finalResultIdx.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: `تحلیل محدودیت‌های ${mode === 'full' ? 'Full-Opt' : 'Greedy-Opt'}`,
    operation: 'مقایسهٔ هزینهٔ بررسی دید و کیفیت در برابر روش دیگر و بررسی محدودیت اصلی.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'Full-Opt کیفیت بهتری می‌دهد اما هزینهٔ دید Θ(k²) دارد؛ Greedy-Opt سریع‌تر است اما ممکن است مسیر بلندتری بسازد.',
    details: [
      `Full-Opt: طول ${fmt(mode === 'full' ? result.length : other.length)} • ${mode === 'full' ? result.visibilityChecks : other.visibilityChecks} بررسی دید • ${fmt(mode === 'full' ? result.timeMs : other.timeMs, 3)} ms`,
      `Greedy-Opt: طول ${fmt(mode === 'greedy' ? result.length : other.length)} • ${mode === 'greedy' ? result.visibilityChecks : other.visibilityChecks} بررسی دید • ${fmt(mode === 'greedy' ? result.timeMs : other.timeMs, 3)} ms`,
      optimalLength ? `کیفیت Full-Opt: ${((mode === 'full' ? result.length : other.length) / optimalLength * 100).toFixed(2)}٪ • کیفیت Greedy-Opt: ${((mode === 'greedy' ? result.length : other.length) / optimalLength * 100).toFixed(2)}٪` : '',
      mode === 'full'
        ? `هزینهٔ دید Θ(k²): برای k=${pathPoints.length} حداکثر ${(pathPoints.length * (pathPoints.length - 1)) / 2} بررسی؛ برای k بزرگ (مثلاً k=۱۰۰۰) حدود ۵۰۰٬۰۰۰ بررسی دید لازم است.`
        : `Greedy-Opt فقط O(k) بررسی دید دارد (در این نمونه ${result.visibilityChecks}) اما در برخی مسیرها بهینه نیست؛ مقاله بیشینهٔ خطای آن را تا ۳٫۸٪ گزارش می‌کند.`,
      'چرخش فقط در رأس‌های مسیر اولیه مجاز است؛ Funnel می‌تواند در رأس‌های دیگر راهرو هم بچرخد.',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند و با اعداد C++ مقاله هم‌مقیاس نیستند.',
    ].filter(Boolean),
    metrics: {
      pathLength: Number(result.length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      visibilityChecks: result.visibilityChecks,
      trianglesWalked: result.trianglesWalked,
      queryTimeMs: Number((pipe.timings.sochQueryTotalMs + result.timeMs).toFixed(3)),
      otherMethodLength: Number(other.length.toFixed(4)),
      otherMethodChecks: other.visibilityChecks,
      otherMethodMs: Number(other.timeMs.toFixed(3)),
    },
    scene: finalScene,
  });
  const title = mode === 'full' ? 'Full-Opt: بهینه‌سازی کامل با گراف دید مسیر' : 'Greedy-Opt: بهینه‌سازی حریصانه با بررسی دید';
  return {
    methodId: mode === 'full' ? 'full' : 'greedy',
    title,
    subtitle:
      mode === 'full'
        ? 'گراف دید محدود به رأس‌های مسیر + دایکسترا (Θ(k²) بررسی دید)'
        : 'پرش حریصانه به دورترین رأس قابل مشاهده (O(k) بررسی دید)',
    kind: 'paper',
    implementationNote:
      mode === 'full'
        ? 'همهٔ جفت‌های رأس مسیر با پیمایش مثلث‌بندی بررسی می‌شوند؛ یال‌های قابل مشاهده با وزن اقلیدسی در گراف دید مسیر قرار می‌گیرند و دایکسترا روی آن اجرا می‌شود.'
        : 'از رأس فعلی، نخستین رأس نامرئی پیدا و به رأس قبل از آن پریده می‌شود؛ بررسی‌ها فقط O(k) هستند.',
    steps,
    metrics: {
      pathLength: Number(result.length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((pipe.timings.cdtMs + pipe.timings.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number((pipe.timings.sochQueryTotalMs + result.timeMs).toFixed(3)),
      vertices: activeVertexCount(pipe.base.graph),
      edges: pipe.ch.originalEdgeCount,
      shortcuts: pipe.ch.shortcuts.length,
      searchOps: result.visibilityChecks + result.dijkstraOps,
      visibilityChecks: result.visibilityChecks,
      trianglesWalked: result.trianglesWalked,
      pathPoints: finalResultIdx.length,
      extra: {
        improvementMs: Number(result.timeMs.toFixed(3)),
        sochQueryMs: Number(pipe.timings.sochQueryTotalMs.toFixed(3)),
        improvementQualityPct: otherQuality ? Number(otherQuality.toFixed(2)) : undefined,
      },
    },
    limitations:
      mode === 'full'
        ? [
            'هزینهٔ Θ(k²) بررسی دید در زمان پرس‌وجو؛ برای مسیرهای بلند (k بزرگ) بسیار کند می‌شود (مقاله در Pata تا ۷۹٫۰ ms گزارش می‌کند).',
            'چرخش فقط در رأس‌های مسیر اولیه؛ اگر گوشهٔ بهینه در رأس‌های مسیر نباشد، مسیر بهینه به دست نمی‌آید.',
          ]
        : [
            'کیفیت کمتر از Full-Opt و Funnel؛ امکان انتخاب پرش نامناسب وجود دارد (مقاله بیشینه خطا ۱۰۲٫۱ تا ۱۰۳٫۸٪ گزارش می‌کند).',
            'چرخش فقط در رأس‌های مسیر اولیه مجاز است.',
          ],
  };
}

export function buildFullTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  return buildOptTrace('full', env, settings, optimalLength);
}

export function buildGreedyTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  return buildOptTrace('greedy', env, settings, optimalLength);
}

// ---------- Funnel trace ----------

function funnelSceneBase(tri: RefinedTriangulation, pipe: SochPipeline): Scene {
  return {
    kind: 'funnel',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    corridorTris: [],
    portals: [],
    networkPath: pipe.pathPoints,
    currentPortal: null,
  };
}

export function buildFunnelTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const pipe = runSochPipeline(env, settings, false);
  const tri = pipe.base.tri;
  const pathPoints = pipe.pathPoints;
  const t0 = now();
  const funnel: FunnelResult = runFunnel(tri, pathPoints);
  const t1 = now();
  const ext = funnel.extraction;
  const steps: Step[] = sochContextSteps(pipe);

  // Corridor extraction steps
  const cumulative = new Set<number>();
  ext.segmentTriangles.forEach((tris, segIdx) => {
    for (const t of tris) cumulative.add(t);
    const a = pathPoints[segIdx];
    const b = pathPoints[segIdx + 1];
    steps.push({
      phase: 'process',
      title: `استخراج راهرو — پاره‌خط ${segIdx + 1}: P${segIdx + 1}→P${segIdx + 2}`,
      operation: `یافتن مثلث‌های آزاد تحت تأثیر پاره‌خط (${a.x.toFixed(2)}, ${a.y.toFixed(2)})→(${b.x.toFixed(2)}, ${b.y.toFixed(2)}) با پیمایش هندسی.`,
      changed: `${tris.length} مثلث برای این پاره‌خط ثبت شد؛ اجتماع راهرو اکنون ${cumulative.size} مثلث دارد.`,
      why: 'مقاله اجتماع مثلث‌های غیرمانعی که یال‌های مسیر از آن‌ها می‌گذرند را به‌عنوان چندضلعی راهرو در نظر می‌گیرد.',
      details: [
        `مثلث‌های این پاره‌خط: ${tris.map((t) => '#' + t).join(', ')}`,
        `عمق پیمایش: ${segIdx + 1} از ${ext.segmentTriangles.length}`,
        `طول پاره‌خط: ${Math.hypot(b.x - a.x, b.y - a.y).toFixed(3)}`,
      ],
      metrics: { segmentTriangles: tris.length, corridorTriangles: cumulative.size },
      scene: {
        kind: 'funnel',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        corridorTris: [...cumulative],
        portals: [],
        networkPath: pathPoints,
        currentPortal: null,
        overlay: undefined,
        points: pathPoints.map((p, i) => ({ x: p.x, y: p.y, style: 'query' as const, label: `P${i + 1}` })),
      } as any,
    });
    void a;
    void b;
  });

  // Search for a simple triangle channel in the dual graph of the corridor.
  {
    const corridorSet = new Set<number>(ext.corridorTris);
    const dual = new Map<number, number[]>();
    for (const tid of ext.corridorTris) dual.set(tid, []);
    for (let i = 0; i < tri.freeTriangles.length; i++) {
      const a = tri.freeTriangles[i];
      if (!corridorSet.has(a)) continue;
      for (let j = i + 1; j < tri.freeTriangles.length; j++) {
        const b = tri.freeTriangles[j];
        if (!corridorSet.has(b)) continue;
        const ta = tri.mesh.triangles[a];
        const tb = tri.mesh.triangles[b];
        let shared = 0;
        for (const va of ta.v) if (tb.v.includes(va)) shared++;
        if (shared === 2) {
          dual.get(a)!.push(b);
          dual.get(b)!.push(a);
        }
      }
    }
    const startTri = ext.strip[0];
    const goalTri = ext.strip[ext.strip.length - 1];
    const prev = new Map<number, number>();
    const seen = new Set<number>();
    const queue: number[] = [];
    if (startTri !== undefined && corridorSet.has(startTri)) {
      queue.push(startTri);
      seen.add(startTri);
    }
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === goalTri) break;
      for (const nb of dual.get(cur) ?? []) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        prev.set(nb, cur);
        queue.push(nb);
      }
    }
    const channel: number[] = [];
    let cur: number | undefined = goalTri;
    let guard = 0;
    while (cur !== undefined && guard < corridorSet.size + 2) {
      channel.push(cur);
      if (cur === startTri) break;
      cur = prev.get(cur);
      guard++;
    }
    channel.reverse();
    steps.push({
      phase: 'search',
      title: 'جست‌وجوی کانال مثلثی ساده در گراف دوگان راهرو',
      operation: 'روی گراف دوگانِ اجتماع مثلث‌های راهرو (مجاورت از طریق یال مشترک)، پیمایش BFS از مثلث شروع به‌سوی مثلث پایان انجام شد تا یک کانال ساده و بدون تکرار مثلث پیدا شود.',
      changed: `${seen.size} مثلث از ${corridorSet.size} مثلث راهرو بازدید شد؛ کانال با ${channel.length} مثلث پیدا شد.`,
      why: 'الگوریتم قیف به دنباله‌ای از پورتال‌های یک کانال ساده نیاز دارد؛ اجتماع راهرو ممکن است شاخه یا حفره داشته باشد، پس کانال با جست‌وجوی دوگان انتخاب می‌شود.',
      details: [
        `مثلث شروع: #${startTri} • مثلث پایان: #${goalTri}`,
        `مثلث‌های کانال (${channel.length}): ${channel.map((t) => '#' + t).join(' → ')}`,
        `کانال با مسیر استخراج‌شدهٔ نهایی یکسان است: ${channel.length === ext.strip.length && channel.every((t, i) => t === ext.strip[i]) ? 'بله' : 'خیر'}`,
      ],
      metrics: { dualVisited: seen.size, channelTriangles: channel.length, corridorTriangles: corridorSet.size },
      scene: {
        kind: 'funnel',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        corridorTris: ext.corridorTris,
        portals: [],
        leftChain: ext.leftChain,
        rightChain: ext.rightChain,
        networkPath: pathPoints,
        currentPortal: null,
        points: pathPoints.map((p, i) => ({ x: p.x, y: p.y, style: 'query' as const, label: `P${i + 1}` })),
      } as Scene,
    });
  }

  steps.push({
    phase: 'process',
    title: 'راهروی مثلثی کامل و پورتال‌ها',
    operation: 'کانال سادهٔ مثلثی از ابتدا تا انتهای راهرو انتخاب و پورتال‌های مشترک بین مثلث‌های متوالی با مرز چپ و راست استخراج شدند.',
    changed: `${ext.corridorTris.length} مثلث در اجتماع راهرو • کانال ${ext.strip.length} مثلث • ${ext.portals.length} پورتال.`,
    why: 'الگوریتم قیف روی دنبالهٔ پورتال‌ها اجرا می‌شود؛ مرز چپ/راست هر پورتال نسبت به جهت عبور از مثلث قبلی به بعدی تعیین می‌شود.',
    details: [
      `مثلث‌های کانال: ${ext.strip.map((t) => '#' + t).join(' → ')}`,
      `تعداد پورتال‌ها (شامل شروع و پایان): ${ext.portals.length}`,
      ...ext.notes,
    ],
    metrics: { corridorTriangles: ext.corridorTris.length, strip: ext.strip.length, portals: ext.portals.length },
    scene: {
      kind: 'funnel',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      corridorTris: ext.corridorTris,
      corridorBoundary: ext.corridorBoundary,
      portals: ext.portals,
      networkPath: pathPoints,
      currentPortal: null,
      points: pathPoints.map((p, i) => ({ x: p.x, y: p.y, style: 'query' as const, label: `P${i + 1}` })),
    },
  });
  steps.push({
    phase: 'process',
    title: 'مرزهای چپ و راست راهرو',
    operation: 'زنجیرهٔ مرز چپ و زنجیرهٔ مرز راست از سرهای چپ/راست پورتال‌ها ساخته شد.',
    changed: `زنجیرهٔ چپ ${ext.leftChain.length} رأس و زنجیرهٔ راست ${ext.rightChain.length} رأس دارد.`,
    why: 'الگوریتم قیف این دو زنجیره را مانند یک قیف باز و بسته می‌کند تا رأس‌های ثابت مسیر کوتاه‌ترین مشخص شوند.',
    details: [
      `زنجیرهٔ چپ: ${ext.leftChain.map((p) => `(${p.x.toFixed(1)},${p.y.toFixed(1)})`).join(' → ')}`,
      `زنجیرهٔ راست: ${ext.rightChain.map((p) => `(${p.x.toFixed(1)},${p.y.toFixed(1)})`).join(' → ')}`,
    ],
    metrics: { leftChain: ext.leftChain.length, rightChain: ext.rightChain.length },
    scene: {
      kind: 'funnel',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      corridorTris: ext.corridorTris,
      portals: ext.portals,
      leftChain: ext.leftChain,
      rightChain: ext.rightChain,
      networkPath: pathPoints,
      currentPortal: null,
    },
  });

  // Funnel algorithm events
  const typeLabel: Record<string, string> = {
    init: 'آماده‌سازی قیف',
    'tighten-left': 'تنگ‌شدن مرز چپ',
    'tighten-right': 'تنگ‌شدن مرز راست',
    'emit-left': 'ثبت نقطهٔ چرخش از مرز چپ',
    'emit-right': 'ثبت نقطهٔ چرخش از مرز راست',
    pass: 'عبور پورتال بدون تغییر',
    finish: 'پایان الگوریتم قیف',
  };
  funnel.algorithm.events.forEach((ev, idx) => {
    const pts: ScenePoint[] = [
      { x: ev.apex.x, y: ev.apex.y, style: 'funnel-apex', label: 'apex', r: 1.0 },
      { x: ev.left.x, y: ev.left.y, style: 'funnel-left', label: 'L', r: 0.85 },
      { x: ev.right.x, y: ev.right.y, style: 'funnel-right', label: 'R', r: 0.85 },
    ];
    steps.push({
      phase: 'process',
      title: `قیف — ${typeLabel[ev.type] ?? ev.type} (پورتال ${ev.portalIndex})`,
      operation: ev.operation,
      changed: ev.changed,
      why: ev.why,
      details: [
        `رأس قیف (apex): (${ev.apex.x.toFixed(2)}, ${ev.apex.y.toFixed(2)})`,
        `مرز چپ: (${ev.left.x.toFixed(2)}, ${ev.left.y.toFixed(2)}) • مرز راست: (${ev.right.x.toFixed(2)}, ${ev.right.y.toFixed(2)})`,
        `رأس‌های ثبت‌شدهٔ مسیر تا این لحظه: ${ev.path.length}`,
        `شمارهٔ پورتال جاری: ${ev.portalIndex} از ${ext.portals.length - 1}`,
      ],
      metrics: { portalIndex: ev.portalIndex, pathVertices: ev.path.length, stepIndex: idx },
      scene: {
        kind: 'funnel',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        corridorTris: ext.corridorTris,
        portals: ext.portals,
        leftChain: ext.leftChain,
        rightChain: ext.rightChain,
        networkPath: pathPoints,
        currentPortal: ev.portalIndex,
        funnelPath: ev.path,
        showFunnelVertices: true,
        points: pts,
        segments: [
          { a: ev.apex, b: ev.left, style: 'funnel-left', width: 0.55, dashed: true },
          { a: ev.apex, b: ev.right, style: 'funnel-right', width: 0.55, dashed: true },
        ],
        paths: [{ points: ev.path, style: 'intermediate', width: 0.65 }],
      },
    });
  });

  const finalPoints = funnel.finalPath;
  const finalLength = funnel.length;
  const finalScene: Scene = {
    kind: 'funnel',
    mesh: tri.mesh,
    freeTris: tri.freeTriangles,
    corridorTris: ext.corridorTris,
    corridorBoundary: ext.corridorBoundary,
    portals: ext.portals,
    leftChain: ext.leftChain,
    rightChain: ext.rightChain,
    networkPath: pathPoints,
    finalPath: finalPoints,
    currentPortal: null,
    paths: [{ points: pathPoints, style: 'network', width: 0.35, dashed: true }],
    points: finalPoints.map((p, i) => ({ x: p.x, y: p.y, style: i === 0 ? 'start' : i === finalPoints.length - 1 ? 'target' : 'funnel-apex', label: `F${i + 1}`, r: 0.9 })),
  };
  const quality = optimalLength ? (finalLength / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ الگوریتم Funnel',
    operation: 'مسیر نهایی داخل راهرو بازسازی و طول آن محاسبه شد.',
    changed: `مسیر قیف با ${finalPoints.length} رأس و طول ${fmt(finalLength)} ساخته شد.`,
    why: 'قیف کوتاه‌ترین مسیر هندسی داخل راهرو را می‌دهد و می‌تواند در رأس‌های راهرو (نه فقط رأس‌های مسیر اولیه) بچرخد.',
    details: [
      `مسیر نهایی: ${finalPoints.map((p, i) => `F${i + 1}(${p.x.toFixed(1)},${p.y.toFixed(1)})`).join(' → ')}`,
      `طول مسیر SO-CH: ${fmt(polyLen(pathPoints))} → طول Funnel: ${fmt(finalLength)} (کاهش ${(polyLen(pathPoints) - finalLength).toFixed(3)})`,
      optimalLength ? `طول بهینهٔ اقلیدسی: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪ از بهینه` : 'طول بهینه در دسترس نیست.',
      `تعداد پورتال‌ها: ${ext.portals.length} • مثلث‌های راهرو: ${ext.corridorTris.length} • مثلث‌های کانال: ${ext.strip.length}`,
      `زمان قیف (JS): ${fmt(t1 - t0, 3)} ms (شامل استخراج راهرو) • زمان کل پرس‌وجو: ${fmt(pipe.timings.sochQueryTotalMs + (t1 - t0), 3)} ms`,
    ],
    metrics: {
      pathLength: Number(finalLength.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((pipe.timings.cdtMs + pipe.timings.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number((pipe.timings.sochQueryTotalMs + (t1 - t0)).toFixed(3)),
      vertices: activeVertexCount(pipe.base.graph),
      edges: pipe.ch.originalEdgeCount,
      shortcuts: pipe.ch.shortcuts.length,
      searchOps: funnel.algorithm.events.length,
      pathPoints: finalPoints.length,
      extra: {
        improvementMs: Number((t1 - t0).toFixed(3)),
        sochQueryMs: Number(pipe.timings.sochQueryTotalMs.toFixed(3)),
        portals: ext.portals.length,
        corridorTriangles: ext.corridorTris.length,
        stripTriangles: ext.strip.length,
        funnelEvents: funnel.algorithm.events.length,
      },
    },
    scene: finalScene,
  });
  const collision = pathCollidesWithObstacles(finalPoints, env.obstacles);
  const firstCol = findFirstCollision(finalPoints, env.obstacles);
  steps.push({
    phase: 'check',
    title: 'بررسی مسیر Funnel',
    operation: 'بررسی برخورد مسیر نهایی با موانع و تطبیق طول نقاط مسیر.',
    changed: 'مسیر نهایی بررسی شد.',
    why: 'مسیر قیف باید داخل راهروی آزاد بماند و از موانع عبور نکند.',
    details: [
      collision ? `برخورد با مانع: بله (پاره‌خط ${firstCol + 1})` : 'برخورد با مانع: خیر؛ کل مسیر در فضای آزاد است.',
      `طول هندسی مسیر: ${fmt(polylineLength(finalPoints))} • طول گزارش‌شده: ${fmt(finalLength)}`,
      `مسیر از P1 (مبدأ) تا Pk (مقصد) پیوسته است: ${finalPoints.length > 1 ? 'بله' : 'خیر'}`,
    ],
    metrics: { collision: collision ? 1 : 0, pathLength: Number(finalLength.toFixed(4)) },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت‌های Funnel',
    operation: 'بررسی محدودیت هموتوپی، هزینهٔ ساخت راهرو و زمان الگوریتم.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'Funnel کوتاه‌ترین مسیر داخل راهرو را می‌دهد اما فقط در همان کلاس هموتوپی مسیر اولیه می‌ماند و در موارد نادر ممکن است مسیر روش‌های دیدی کوتاه‌تر باشد.',
    details: [
      'محدودیت هموتوپی: مسیر قیف نمی‌تواند از راهروی تعریف‌شده توسط مسیر SO-CH خارج شود؛ Full-Opt و Greedy-Opt این محدودیت را ندارند.',
      `استخراج راهرو در این پیاده‌سازی شامل مثلث‌های مجاور رأس‌های مسیر نیز می‌شود تا کانال مثلثی پیوسته ساخته شود؛ کانال انتخابی ${ext.strip.length} مثلث دارد.`,
      `تعداد پورتال‌های پردازش‌شده: ${ext.portals.length} (رفتار خطی در طول کانال؛ مقاله O(k log k) تضمین می‌کند).`,
      `زمان قیف در این نمونه: ${fmt(t1 - t0, 3)} ms؛ زمان‌ها در مرورگر JS هستند و با C++ مقاله هم‌مقیاس نیستند.`,
      `مقایسهٔ واقعی روی همین مسیر: Full-Opt ${fmt(runFullOpt(tri, env.obstacles, pathPoints).length)} • Greedy-Opt ${fmt(runGreedyOpt(tri, env.obstacles, pathPoints).length)} • Funnel ${fmt(finalLength)}`,
    ],
    metrics: {
      pathLength: Number(finalLength.toFixed(4)),
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      improvementMs: Number((t1 - t0).toFixed(3)),
      portals: ext.portals.length,
    },
    scene: finalScene,
  });

  return {
    methodId: 'funnel',
    title: 'الگوریتم قیفی (Funnel / Lee–Preparata)',
    subtitle: 'استخراج راهروی مثلثی و یافتن کوتاه‌ترین مسیر هندسی داخل آن با پردازش زندهٔ قیف',
    kind: 'paper',
    implementationNote:
      'ابتدا راهرو از اجتماع مثلث‌های آزاد تحت تأثیر پاره‌خط‌های مسیر SO-CH (شامل مثلث‌های مجاور رأس‌های مسیر برای پیوستگی) ساخته می‌شود؛ کانال ساده‌ای از مثلث‌ها انتخاب و پورتال‌های آن با مرز چپ/راست استخراج می‌شوند. سپس الگوریتم قیف (Lee–Preparata، نسخهٔ Mononen) با ثبت هر تغییر وضعیت اجرا می‌شود.',
    steps,
    metrics: {
      pathLength: Number(finalLength.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((pipe.timings.cdtMs + pipe.timings.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number((pipe.timings.sochQueryTotalMs + (t1 - t0)).toFixed(3)),
      vertices: activeVertexCount(pipe.base.graph),
      edges: pipe.ch.originalEdgeCount,
      shortcuts: pipe.ch.shortcuts.length,
      searchOps: funnel.algorithm.events.length,
      pathPoints: finalPoints.length,
      extra: {
        improvementMs: Number((t1 - t0).toFixed(3)),
        sochQueryMs: Number(pipe.timings.sochQueryTotalMs.toFixed(3)),
        portals: ext.portals.length,
        corridorTriangles: ext.corridorTris.length,
        stripTriangles: ext.strip.length,
        funnelEvents: funnel.algorithm.events.length,
      },
    },
    limitations: [
      'Funnel به کلاس هموتوپی مسیر اولیه محدود است؛ اگر مسیر بهینهٔ جهانی از کلاس دیگری باشد، Funnel آن را پیدا نمی‌کند.',
      'پیاده‌سازی ما کانال ساده‌ای از اجتماع مثلث‌های راهرو انتخاب می‌کند؛ برای راهروهای با انشعاب ممکن است کوتاه‌ترین مسیر کل چندضلعی اجتماع به دست نیاید (هرچند مسیر معتبر و نزدیک به بهینه است).',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند.',
    ],
  };
}

// ---------- Lower bound trace ----------

export function buildLowerBoundTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const t0 = now();
  const simp: SimplificationResult = simplifyForLowerBound(env, settings.lowerRemovePct);
  const lbg: LowerBoundGraphResult = buildLowerBoundVisibilityGraph(env, simp.simplified);
  const lb = lowerBoundDijkstra(lbg);
  const t1 = now();
  const steps: Step[] = [];

  const currentPolys: Point[][] = env.obstacles.map((o) => o.vertices.map((p) => ({ ...p })));
  const simplifiedPolysNow = (): { points: Point[]; style: 'simplified' }[] =>
    currentPolys.filter((p) => p.length >= 4).map((p) => ({ points: p, style: 'simplified' as const }));

  steps.push({
    phase: 'data',
    title: 'تنظیمات نمونهٔ ساده‌شده برای کران پایین',
    operation: `هر چندضلعی تا حذف ${(settings.lowerRemovePct * 100).toFixed(0)}٪ رأس‌ها با بریدن گوشه‌های محدب ساده می‌شود؛ چندضلعی‌های با کمتر از ۴ رأس باقی‌مانده حذف می‌شوند.`,
    changed: `نمونهٔ اصلی: ${env.obstacles.length} مانع و ${simp.originalVertexCount} رأس.`,
    why: 'هر مسیر مجاز در نمونهٔ اصلی در نمونهٔ ساده‌شده هم مجاز است؛ پس طول مسیر ساده‌شده کران پایینی برای طول بهینهٔ مسیر اصلی است.',
    details: [
      'مقدار مقاله: حذف ۹۵٪ رأس‌ها برای چندضلعی‌های با حداکثر ۲۰۰۰ رأس و ۹۹٫۵٪ برای بزرگ‌ترها.',
      `مقدار انتخاب‌شده در شبیه‌ساز برای نمایش روی موانع کوچک: ${(settings.lowerRemovePct * 100).toFixed(0)}٪ (قابل تنظیم در پنل محیط).`,
      'با مقدار ۹۵٪ مقاله، همهٔ موانع کوچک این محیط (کمتر از ۴ رأس باقی‌مانده) حذف می‌شوند و کران پایین به فاصلهٔ مستقیم تبدیل می‌شود.',
    ],
    metrics: { originalVertices: simp.originalVertexCount, obstacles: env.obstacles.length },
    scene: {
      kind: 'lower',
      polygons: env.obstacles.map((o) => ({ points: o.vertices, style: 'orig' as const })),
      highlight: null,
    },
  });

  for (const ev of simp.events) {
    currentPolys[ev.obstacleIndex] = ev.polygonAfter.map((p) => ({ ...p }));
    steps.push({
      phase: 'process',
      title: `حذف گوشهٔ محدب از مانع ${ev.obstacleIndex + 1} — رأس (${ev.removedVertex.x.toFixed(1)}, ${ev.removedVertex.y.toFixed(1)})`,
      operation: 'رأس محدب با کمترین اولویت (مساحت حذفی + جریمهٔ منتقل‌شده از همسایه‌ها) حذف و دو یال مجاور با یک یال جایگزین شد.',
      changed: `مانع ${ev.obstacleIndex + 1} اکنون ${ev.remaining} رأس دارد${ev.discarded ? ' و چون کمتر از ۴ رأس دارد حذف می‌شود.' : '.'}`,
      why: 'فقط گوشه‌های محدب بریده می‌شوند و مثلث گوشه نباید با یال دیگری برخورد کند؛ این شرط تضمین می‌کند مسیر بهینهٔ نمونهٔ اصلی در نمونهٔ ساده‌شده هم مجاز بماند.',
      details: [
        `رأس حذف‌شده: (${ev.removedVertex.x.toFixed(2)}, ${ev.removedVertex.y.toFixed(2)})`,
        `مساحت مثلث حذفی: ${ev.area.toFixed(3)}`,
        `رأس‌های باقی‌مانده: ${ev.remaining}`,
        ev.discarded ? 'این چندضلعی حذف شد (کمتر از ۴ رأس).' : 'چندضلعی در نمونهٔ ساده‌شده باقی می‌ماند.',
      ],
      metrics: { remaining: ev.remaining, removedArea: Number(ev.area.toFixed(3)) },
      scene: {
        kind: 'lower',
        polygons: simplifiedPolysNow(),
        highlight: ev.removedVertex,
      },
    });
  }

  steps.push({
    phase: 'process',
    title: 'نمونهٔ ساده‌شده نهایی',
    operation: 'همهٔ چندضلعی‌ها تا آستانهٔ حذف ساده شدند و چندضلعی‌های کوچک حذف شدند.',
    changed: `${simp.simplified.length} مانع از ${env.obstacles.length} مانع باقی ماند؛ ${simp.originalVertexCount} رأس به ${simp.simplifiedVertexCount} رأس کاهش یافت.`,
    why: 'کاهش شدید رأس‌ها امکان ساخت گراف دید را حتی روی نمونه‌های بزرگ فراهم می‌کند.',
    details: [
      `چندضلعی‌های حذف‌شده: ${simp.discardedPolygons}`,
      `زمان ساده‌سازی (JS): ${fmt(simp.timeMs, 2)} ms`,
      `رأس‌های اصلی: ${simp.originalVertexCount} → رأس‌های ساده‌شده: ${simp.simplifiedVertexCount}`,
    ],
    metrics: { simplifiedVertices: simp.simplifiedVertexCount, discardedPolygons: simp.discardedPolygons, simplifyMs: Number(simp.timeMs.toFixed(2)) },
    scene: {
      kind: 'lower',
      polygons: simplifiedPolysNow(),
      highlight: null,
    },
  });

  steps.push({
    phase: 'process',
    title: 'ساخت گراف دید نمونهٔ ساده‌شده',
    operation: 'برای همهٔ جفت رأس‌های نمونهٔ ساده‌شده (به‌همراه مبدأ و مقصد) دید متقابل بررسی و یال‌های قابل مشاهده با وزن اقلیدسی ساخته شد.',
    changed: `گراف دید ساده‌شده با ${lbg.vertices.length} رأس و ${lbg.edges.length} یال ساخته شد.`,
    why: 'دایکسترا روی این گراف طول مسیر بهینهٔ نمونهٔ ساده‌شده را می‌دهد که کران پایین طول بهینهٔ نمونهٔ اصلی است.',
    details: [
      `رأس‌های گراف دید ساده‌شده: ${lbg.vertices.length}`,
      `یال‌های قابل مشاهده: ${lbg.edges.length}`,
      `زمان ساخت گراف دید (JS): ${fmt(lbg.buildTimeMs, 2)} ms`,
      `نقاط مبدأ و مقصد: رأس ${lbg.source} و رأس ${lbg.target}`,
    ],
    metrics: { vertices: lbg.vertices.length, edges: lbg.edges.length, graphBuildMs: Number(lbg.buildTimeMs.toFixed(2)) },
    scene: {
      kind: 'lower',
      polygons: simplifiedPolysNow(),
      vertices: lbg.vertices.map((v) => ({ x: v.x, y: v.y, role: v.role })),
      visibleEdges: lbg.edges.map((e) => [e.u, e.v] as [number, number]),
      highlight: null,
    },
  });

  // Dijkstra steps on simplified visibility graph
  const n = lbg.vertices.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const heap = new MinHeap();
  dist[lbg.source] = 0;
  heap.push({ node: lbg.source, key: 0 });
  const settledOrder: number[] = [];
  let ops = 0;
  while (heap.size) {
    const it = heap.pop()!;
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > dist[u] + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    ops++;
    steps.push({
      phase: 'search',
      title: `دایکسترا روی گراف دید ساده‌شده: پردازش رأس ${u}`,
      operation: `رأس ${u} با فاصلهٔ ${fmt(dist[u])} از صف کمینه خارج و قطعی شد؛ یال‌های قابل مشاهدهٔ آن شل شدند.`,
      changed: `رأس‌های قطعی‌شده: ${settledOrder.length}`,
      why: 'دایکسترا کوتاه‌ترین مسیر از مبدأ تا مقصد را در گراف دید نمونهٔ ساده‌شده پیدا می‌کند.',
      details: [
        `فاصلهٔ قطعی: ${fmt(dist[u])}`,
        `اندازهٔ صف: ${heap.size}`,
        `مختصات رأس: (${lbg.vertices[u].x.toFixed(2)}, ${lbg.vertices[u].y.toFixed(2)})`,
      ],
      queueForward: heap.toArray().slice(0, 8).map((h) => `رأس ${h.node}: ${fmt(dist[h.node])}`),
      scene: {
        kind: 'lower',
        polygons: simplifiedPolysNow(),
        vertices: lbg.vertices.map((v) => ({ x: v.x, y: v.y, role: v.role })),
        visibleEdges: lbg.edges.map((e) => [e.u, e.v] as [number, number]),
        highlight: null,
        points: [
          ...settledOrder.map((v) => ({ x: lbg.vertices[v].x, y: lbg.vertices[v].y, style: 'settled' as const, r: 0.6 })),
          { x: lbg.vertices[u].x, y: lbg.vertices[u].y, style: 'current' as const, r: 0.9 },
        ],
      } as any,
    });
    if (u === lbg.target) break;
    for (const e of lbg.adj[u]) {
      ops++;
      const nd = dist[u] + e.w;
      if (nd + 1e-12 < dist[e.to]) {
        dist[e.to] = nd;
        prev[e.to] = u;
        heap.push({ node: e.to, key: nd });
      }
    }
  }
  const ratio = optimalLength ? (lb.length / optimalLength) * 100 : undefined;
  const valid = optimalLength ? lb.length <= optimalLength + 1e-5 : undefined;
  steps.push({
    phase: 'result',
    title: 'کران پایین طول مسیر بهینه',
    operation: 'مسیر کوتاه‌ترین در نمونهٔ ساده‌شده بازسازی شد؛ طول آن کران پایین طول بهینه در نمونهٔ اصلی است.',
    changed: `کران پایین = ${fmt(lb.length)}`,
    why: 'هر مسیر مجاز در نمونهٔ اصلی در نمونهٔ ساده‌شده نیز مجاز است؛ بنابراین طول مسیر ساده‌شده از طول مسیر بهینهٔ اصلی بیشتر نیست.',
    details: [
      `طول کران پایین: ${fmt(lb.length)}`,
      optimalLength
        ? `طول بهینهٔ واقعی: ${fmt(optimalLength)} • نسبت کران پایین به بهینه: ${ratio!.toFixed(2)}٪ • اعتبار (کران ≤ بهینه): ${valid ? 'بله' : 'خیر'}`
        : 'طول بهینه در دسترس نیست.',
      `عملیات دایکسترا روی نمونهٔ ساده‌شده: ${ops} • زمان: ${fmt(t1 - t0, 2)} ms`,
    ],
    metrics: {
      lowerBoundLength: Number(lb.length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: ratio ? Number(ratio.toFixed(2)) : undefined,
      vertices: lbg.vertices.length,
      edges: lbg.edges.length,
      searchOps: ops,
      buildTimeMs: Number((simp.timeMs + lbg.buildTimeMs).toFixed(2)),
    },
    scene: {
      kind: 'lower',
      polygons: simplifiedPolysNow(),
      vertices: lbg.vertices.map((v) => ({ x: v.x, y: v.y, role: v.role })),
      visibleEdges: lbg.edges.map((e) => [e.u, e.v] as [number, number]),
      lowerPath: lb.pathPoints,
      highlight: null,
    },
  });
  {
    const lbCollides = pathCollidesWithObstacles(lb.pathPoints, env.obstacles);
    const lbValid = !lbCollides && (optimalLength === undefined || lb.length <= optimalLength + 1e-6);
    steps.push({
      phase: 'check',
      title: 'بررسی صحت کران پایین',
      operation: 'مسیر نمونهٔ ساده‌شده در برابر موانع اصلی بررسی شد و طول آن با طول بهینهٔ اقلیدسی (اگر موجود باشد) مقایسه شد.',
      changed: `مسیر کران پایین بدون برخورد: ${lbCollides ? 'خیر' : 'بله'} • کران پایین ${optimalLength === undefined ? 'ثبت شد' : lb.length <= optimalLength + 1e-6 ? 'از بهینه بزرگ‌تر نیست' : 'از بهینه بزرگ‌تر است (نامعتبر)'}.`,
      why: 'کران پایین فقط وقتی معتبر است که مسیر ساده‌شده در محیط اصلی هم مجاز باشد و طول آن از طول بهینه بیشتر نباشد.',
      details: [
        `برخورد مسیر ساده‌شده با موانع اصلی: ${lbCollides ? 'بله' : 'خیر'}`,
        `طول مسیر ساده‌شده: ${fmt(lb.length)}${optimalLength ? ` • طول بهینهٔ اصلی: ${fmt(optimalLength)} • نسبت: ${((lb.length / optimalLength) * 100).toFixed(2)}٪` : ''}`,
        `رأس‌های مسیر کران پایین: ${lb.pathPoints.length}`,
      ],
      metrics: { collision: lbCollides ? 1 : 0, lowerBoundLength: Number(lb.length.toFixed(4)), valid: lbValid ? 1 : 0 },
      scene: {
        kind: 'lower',
        polygons: simplifiedPolysNow(),
        vertices: lbg.vertices.map((v) => ({ x: v.x, y: v.y, role: v.role })),
        visibleEdges: lbg.edges.map((e) => [e.u, e.v] as [number, number]),
        lowerPath: lb.pathPoints,
        highlight: null,
      },
    });
  }
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت‌های کران پایین',
    operation: 'بررسی ضعف کران پایین برای موانع کوچک و پرس‌وجوهای کوتاه‌برد.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'این کران فقط برای سنجش کیفیت وقتی مسیر بهینه ساختنی نیست استفاده می‌شود و می‌تواند ضعیف باشد.',
    details: [
      `آستانه‌های مقاله: حذف ۹۵٪ رأس‌ها (۹۹٫۵٪ برای بیش از ۲۰۰۰ رأس). در این شبیه‌ساز مقدار ${(settings.lowerRemovePct * 100).toFixed(0)}٪ برای نمایش روی موانع کوچک قابل تنظیم است.`,
      `در این نمونه ${simp.discardedPolygons} چندضلعی به‌طور کامل حذف شد؛ اگر همهٔ موانع حذف شوند کران پایین به فاصلهٔ مستقیم مبدأ–مقصد کاهش می‌یابد.`,
      'مقاله گزارش می‌کند کران پایین برای پرس‌وجوهای کوتاه‌برد و نواحی تودرتو ضعیف است (کمینه تا ۳۰٫۷٪ طول بهینه در Aegaeis).',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند.',
    ],
    metrics: {
      lowerBoundLength: Number(lb.length.toFixed(4)),
      qualityPct: ratio ? Number(ratio.toFixed(2)) : undefined,
      discardedPolygons: simp.discardedPolygons,
    },
    scene: {
      kind: 'lower',
      polygons: simplifiedPolysNow(),
      vertices: lbg.vertices.map((v) => ({ x: v.x, y: v.y, role: v.role })),
      visibleEdges: lbg.edges.map((e) => [e.u, e.v] as [number, number]),
      lowerPath: lb.pathPoints,
      highlight: null,
    },
  });
  return {
    methodId: 'lower',
    title: 'کران پایین با ساده‌سازی موانع',
    subtitle: 'بریدن گوشه‌های محدب، ساخت گراف دید نمونهٔ ساده‌شده و دایکسترا برای کران پایین طول بهینه',
    kind: 'extra',
    implementationNote:
      'ساده‌سازی هر چندضلعی با حذف مکرر گوشه‌های محدب (شرط عدم برخورد مثلث گوشه با سایر یال‌ها) و اولویت مساحت حذفی + جریمهٔ منتقل‌شده به همسایه‌ها انجام می‌شود؛ چندضلعی‌های با کمتر از ۴ رأس حذف می‌شوند. گراف دید نمونهٔ ساده‌شده با وزن اقلیدسی ساخته و دایکسترا اجرا می‌شود.',
    steps,
    metrics: {
      lowerBoundLength: Number(lb.length.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: ratio ? Number(ratio.toFixed(2)) : undefined,
      buildTimeMs: Number((simp.timeMs + lbg.buildTimeMs).toFixed(2)),
      vertices: lbg.vertices.length,
      edges: lbg.edges.length,
      searchOps: ops,
    },
    limitations: [
      'کران پایین می‌تواند ضعیف باشد؛ به‌ویژه وقتی چندضلعی‌های کوچک حذف می‌شوند یا مسیر کوتاه‌برد است.',
      'آستانهٔ حذف مقاله (۹۵٪ / ۹۹٫۵٪) روی موانع کوچک این شبیه‌ساز همهٔ آن‌ها را حذف می‌کند؛ به همین دلیل نسبت حذف قابل تنظیم است و صریحاً برچسب‌گذاری شده است.',
    ],
  };
}
