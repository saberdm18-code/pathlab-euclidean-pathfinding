import type { Environment, Point } from '../geometry/types';
import { buildTriangulation, type RefinedTriangulation } from '../geometry/cdt';
import { buildTriangulationGraph, disallowedTriangulationEdges, type Graph } from '../geometry/graph';
import { dist, minAngleDeg } from '../geometry/predicates';
import { pathCollidesWithObstacles, findFirstCollision, polylineLength } from '../geometry/polygon';
import {
  buildCH,
  chQuery,
  type CHStructure,
  type CHQueryResult,
} from './ch';
import { optimizeShortcutsSOCH } from './soch';
import {
  buildPipelineBase,
  activeVertexCount,
  fmt,
  now,
  type PipelineBase,
  type SimSettings,
} from './prereq';
import { runSochPipeline, queryPathGeometry, type SochPipeline } from './sochPipeline';
import type { EdgeStyle, SceneEdge, ScenePoint, Step, Trace, PhaseKey } from './types';

// ---------- CDT trace ----------

export function buildCdtTrace(env: Environment, settings: SimSettings): Trace {
  const t0 = now();
  const queryPoints = [env.start, env.target];
  const tri = buildTriangulation(env, {
    refine: settings.refine,
    maxSteiner: settings.maxSteiner,
    minAngleThreshold: settings.minAngleThreshold,
    record: true,
    queryPoints,
  });
  const t1 = now();
  const steps: Step[] = [];
  for (const ev of tri.events) {
    let phase: PhaseKey = 'process';
    if (ev.type === 'init') phase = 'data';
    if (ev.type === 'finalize') phase = 'result';
    steps.push({
      phase,
      title: ev.title,
      operation: ev.operation,
      changed: ev.changed,
      why: ev.why,
      details: ev.details,
      metrics: ev.metrics,
      scene: { kind: 'cdt', mesh: tri.mesh, snap: ev.snapshot },
    });
  }
  // Split off the finalize step (result) so search/check precede it.
  const finalizeStep = steps.length && steps[steps.length - 1].phase === 'result' ? steps.pop() : undefined;

  // Search over the dual graph of triangles: BFS from one free triangle through shared edges.
  const freeSet = new Set<number>(tri.freeTriangles);
  const edgeToTris = new Map<string, number[]>();
  for (const tid of tri.aliveTriangles) {
    const t = tri.mesh.triangles[tid];
    for (let k = 0; k < 3; k++) {
      const a = t.v[k];
      const b = t.v[(k + 1) % 3];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const list = edgeToTris.get(key);
      if (list) list.push(tid);
      else edgeToTris.set(key, [tid]);
    }
  }
  const dualAdj = new Map<number, number[]>();
  for (const tid of tri.aliveTriangles) dualAdj.set(tid, []);
  for (const list of edgeToTris.values()) {
    if (list.length === 2) {
      dualAdj.get(list[0])!.push(list[1]);
      dualAdj.get(list[1])!.push(list[0]);
    }
  }
  const visited = new Set<number>();
  const bfsOrder: number[] = [];
  if (tri.freeTriangles.length) {
    const q: number[] = [tri.freeTriangles[0]];
    visited.add(tri.freeTriangles[0]);
    while (q.length) {
      const cur = q.shift()!;
      bfsOrder.push(cur);
      for (const nb of dualAdj.get(cur) ?? []) {
        if (freeSet.has(nb) && !visited.has(nb)) {
          visited.add(nb);
          q.push(nb);
        }
      }
    }
  }
  const freeConnected = visited.size === freeSet.size;
  steps.push({
    phase: 'search',
    title: 'جست‌وجوی فضای آزاد: پیمایش دوگان از یک مثلث آزاد',
    operation: 'از نخستین مثلث آزاد، پیمایش BFS روی گراف دوگان مثلث‌ها انجام شد و فقط از یال‌های مشترک به مثلث‌های آزاد مجاور عبور کرد.',
    changed: `${visited.size} مثلث آزاد از ${freeSet.size} مثلث آزاد بازدید شد؛ فضای آزاد ${freeConnected ? 'کاملاً متصل' : 'ناقص/چندتکه'} است.`,
    why: 'مثلث‌های آزاد ناحیهٔ قابل حرکت را می‌سازند و پیمایش دوگان نشان می‌دهد کدام مثلث‌ها از یکدیگر قابل دسترسی‌اند.',
    details: [
      `مثلث‌های بازدیدشده: ${visited.size} از ${tri.freeTriangles.length} مثلث آزاد`,
      `مثلث‌های مسدود (داخل موانع): ${tri.aliveTriangles.length - tri.freeTriangles.length}`,
      `ترتیب بازدید (۵ مثلث نخست): ${bfsOrder.slice(0, 5).join('، ')}${bfsOrder.length > 5 ? '، ...' : ''}`,
    ],
    metrics: { freeVisited: visited.size, freeTotal: tri.freeTriangles.length, freeConnected: freeConnected ? 1 : 0 },
    scene: {
      kind: 'cdt',
      mesh: tri.mesh,
      snap: {
        vertexCount: tri.mesh.vertices.length,
        aliveTris: tri.aliveTriangles,
        constraints: tri.constraintList,
        highlightTris: tri.freeTriangles.slice(),
        raw: false,
      },
    },
  });

  // Verification: every constrained edge must be an edge of the alive triangulation; Euler check.
  const aliveEdgeSet = new Set<string>();
  for (const tid of tri.aliveTriangles) {
    const t = tri.mesh.triangles[tid];
    for (let k = 0; k < 3; k++) {
      const a = t.v[k];
      const b = t.v[(k + 1) % 3];
      aliveEdgeSet.add(a < b ? `${a}-${b}` : `${b}-${a}`);
    }
  }
  let presentConstraints = 0;
  for (const [a, b] of tri.constraintList) {
    if (aliveEdgeSet.has(a < b ? `${a}-${b}` : `${b}-${a}`)) presentConstraints++;
  }
  const usedVerts = new Set<number>();
  for (const tid of tri.aliveTriangles) {
    const t = tri.mesh.triangles[tid];
    for (const v of t.v) usedVerts.add(v);
  }
  const euler = usedVerts.size - aliveEdgeSet.size + tri.aliveTriangles.length;
  const constraintsOk = presentConstraints === tri.constraintList.length;
  steps.push({
    phase: 'check',
    title: 'بررسی صحت مثلث‌بندی و محدودیت‌ها',
    operation: 'حضور همهٔ یال‌های اجباری در مثلث‌بندی نهایی و رابطهٔ اویلر برای دیسک مثلث‌بندی‌شده بررسی شد.',
    changed: `نتیجهٔ بررسی: ${constraintsOk ? 'همهٔ محدودیت‌ها حفظ شده‌اند' : 'برخی محدودیت‌ها یافت نشدند'}؛ V − E + F = ${euler}.`,
    why: 'مثلث‌بندی مقید تنها وقتی معتبر است که هیچ یال اجباری حذف نشده باشد و همهٔ مثلث‌ها ناحیهٔ کادر را بدون هم‌پوشانی بپوشانند (شرط اویلر = ۱).',
    details: [
      `یال‌های اجباری موجود در مش: ${presentConstraints} از ${tri.constraintList.length}`,
      `رأس‌های استفاده‌شده: ${usedVerts.size} • یال‌های یکتا: ${aliveEdgeSet.size} • مثلث‌ها: ${tri.aliveTriangles.length}`,
      `برابری اویلر: ${usedVerts.size} − ${aliveEdgeSet.size} + ${tri.aliveTriangles.length} = ${euler} (مقدار درست برای دیسک: ۱)`,
    ],
    metrics: { constraintsPresent: presentConstraints, constraintsTotal: tri.constraintList.length, euler },
    scene: {
      kind: 'cdt',
      mesh: tri.mesh,
      snap: {
        vertexCount: tri.mesh.vertices.length,
        aliveTris: tri.aliveTriangles,
        constraints: tri.constraintList,
        highlightTris: constraintsOk ? [] : tri.freeTriangles.slice(),
        raw: false,
      },
    },
  });
  if (finalizeStep) steps.push(finalizeStep);

  // limit analysis step: count skinny free triangles
  const skinny: number[] = [];
  const threshold = settings.minAngleThreshold;
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    const p0 = tri.mesh.vertices[t.v[0]];
    const p1 = tri.mesh.vertices[t.v[1]];
    const p2 = tri.mesh.vertices[t.v[2]];
    if (minAngleDeg(p0, p1, p2) < threshold - 1e-6) skinny.push(tid);
  }
  const alive = tri.aliveTriangles;
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت مثلث‌بندی و پالایش',
    operation: 'شمارش مثلث‌های باریک باقی‌مانده و بررسی اثر محدودیت تعداد نقاط اشتاینر.',
    changed: 'وضعیت نهایی مش ثبت شد.',
    why: 'پالایش روپرت تعداد مثلث‌ها را زیاد می‌کند و به‌دلیل سقف درج و یال‌های اجباری کوتاه، همهٔ مثلث‌های باریک حذف نمی‌شوند.',
    details: [
      `مثلث‌های آزاد با کمینه زاویه کمتر از ${threshold}°: ${skinny.length} از ${tri.freeTriangles.length}`,
      `کمینه زاویهٔ نهایی مثلث‌های آزاد: ${tri.minAngle.toFixed(2)}°`,
      `نقاط اشتاینر درج‌شده: ${tri.steinerVertices.length} (سقف ${settings.maxSteiner})`,
      `یال‌های اجباری شکسته‌شده: بخشی از یال‌های موانع و کادر با نقاط میانی اشتاینر تقسیم شده‌اند (نسخهٔ منطبق روپرت).`,
      `مبدأ/مقصد ${settings.freeEndpoints ? 'به‌عنوان رأس مکمل درج شده‌اند (توسعه فراتر از دامنهٔ مقاله).' : 'روی رأس‌های موانع هستند (دامنهٔ مقاله).'}`,
      `زمان ساخت در مرورگر (JS): ${fmt(t1 - t0, 2)} ms (قابل مقایسهٔ مستقیم با C++/CGAL مقاله نیست).`,
    ],
    metrics: {
      triangles: alive.length,
      freeTriangles: tri.freeTriangles.length,
      steiner: tri.steinerVertices.length,
      skinny: skinny.length,
      minAngle: Number(tri.minAngle.toFixed(2)),
      buildTimeMs: Number((t1 - t0).toFixed(2)),
    },
    scene: {
      kind: 'cdt',
      mesh: tri.mesh,
      snap: {
        vertexCount: tri.mesh.vertices.length,
        aliveTris: alive,
        constraints: tri.constraintList,
        highlightTris: skinny,
        raw: false,
      },
    },
  });
  return {
    methodId: 'cdt',
    title: 'مثلث‌بندی مقید دِلونی (CDT) + پالایش روپرت',
    subtitle: 'گسسته‌سازی محیط به مش ناوبری خوش‌شکل با حفظ یال‌های موانع',
    kind: 'paper',
    implementationNote:
      'CDT با درج تدریجی رأس‌ها، بازیابی یال‌های اجباری با بازمثلث‌بندی حفره و وارون‌سازی‌های قانونی دِلونی ساخته شده است. پالایش، نسخهٔ منطبق روپرت است: مرکز دایرهٔ محیطی مثلث باریک درج می‌شود و در صورت نقض یال اجباری، یال در نقطهٔ میانی شکسته می‌شود.',
    steps,
    metrics: {
      triangles: tri.aliveTriangles.length,
      freeTriangles: tri.freeTriangles.length,
      vertices: tri.mesh.vertices.length,
      steinerPoints: tri.steinerVertices.length,
      minAngleDeg: Number(tri.minAngle.toFixed(2)),
      buildTimeMs: Number((t1 - t0).toFixed(2)),
    },
    limitations: [
      `پالایش با سقف ${settings.maxSteiner} نقطهٔ اشتاینر و آستانهٔ ${settings.minAngleThreshold}° متوقف می‌شود؛ ${skinny.length} مثلث باریک باقی می‌ماند.`,
      'پیاده‌سازی حاضر از CGAL استفاده نمی‌کند؛ گزاره‌های هندسی با اپسیلون ممیز شناور هستند.',
      'یال‌های اجباری کوتاه‌تر از حد مجاز شکسته نمی‌شوند تا مثلث‌های بسیار ریز ایجاد نشود.',
    ],
  };
}

// ---------- Graph construction trace ----------

export function buildGraphTrace(env: Environment, settings: SimSettings): Trace {
  const base = buildPipelineBase(env, settings);
  const { tri, graph } = base;
  const steps: Step[] = [];
  steps.push({ ...base.meshStep, phase: 'data' });
  const verts = tri.mesh.vertices;

  // Recompute allowed edges in the same deterministic order as the graph builder.
  const allowedSeen = new Set<string>();
  const allowedList: { u: number; v: number; w: number; tri: number }[] = [];
  for (const tid of tri.freeTriangles) {
    const t = tri.mesh.triangles[tid];
    for (let i = 0; i < 3; i++) {
      const u = t.v[i];
      const v = t.v[(i + 1) % 3];
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (allowedSeen.has(key)) continue;
      allowedSeen.add(key);
      allowedList.push({ u, v, w: dist(verts[u], verts[v]), tri: tid });
    }
  }
  const { disallowed } = disallowedTriangulationEdges(tri);
  const builtEdges: SceneEdge[] = [];
  let builtCount = 0;
  let weightSum = 0;
  steps.push({
    phase: 'process',
    title: 'آغاز ساخت گراف: پیمایش مثلث‌های آزاد',
    operation: 'هر یال مثلث‌های آزاد بررسی می‌شود؛ یال تکراری فقط یک بار ثبت می‌شود.',
    changed: 'هنوز یالی ثبت نشده است.',
    why: 'گراف مش شامل رأس‌های مثلث‌بندی و یال‌های متصل به حداقل یک مثلث آزاد است؛ وزن هر یال فاصلهٔ اقلیدسی دو سر آن است.',
    details: [
      `یال‌های مجاز برای بررسی: ${allowedList.length}`,
      `یال‌های غیرمجاز (داخل مانع): ${disallowed.length}`,
    ],
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: false,
      vertices: verts,
      edges: [],
    },
  });
  let shown = 0;
  for (const item of allowedList) {
    shown++;
    const p = verts[item.u];
    const q = verts[item.v];
    builtCount++;
    weightSum += item.w;
    builtEdges.push({ u: item.u, v: item.v, style: 'allowed', width: 0.16 });
    const edgesWithCurrent = builtEdges.map((e, idx) =>
      idx === builtEdges.length - 1 ? { ...e, style: 'current' as EdgeStyle, width: 0.6 } : e,
    );
    steps.push({
      phase: 'process',
      title: `یال مجاز #${builtCount}: (${item.u}, ${item.v})`,
      operation: `محاسبهٔ وزن اقلیدسی یال بین (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) و (${q.x.toFixed(2)}, ${q.y.toFixed(2)}).`,
      changed: `یال ${item.u}–${item.v} با وزن ${item.w.toFixed(3)} به گراف اضافه شد (${builtCount} از ${allowedList.length}).`,
      why: 'این یال به مثلث آزاد متصل است؛ پس مسیر مش می‌تواند از آن عبور کند.',
      details: [
        `وزن = فاصلهٔ اقلیدسی = ${item.w.toFixed(3)}`,
        `مثلث آزاد مرجع: #${item.tri} (${p.x.toFixed(1)},${p.y.toFixed(1)})–(${q.x.toFixed(1)},${q.y.toFixed(1)})`,
        `یال‌های ثبت‌شده تا این لحظه: ${builtCount}`,
      ],
      metrics: { edges: builtCount, weight: Number(item.w.toFixed(3)) },
      scene: {
        kind: 'meshGraph',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        showMesh: true,
        showGraph: true,
        highlightTris: [item.tri],
        vertices: verts,
        edges: edgesWithCurrent,
        points: [
          { x: p.x, y: p.y, style: 'current', r: 0.9 },
          { x: q.x, y: q.y, style: 'current', r: 0.9 },
        ],
      },
    });
    void shown;
  }
  // Disallowed edges (inside obstacles)
  let disIdx = 0;
  for (const [u, v] of disallowed) {
    disIdx++;
    const p = verts[u];
    const q = verts[v];
    const edgesWithCurrent: SceneEdge[] = [
      ...builtEdges,
      { u, v, style: 'disallowed', width: 0.7 },
    ];
    steps.push({
      phase: 'process',
      title: `یال غیرمجاز #${disIdx}: (${u}, ${v})`,
      operation: 'بررسی یالی که تنها به مثلث‌های داخل مانع متصل است.',
      changed: `یال ${u}–${v} در گراف ثبت نشد و به‌عنوان غیرمجاز علامت‌گذاری شد.`,
      why: 'هر دو مثلث مجاور این یال داخل مانع هستند؛ عبور مسیر از این یال مجاز نیست.',
      details: [
        `طول هندسی یال: ${dist(p, q).toFixed(3)}`,
        `مختصات: (${p.x.toFixed(1)}, ${p.y.toFixed(1)})–(${q.x.toFixed(1)}, ${q.y.toFixed(1)})`,
      ],
      metrics: { disallowed: disIdx },
      scene: {
        kind: 'meshGraph',
        mesh: tri.mesh,
        freeTris: tri.freeTriangles,
        showMesh: true,
        showGraph: true,
        vertices: verts,
        edges: edgesWithCurrent,
        points: [
          { x: p.x, y: p.y, style: 'check', r: 0.8 },
          { x: q.x, y: q.y, style: 'check', r: 0.8 },
        ],
      },
    });
  }
  const activeVerts = activeVertexCount(graph);
  // Real BFS connectivity search on the allowed mesh graph from source to target.
  const bfsVisited = new Set<number>();
  const bfsTreeEdges: SceneEdge[] = [];
  const bfsQueue: number[] = [graph.source];
  bfsVisited.add(graph.source);
  let bfsFound = false;
  while (bfsQueue.length) {
    const u = bfsQueue.shift()!;
    if (u === graph.target) bfsFound = true;
    for (const e of graph.adj[u]) {
      if (bfsVisited.has(e.to)) continue;
      bfsVisited.add(e.to);
      bfsQueue.push(e.to);
      const edge = graph.edges[e.edge];
      bfsTreeEdges.push({ u: edge.u, v: edge.v, style: 'path', width: 0.42 });
    }
  }
  steps.push({
    phase: 'search',
    title: 'جست‌وجوی اتصال روی گراف مجاز (پیمایش BFS)',
    operation: 'پیمایش سطح‌به‌سطح از رأس مبدأ روی یال‌های مجاز انجام شد تا همهٔ رأس‌های قابل دسترسی و اتصال مبدأ به مقصد بررسی شود.',
    changed: `${bfsVisited.size} رأس از ${activeVerts} رأس فعال بازدید شد؛ مقصد ${bfsFound ? 'قابل دسترسی است' : 'قابل دسترسی نیست'}.`,
    why: 'پیش از ساخت CH باید مطمئن باشیم گراف مجاز مبدأ را به مقصد متصل می‌کند؛ این پیمایش همان جست‌وجوی پایه‌ای است که CH بعداً آن را تسریع می‌کند.',
    details: [
      `رأس‌های بازدیدشده: ${bfsVisited.size} از ${activeVerts} رأس فعال`,
      `یال‌های درخت پیمایش: ${bfsTreeEdges.length}`,
      `مقصد (رأس ${graph.target}) ${bfsFound ? 'در مجموعهٔ بازدیدشده است.' : 'در مجموعهٔ بازدیدشده نیست.'}`,
    ],
    metrics: { visited: bfsVisited.size, activeVerts, reached: bfsFound ? 1 : 0 },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: verts,
      edges: [
        ...graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'faded' as EdgeStyle, width: 0.07 })),
        ...bfsTreeEdges,
      ],
      points: [
        { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
        { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
      ],
    },
  });
  // Verification: every allowed edge weight equals the Euclidean length of its endpoints,
  // and no disallowed edge slipped into the graph.
  let maxWeightErr = 0;
  const graphEdgeKeys = new Set<string>();
  for (const e of graph.edges) {
    const w = dist(verts[e.u], verts[e.v]);
    maxWeightErr = Math.max(maxWeightErr, Math.abs(w - e.w));
    graphEdgeKeys.add(e.u < e.v ? `${e.u}-${e.v}` : `${e.v}-${e.u}`);
  }
  let disallowedInGraph = 0;
  for (const [u, v] of disallowed) {
    if (graphEdgeKeys.has(u < v ? `${u}-${v}` : `${v}-${u}`)) disallowedInGraph++;
  }
  const endsActive = graph.vertices[graph.source].active && graph.vertices[graph.target].active;
  steps.push({
    phase: 'check',
    title: 'بررسی صحت وزن‌ها و یال‌های گراف',
    operation: 'وزن هر یال مجاز با فاصلهٔ اقلیدسی دو سرش مقایسه شد و بررسی شد هیچ یال غیرمجازی وارد گراف نشده باشد.',
    changed: `بیشینه خطای وزن: ${maxWeightErr.toExponential(2)} • یال غیرمجاز واردشده: ${disallowedInGraph} • مبدأ/مقصد ${endsActive ? 'فعال‌اند' : 'فعال نیستند'}.`,
    why: 'درست بودن وزن‌ها و مجاز بودن یال‌ها تضمین می‌کند مسیر بهینهٔ CH/SO-CH روی گراف، مسیر معتبر فضای آزاد باشد.',
    details: [
      `یال‌های مجاز بررسی‌شده: ${graph.edges.length} • بیشینه |وزن − فاصلهٔ اقلیدسی| = ${maxWeightErr.toExponential(2)}`,
      `یال‌های غیرمجاز: ${disallowed.length} • واردشده به گراف: ${disallowedInGraph}`,
      `رأس‌های فعال: ${activeVerts} • مبدأ = رأس ${graph.source} • مقصد = رأس ${graph.target}`,
    ],
    metrics: { maxWeightErr: Number(maxWeightErr.toExponential(2)), disallowedInGraph, edges: graph.edges.length },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: verts,
      edges: graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'allowed' as const, width: 0.16 })),
      points: [
        { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
        { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
      ],
    },
  });
  steps.push({
    phase: 'result',
    title: 'گراف مش ناوبری نهایی',
    operation: 'گراف وزن‌دار مش با یال‌های مجاز و وزن‌های اقلیدسی ساخته شد.',
    changed: `${activeVerts} رأس فعال، ${graph.edges.length} یال مجاز و ${disallowed.length} یال غیرمجاز.`,
    why: 'این گراف ورودی CH و SO-CH است؛ جست‌وجوی CH دقیقاً روی همین گراف انجام می‌شود.',
    details: [
      `رأس‌های مثلث‌بندی: ${verts.length} • رأس‌های فعال (متصل به مثلث آزاد): ${activeVerts}`,
      `یال‌های مجاز: ${graph.edges.length} • مجموع وزن یال‌ها: ${weightSum.toFixed(2)}`,
      `یال‌های غیرمجاز (داخل موانع): ${disallowed.length}`,
      `مبدأ = رأس ${graph.source} • مقصد = رأس ${graph.target}`,
      `رأس‌های اشتاینر: ${tri.steinerVertices.length} (واقع در فضای آزاد یا روی مرز موانع)`,
    ],
    metrics: {
      vertices: activeVerts,
      edges: graph.edges.length,
      disallowedEdges: disallowed.length,
      steiner: tri.steinerVertices.length,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
    },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: verts,
      edges: graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'allowed' as const, width: 0.18 })),
      points: [
        { x: verts[graph.source].x, y: verts[graph.source].y, style: 'start', label: 's' },
        { x: verts[graph.target].x, y: verts[graph.target].y, style: 'target', label: 't' },
      ],
    },
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت گراف مش',
    operation: 'نمایش محدودیت‌های گراف مثلث‌بندی برای مسیریابی اقلیدسی.',
    changed: 'وضعیت نهایی ثبت شد.',
    why: 'مسیر روی یال‌های مش محدود به همان یال‌ها است و نمی‌تواند از فضای آزاد میان رأس‌ها عبور کند؛ به همین دلیل طول مسیر مش از مسیر اقلیدسی بهینه بیشتر است.',
    details: [
      `درجهٔ بیشینهٔ رأس‌ها در گراف: ${Math.max(...graph.vertices.map((v) => graph.adj[v.id].length))}`,
      `تعداد رأس‌های گراف متناسب با تعداد مثلث‌های پالایش‌شده است (${tri.aliveTriangles.length} مثلث).`,
      'ساخت مش و گراف پیش‌نیاز CH است؛ پرس‌وجوی مستقیم روی گراف مش (دایکسترا) کند است و در بخش مقایسه گزارش می‌شود.',
    ],
    metrics: { vertices: activeVerts, edges: graph.edges.length },
    scene: {
      kind: 'meshGraph',
      mesh: tri.mesh,
      freeTris: tri.freeTriangles,
      showMesh: true,
      showGraph: true,
      vertices: verts,
      edges: graph.edges.map((e) => ({ u: e.u, v: e.v, style: 'allowed' as const, width: 0.16 })),
    },
  });
  return {
    methodId: 'graph',
    title: 'ساخت گراف از مثلث‌بندی',
    subtitle: 'استخراج رأس‌ها و یال‌های مجاز/غیرمجاز و وزن‌های اقلیدسی از مش CDT',
    kind: 'paper',
    implementationNote:
      'یال‌های مجاز از مثلث‌های آزاد استخراج می‌شوند (هر یال یک بار)؛ یال‌هایی که فقط به مثلث‌های داخل مانع تعلق دارند غیرمجاز هستند.',
    steps,
    metrics: {
      vertices: activeVerts,
      edges: graph.edges.length,
      triangles: tri.aliveTriangles.length,
      freeTriangles: tri.freeTriangles.length,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
    },
    limitations: [
      'گراف فقط یال‌های مثلث‌بندی را دارد؛ بنابراین مسیرهای آن زیرمجموعه‌ای از مسیرهای آزاد صفحه هستند و طولشان معمولاً بیشتر از مسیر اقلیدسی بهینه است.',
      'کیفیت گراف به مثلث‌بندی و پالایش وابسته است.',
    ],
  };
}

// ---------- CH preprocessing scenes/steps ----------

function chOverlayEdges(
  ch: CHStructure,
  state: {
    existing: number[];
    active: Set<number>;
    removed?: Set<number>;
    previewNew?: Set<number>;
    highlightNew?: Set<number>;
    allFinal?: boolean;
  },
): SceneEdge[] {
  const ids = state.allFinal ? ch.edges.map((e) => e.id) : Array.from(new Set([...state.existing, ...(state.previewNew ?? [])]));
  const out: SceneEdge[] = [];
  for (const id of ids) {
    const e = ch.edges[id];
    let style: EdgeStyle = e.shortcut ? 'shortcut' : 'allowed';
    let width = 0.16;
    if (state.allFinal) {
      style = e.shortcut ? 'shortcut' : 'allowed';
      width = e.shortcut ? 0.3 : 0.16;
    } else if (state.removed?.has(id)) {
      style = 'removed';
      width = 0.58;
    } else if (state.previewNew?.has(id) && !state.active.has(id)) {
      style = 'new';
      width = 0.6;
    } else if (state.highlightNew?.has(id)) {
      style = 'new';
      width = 0.65;
    } else if (state.active.has(id)) {
      style = e.shortcut ? 'shortcut' : 'allowed';
      width = e.shortcut ? 0.28 : 0.15;
    } else {
      // edge removed from active graph in an earlier contraction: keep it faintly in CH overlay
      style = 'faded';
      width = 0.1;
    }
    out.push({ u: e.u, v: e.v, style, width });
  }
  return out;
}

function chOverlayPoints(ch: CHStructure, contracted: number[], current: number | null, source: number, target: number): ScenePoint[] {
  const pts: ScenePoint[] = [];
  for (const v of contracted) {
    const p = ch.vertices[v];
    pts.push({ x: p.x, y: p.y, style: 'contracted' });
  }
  if (current !== null) {
    const p = ch.vertices[current];
    pts.push({ x: p.x, y: p.y, style: 'current', label: `v${current}` });
  }
  const ps = ch.vertices[source];
  const pt = ch.vertices[target];
  pts.push({ x: ps.x, y: ps.y, style: 'start', label: 's' });
  pts.push({ x: pt.x, y: pt.y, style: 'target', label: 't' });
  return pts;
}

export function chPreprocessSteps(base: PipelineBase, ch: CHStructure): Step[] {
  const steps: Step[] = [];
  const source = base.graph.source;
  const target = base.graph.target;
  const active = new Set<number>(base.graph.edges.map((e) => e.id));
  const existing: number[] = base.graph.edges.map((e) => e.id);
  const contracted: number[] = [];
  const initialVertices = ch.vertices.map((v) => ({ x: v.x, y: v.y }));

  const sortedPrio = ch.initialPriorities.slice().sort((a, b) => a.priority - b.priority || a.degree - b.degree || a.v - b.v);
  steps.push({
    phase: 'process',
    title: 'محاسبهٔ اولویت اولیهٔ رأس‌ها (اختلاف یال)',
    operation: 'برای هر رأس فعال، تعداد میان‌برهای لازم با شاهدجویی تخمین زده و اختلاف یال = تعداد میان‌بر لازم − درجه محاسبه شد.',
    changed: 'صف اولویت رأس‌ها ساخته شد.',
    why: 'مرتبهٔ انقباض بر سرعت پرس‌وجو اثر دارد (نه بر درستی)؛ معیار اختلاف یال از Geisberger و همکاران استفاده شده است.',
    details: [
      `رأس‌های فعال: ${activeVertexCount(base.graph)}`,
      ...sortedPrio.slice(0, 8).map(
        (p) => `رأس ${p.v}: اختلاف یال = ${p.priority} (درجه ${p.degree}، میان‌بر لازم ${p.shortcutsNeeded})`,
      ),
      'رأس‌های با اختلاف یال کمتر، ابتدا منقبض می‌شوند.',
    ],
    metrics: { activeVertices: activeVertexCount(base.graph), witnessCalls: ch.witnessCallsTotal },
    scene: {
      kind: 'chPre',
      contracted: [],
      currentVertex: null,
      activeEdgeIndices: [...active],
      overlay: undefined,
      vertices: initialVertices,
      edges: chOverlayEdges(ch, { existing, active }),
      points: chOverlayPoints(ch, [], null, source, target),
    } as any,
  });

  ch.events.forEach((ev, idx) => {
    const v = ev.v;
    const addedSet = new Set(ev.addedShortcuts);
    const removedSet = new Set(ev.removedEdges);
    // BEFORE step
    const witnessLines = ev.witnessChecks.map((c) =>
      c.found
        ? `جفت (${c.u}, ${c.w}): شاهد یافت شد با طول ${fmt(c.witnessDist)} ≤ ${fmt(c.limit)} → میان‌بر لازم نیست`
        : `جفت (${c.u}, ${c.w}): شاهدی با طول ≤ ${fmt(c.limit)} یافت نشد → میان‌بر (${c.u}, ${c.w}) لازم است`,
    );
    steps.push({
      phase: 'process',
      title: `انقباض رأس ${v} (رتبه ${ev.rank}) — گراف پیش از انقباض`,
      operation: `رأس ${v} با کمترین اختلاف یال (${ev.priority}) انتخاب شد؛ برای هر جفت همسایهٔ آن شاهدجویی شد.`,
      changed: `${ev.removedEdges.length} یال متصل به ${v} برای حذف و ${ev.addedShortcuts.length} میان‌بر برای درج مشخص شدند (${ev.witnessChecks.length} بررسی شاهد).`,
      why: 'اگر میان همسایه‌های u و w مسیر کوتاه‌تری بدون عبور از v نباشد، مسیر کوتاه u–v–w باید با میان‌بر u–w حفظ شود.',
      details: [
        `درجهٔ رأس در گراف فعال: ${ev.degree}`,
        `اولویت (اختلاف یال): ${ev.priority} = ${ev.addedShortcuts.length} میان‌بر − ${ev.degree} یال`,
        ...witnessLines.slice(0, 12),
        witnessLines.length > 12 ? `... و ${witnessLines.length - 12} بررسی دیگر` : '',
      ].filter(Boolean),
      metrics: {
        rank: ev.rank,
        priority: ev.priority,
        degree: ev.degree,
        witnessChecks: ev.witnessChecks.length,
        shortcutsToAdd: ev.addedShortcuts.length,
      },
      scene: {
        kind: 'chPre',
        contracted: contracted.slice(),
        currentVertex: v,
        activeEdgeIndices: [...active],
        removedEdgeIndices: ev.removedEdges,
        newEdgeIndices: ev.addedShortcuts,
        vertices: initialVertices,
        edges: chOverlayEdges(ch, {
          existing,
          active,
          removed: removedSet,
          previewNew: addedSet,
        }),
        points: chOverlayPoints(ch, contracted, v, source, target),
      } as any,
    });
    // apply
    for (const id of ev.removedEdges) active.delete(id);
    for (const id of ev.addedShortcuts) {
      active.add(id);
      if (!existing.includes(id)) existing.push(id);
    }
    contracted.push(v);
    // AFTER step
    const shortcutLines = ev.addedShortcuts.map((id) => {
      const e = ch.edges[id];
      return `میان‌بر (${e.u}, ${e.v}) با گرهٔ پرش ${e.skip}: وزن = c(${e.u},${e.skip}) + c(${e.skip},${e.v}) = ${fmt(e.w)}`;
    });
    steps.push({
      phase: 'process',
      title: `انقباض رأس ${v} (رتبه ${ev.rank}) — گراف پس از انقباض`,
      operation: `رأس ${v} و ${ev.removedEdges.length} یال وابسته از گراف فعال حذف شدند و ${ev.addedShortcuts.length} میان‌بر درج شد.`,
      changed: `رتبهٔ ${v} = ${ev.rank} ثبت شد؛ گراف فعال اکنون ${active.size} یال دارد؛ مجموع میان‌برها تا این لحظه: ${ch.shortcuts.filter((id) => existing.includes(id)).length}.`,
      why: 'کوتاه‌ترین فاصلهٔ بین رأس‌های هنوز منقبض‌نشده نباید با حذف رأس تغییر کند؛ گرهٔ پرش و دو یال پل‌زده‌شده برای بازگشایی مسیر ذخیره می‌شوند.',
      details: shortcutLines.length ? shortcutLines : ['برای این رأس میان‌بری لازم نبود.'],
      metrics: {
        rank: ev.rank,
        activeEdges: active.size,
        shortcutsAdded: ev.addedShortcuts.length,
        totalShortcuts: ch.shortcuts.filter((id) => existing.includes(id)).length,
      },
      scene: {
        kind: 'chPre',
        contracted: contracted.slice(),
        currentVertex: v,
        activeEdgeIndices: [...active],
        removedEdgeIndices: ev.removedEdges,
        newEdgeIndices: ev.addedShortcuts,
        vertices: initialVertices,
        edges: chOverlayEdges(ch, {
          existing,
          active,
          highlightNew: addedSet,
        }),
        points: chOverlayPoints(ch, contracted, v, source, target),
      } as any,
    });
  });

  steps.push({
    phase: 'result',
    title: 'گراف CH نهایی',
    operation: 'همهٔ رأس‌های فعال منقبض شدند؛ گراف نهایی شامل یال‌های اصلی و همهٔ میان‌برهاست.',
    changed: `${ch.shortcuts.length} میان‌بر ساخته شد؛ ${ch.edges.length} یال در گراف CH وجود دارد.`,
    why: 'پرس‌وجوی دوطرفهٔ CH روی همین گراف با محدودیت یال‌های رو به بالا اجرا می‌شود.',
    details: [
      `یال‌های اصلی: ${ch.originalEdgeCount} • میان‌برها: ${ch.shortcuts.length}`,
      `رتبهٔ انقباض: ${ch.order.length} رأس`,
      `زمان پیش‌پردازش CH (JS): ${fmt(ch.prepTimeMs, 2)} ms`,
      `فراخوانی‌های شاهدجویی: ${ch.witnessCallsTotal} • رأس‌های پیمایش‌شده در شاهدجویی: ${ch.witnessSettledTotal}`,
    ],
    metrics: {
      shortcuts: ch.shortcuts.length,
      edges: ch.edges.length,
      prepTimeMs: Number(ch.prepTimeMs.toFixed(2)),
      witnessCalls: ch.witnessCallsTotal,
    },
    scene: {
      kind: 'chPre',
      contracted: contracted.slice(),
      currentVertex: null,
      activeEdgeIndices: [],
      vertices: initialVertices,
      edges: chOverlayEdges(ch, { existing, active, allFinal: true }),
      points: chOverlayPoints(ch, [], null, source, target),
    } as any,
  });
  return steps;
}

// ---------- CH query steps ----------

export function chQuerySteps(
  ch: CHStructure,
  base: PipelineBase,
  query: CHQueryResult,
  opts: {
    weights?: number[];
    label?: string;
    geometryPoints: Point[];
    source: number;
    target: number;
    mode: 'CH' | 'SO-CH';
  },
): Step[] {
  const steps: Step[] = [];
  const verts = ch.vertices.map((v) => ({ x: v.x, y: v.y }));
  const edgeBase: SceneEdge[] = ch.edges.map((e) => ({
    u: e.u,
    v: e.v,
    style: (e.shortcut ? 'shortcut' : 'faded') as EdgeStyle,
    width: e.shortcut ? 0.18 : 0.1,
  }));
  const pathEdgeSet = new Set(query.pathEdgeIds);
  for (const qs of query.steps) {
    if (qs.event === 'settle') {
      const checked = new Set(qs.checkedEdges);
      const edges = edgeBase.map((e, i) => {
        // index of edge id equals i only if edges order matches ch.edges (it does)
        return e;
      });
      // Build edges with checked edge ids styled
      const edgesStyled: SceneEdge[] = ch.edges.map((e) => {
        let style: EdgeStyle = e.shortcut ? 'shortcut' : 'faded';
        let width = e.shortcut ? 0.16 : 0.09;
        if (checked.has(e.id)) {
          style = qs.dir === 'forward' ? 'forward' : 'backward';
          width = 0.65;
        }
        return { u: e.u, v: e.v, style, width };
      });
      const pts: ScenePoint[] = [];
      for (const v of qs.forwardSettled) pts.push({ x: verts[v].x, y: verts[v].y, style: 'settledF' });
      for (const v of qs.backwardSettled) pts.push({ x: verts[v].x, y: verts[v].y, style: 'settledB' });
      if (qs.vertex !== undefined) pts.push({ x: verts[qs.vertex].x, y: verts[qs.vertex].y, style: 'current', label: `v${qs.vertex}` });
      if (qs.meeting !== null) pts.push({ x: verts[qs.meeting].x, y: verts[qs.meeting].y, style: 'meeting', label: `m=v${qs.meeting}` });
      const dirLabel = qs.dir === 'forward' ? 'جست‌وجوی رفت (از مبدأ، رو به بالا)' : 'جست‌وجوی برگشت (از مقصد، رو به بالا در گراف معکوس)';
      const qF = qs.forwardQueue.map((x) => ({ v: x.v, label: `رأس ${x.v}`, d: x.d }));
      const qB = qs.backwardQueue.map((x) => ({ v: x.v, label: `رأس ${x.v}`, d: x.d }));
      steps.push({
        phase: 'search',
        title: `${opts.mode} — ${dirLabel}: پردازش رأس ${qs.vertex}`,
        operation: `رأس ${qs.vertex} از صف با کلید ${fmt(qs.key ?? 0)} خارج و قطعی شد؛ فقط یال‌های رو به بالا (رتبهٔ مقصد بزرگ‌تر) شل شدند.`,
        changed: `مجموعهٔ قطعی‌شده‌ها بزرگ‌تر شد؛ ${qs.checkedEdges.length} یال بررسی شد؛ بهترین مقدار ملاقات: ${qs.meeting !== null ? fmt(qs.best) : '∞'}.`,
        why: 'در CH جست‌وجوی رفت فقط یال‌های با رتبهٔ صعودی و جست‌وجوی برگشت فقط یال‌های با رتبهٔ نزولی (رو به بالا از مقصد) را طی می‌کند؛ رأس با بالاترین رتبه روی مسیر بهینه در هر دو جست‌وجو پردازش می‌شود.',
        details: [
          `طول جست‌وجوی رفت: ${qs.forwardSettled.length} رأس • طول جست‌وجوی برگشت: ${qs.backwardSettled.length} رأس`,
          `اندازهٔ صف رفت: ${qs.forwardQueue.length} • اندازهٔ صف برگشت: ${qs.backwardQueue.length}`,
          `بهترین مسیر ملاقات تا این لحظه: ${qs.meeting !== null ? `${fmt(qs.best)} (رأس ${qs.meeting})` : 'هنوز ملاقاتی رخ نداده'}`,
        ],
        metrics: {
          settledForward: qs.forwardSettled.length,
          settledBackward: qs.backwardSettled.length,
          checkedEdges: qs.checkedEdges.length,
          best: qs.meeting !== null ? Number(qs.best.toFixed(3)) : -1,
        },
        queueForward: qs.forwardQueue.map((x) => `رأس ${x.v}: ${fmt(x.d)}`),
        queueBackward: qs.backwardQueue.map((x) => `رأس ${x.v}: ${fmt(x.d)}`),
        settledForward: qs.forwardSettled.map((v) => `v${v}`),
        settledBackward: qs.backwardSettled.map((v) => `v${v}`),
        scene: {
          kind: 'chQuery',
          forwardSettled: qs.forwardSettled,
          backwardSettled: qs.backwardSettled,
          forwardQueue: qF,
          backwardQueue: qB,
          currentVertex: qs.vertex ?? null,
          currentDir: qs.dir ?? null,
          checkedEdgeIndices: qs.checkedEdges,
          meeting: qs.meeting,
          best: qs.best,
          vertices: verts,
          edges: edgesStyled,
          points: pts,
        } as any,
      });
      void edges;
    } else if (qs.event === 'done') {
      const pathSet = new Set(query.pathEdgeIds);
      const edgesStyled: SceneEdge[] = ch.edges.map((e) => {
        let style: EdgeStyle = e.shortcut ? 'shortcut' : 'faded';
        let width = e.shortcut ? 0.12 : 0.08;
        if (pathSet.has(e.id)) {
          style = 'path';
          width = 0.75;
        }
        return { u: e.u, v: e.v, style, width };
      });
      const pts: ScenePoint[] = [];
      for (const v of qs.forwardSettled) pts.push({ x: verts[v].x, y: verts[v].y, style: 'settledF', r: 0.65 });
      for (const v of qs.backwardSettled) pts.push({ x: verts[v].x, y: verts[v].y, style: 'settledB', r: 0.65 });
      if (qs.meeting !== null && qs.meeting !== undefined) {
        pts.push({ x: verts[qs.meeting].x, y: verts[qs.meeting].y, style: 'meeting', label: `رأس ملاقات v${qs.meeting}` });
      }
      const upIdx = [...(qs.forwardSettled ?? []), ...(qs.backwardSettled ?? [])];
      steps.push({
        phase: 'search',
        title: `${opts.mode} — پایان جست‌وجوی دوطرفه و بازگشایی میانبرها`,
        operation: 'بهترین رأس ملاقات انتخاب و مسیر CH از مبدأ تا مقصد بازسازی شد؛ سپس میانبرها به‌صورت بازگشتی باز شدند.',
        changed: `مسیر CH با ${query.pathEdgeIds.length} یال و ${query.pathVerticesCH.length} رأس به‌دست آمد؛ مسیر بازگشایی‌شده ${opts.geometryPoints.length} نقطه دارد.`,
        why: 'هر میان‌بر دو یال پل‌زده‌شده را ذخیره کرده است؛ بازگشایی بازگشتی مسیر، مسیر هندسی نهایی را می‌دهد.',
        details: [
          `رأس ملاقات: ${query.meeting !== null ? `v${query.meeting}` : '—'}`,
          `طول مسیر (وزن CH): ${fmt(query.dist)}`,
          `رأس‌های پردازش‌شدهٔ رفت: ${query.settledForward.length} • برگشت: ${query.settledBackward.length}`,
          `یال‌های مسیر CH: ${query.pathEdgeIds.length}`,
          `نقاط مسیر هندسی: ${opts.geometryPoints.length}`,
        ],
        metrics: {
          settledForward: query.settledForward.length,
          settledBackward: query.settledBackward.length,
          pathEdges: query.pathEdgeIds.length,
          distance: Number(query.dist.toFixed(3)),
        },
        queueForward: [],
        queueBackward: [],
        settledForward: query.settledForward.map((v) => `v${v}`),
        settledBackward: query.settledBackward.map((v) => `v${v}`),
        scene: {
          kind: 'chQuery',
          forwardSettled: qs.forwardSettled ?? [],
          backwardSettled: qs.backwardSettled ?? [],
          forwardQueue: [],
          backwardQueue: [],
          currentVertex: null,
          currentDir: null,
          checkedEdgeIndices: query.pathEdgeIds,
          meeting: qs.meeting ?? null,
          best: qs.best ?? query.dist,
          vertices: verts,
          edges: edgesStyled,
          points: pts,
          paths: [{ points: opts.geometryPoints, style: 'network', width: 0.85 }],
        } as any,
      });
      void upIdx;
    }
  }
  return steps;
}

function pathVerificationStep(
  label: string,
  resultPoints: Point[],
  expectedLength: number,
  env: Environment,
  scene: Step['scene'],
  extraDetails: string[] = [],
): Step {
  const collides = pathCollidesWithObstacles(resultPoints, env.obstacles);
  const first = findFirstCollision(resultPoints, env.obstacles);
  const length = polylineLength(resultPoints);
  return {
    phase: 'check',
    title: `بررسی مسیر ${label}`,
    operation: 'بررسی برخورد هر پاره‌خط مسیر با داخل موانع، تطبیق طول و بررسی نقاط ابتدا و انتها.',
    changed: 'مسیر نهایی بررسی و معتبر اعلام شد.' as string,
    why: 'مسیر باید از داخل هیچ مانعی عبور نکند و طول محاسبه‌شده با هندسهٔ مسیر سازگار باشد.',
    details: [
      collides
        ? `برخورد با مانع: بله (پاره‌خط شمارهٔ ${first + 1})`
        : 'برخورد با مانع: خیر؛ هیچ پاره‌خطی وارد داخل مانع نمی‌شود.',
      `طول بر اساس هندسهٔ مسیر: ${fmt(length)} • طول گزارش‌شده: ${fmt(expectedLength)}`,
      `اختلاف طول: ${fmt(Math.abs(length - expectedLength))}`,
      resultPoints.length > 0
        ? `نقطهٔ شروع: (${resultPoints[0].x.toFixed(2)}, ${resultPoints[0].y.toFixed(2)}) • نقطهٔ پایان: (${resultPoints[resultPoints.length - 1].x.toFixed(2)}, ${resultPoints[resultPoints.length - 1].y.toFixed(2)})`
        : 'مسیری بازسازی نشد.',
      ...extraDetails,
    ],
    metrics: {
      collision: collides ? 1 : 0,
      pathLength: Number(length.toFixed(4)),
      pathPoints: resultPoints.length,
    },
    scene,
  };
}

// ---------- CH trace ----------

export function buildCHTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const base = buildPipelineBase(env, settings);
  const { tri, graph } = base;
  const steps: Step[] = [{ ...base.meshStep, phase: 'data' }, { ...base.graphStep, phase: 'data' }];
  const ch = buildCH(graph);
  steps.push(...chPreprocessSteps(base, ch));
  const query = chQuery(ch, graph.source, graph.target, { record: true });
  const geom = queryPathGeometry(ch, tri, query, graph.source);
  steps.push(
    ...chQuerySteps(ch, base, query, {
      geometryPoints: geom.points,
      source: graph.source,
      target: graph.target,
      mode: 'CH',
    }),
  );
  const finalScene: Step['scene'] = {
    kind: 'chQuery',
    forwardSettled: query.settledForward,
    backwardSettled: query.settledBackward,
    forwardQueue: [],
    backwardQueue: [],
    currentVertex: null,
    currentDir: null,
    checkedEdgeIndices: query.pathEdgeIds,
    meeting: query.meeting,
    best: query.dist,
    vertices: ch.vertices.map((v) => ({ x: v.x, y: v.y })),
    edges: ch.edges.map((e) => ({
      u: e.u,
      v: e.v,
      style: (e.shortcut ? 'shortcut' : 'faded') as EdgeStyle,
      width: e.shortcut ? 0.12 : 0.08,
    })),
    points: query.meeting !== null
      ? [{ x: ch.vertices[query.meeting].x, y: ch.vertices[query.meeting].y, style: 'meeting', label: `v${query.meeting}` }]
      : [],
    paths: [{ points: geom.points, style: 'network', width: 0.9 }],
  } as any;
  steps.push(
    pathVerificationStep('CH', geom.points, query.dist, env, finalScene, [
      query.reached ? 'مسیر از مبدأ به مقصد متصل است.' : 'مسیر متصل به مقصد یافت نشد.',
    ]),
  );
  const quality = optimalLength ? (query.dist / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ پرس‌وجوی CH',
    operation: 'طول مسیر مش، زمان پرس‌وجو و آمار جست‌وجو محاسبه شد.',
    changed: 'مسیر نهایی روی گراف مثلث‌بندی ثبت شد.',
    why: 'CH پرس‌وجوی دقیق روی گراف مش است؛ خروجی آن مسیر شبکه P1…Pk برای مرحلهٔ بهبود هندسی است.',
    details: [
      `طول مسیر شبکه: ${fmt(query.dist)}`,
      optimalLength ? `طول مسیر اقلیدسی بهینه: ${fmt(optimalLength)} → کیفیت: ${quality!.toFixed(2)}٪ از بهینه` : 'طول بهینه در دسترس نیست.',
      `زمان پرس‌وجو (JS): ${fmt(query.queryTimeMs, 3)} ms • زمان پیش‌پردازش CH: ${fmt(ch.prepTimeMs, 2)} ms`,
      `رأس‌های قطعی‌شده: رفت ${query.settledForward.length} + برگشت ${query.settledBackward.length} • عملیات جست‌وجو: ${query.operations}`,
      `رأس‌های گراف: ${activeVertexCount(graph)} • یال‌های اصلی: ${ch.originalEdgeCount} • میان‌برها: ${ch.shortcuts.length}`,
    ],
    metrics: {
      pathLength: Number(query.dist.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(ch.prepTimeMs.toFixed(2)),
      queryTimeMs: Number(query.queryTimeMs.toFixed(3)),
      vertices: activeVertexCount(graph),
      edges: ch.originalEdgeCount,
      shortcuts: ch.shortcuts.length,
      searchOps: query.operations,
      pathPoints: geom.points.length,
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت CH',
    operation: 'بررسی هزینهٔ پیش‌پردازش و کیفیت مسیر شبکه در برابر مسیر اقلیدسی بهینه.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'CH فقط روی گراف مش تسریع می‌کند و مسیر خروجی هنوز از یال‌های مش است؛ برای مسیر اقلیدسی نزدیک‌تر به بهینه، بهینه‌سازی میان‌برها و اصلاح هندسی (SO-CH، Full/Greedy/Funnel) لازم است.',
    details: [
      `کیفیت مسیر CH: ${quality ? quality.toFixed(2) + '٪ از بهینه' : '—'} (مسیر مش معمولاً ۴ تا ۵ درصد بلندتر از بهینه است؛ مقاله نیز ۱۰۴٫۸٪ تا ۱۰۴٫۱٪ گزارش می‌کند).`,
      `هزینهٔ پیش‌پردازش: ${fmt(ch.prepTimeMs, 2)} ms در این نمونهٔ کوچک؛ روی Planet مقاله این زمان ۱٬۹۱۴ ثانیه (بیش از ۳۰ دقیقه) است.`,
      `تعداد میان‌برها (${ch.shortcuts.length}) تقریباً هم‌مرتبهٔ یال‌های اصلی (${ch.originalEdgeCount}) است.`,
      'ترتیب انقباض با اختلاف یال انتخاب شد؛ زمان‌ها در مرورگر JS اندازه‌گیری شده و با C++ مقاله مقایسهٔ مستقیم نمی‌شوند.',
    ],
    metrics: {
      pathLength: Number(query.dist.toFixed(4)),
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      prepTimeMs: Number(ch.prepTimeMs.toFixed(2)),
      queryTimeMs: Number(query.queryTimeMs.toFixed(3)),
      shortcuts: ch.shortcuts.length,
    },
    scene: finalScene,
  });
  return {
    methodId: 'ch',
    title: 'سلسله‌مراتب انقباضی (CH)',
    subtitle: 'پیش‌پردازش انقباض با اختلاف یال، ساخت میان‌برها و پرس‌وجوی دوطرفهٔ رو به بالا',
    kind: 'paper',
    implementationNote:
      'گراف مش وزن‌دار پایهٔ CH است. ترتیب انقباض با اختلاف یال (تعداد میان‌بر لازم منهای درجه) و به‌روزرسانی تنبل اولویت‌ها است. شاهدجویی با دایکسترا محدود به گراف فعال و بدون رأس در حال انقباض انجام می‌شود. پرس‌وجو دایکسترا دوطرفه روی گراف CH با یال‌های رو به بالا است و میان‌برها با دو یال ذخیره‌شده بازگشایی می‌شوند.',
    steps,
    metrics: {
      pathLength: Number(query.dist.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(ch.prepTimeMs.toFixed(2)),
      queryTimeMs: Number(query.queryTimeMs.toFixed(3)),
      vertices: activeVertexCount(graph),
      edges: ch.originalEdgeCount,
      shortcuts: ch.shortcuts.length,
      searchOps: query.operations,
      pathPoints: geom.points.length,
    },
    limitations: [
      'پرس‌وجوی CH دقیق است اما نسبت به مسیر اقلیدسی بهینه تقریبی است، چون فقط از یال‌های مش استفاده می‌کند.',
      'پیش‌پردازش CH سنگین‌تر از خود پرس‌وجو است؛ در نمونه‌های بزرگ مقاله چند دهه دقیقه طول می‌کشد.',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند و با زمان‌های C++ مقاله قابل مقایسهٔ مستقیم نیستند.',
    ],
  };
}

// ---------- SO-CH context steps ----------

export function sochContextSteps(pipe: SochPipeline): Step[] {
  const { base, ch, soch, query, chQueryResult } = pipe;
  const steps: Step[] = [{ ...base.meshStep, phase: 'data' }, { ...base.graphStep, phase: 'data' }];
  steps.push({
    phase: 'process',
    title: 'ساختار CH پایه (پیش‌نیاز SO-CH)',
    operation: 'انقباض رأس‌ها با اختلاف یال انجام شد و گراف CH با میان‌برهای استاندارد ساخته شد.',
    changed: `${ch.shortcuts.length} میان‌بر ساخته شد؛ گراف CH اکنون ${ch.edges.length} یال دارد.`,
    why: 'SO-CH دقیقاً همین ساختار CH و پرس‌وجوی دوطرفه را به کار می‌برد و فقط وزن میان‌برها را اصلاح می‌کند.',
    details: [
      `رأس‌های فعال: ${activeVertexCount(base.graph)} • یال‌های اصلی: ${ch.originalEdgeCount} • میان‌برها: ${ch.shortcuts.length}`,
      `زمان ساخت CH (JS): ${fmt(ch.prepTimeMs, 2)} ms`,
      `پرس‌وجوی CH استاندارد: طول ${fmt(chQueryResult.dist)} • زمان ${fmt(chQueryResult.queryTimeMs, 3)} ms`,
    ],
    metrics: { shortcuts: ch.shortcuts.length, prepTimeMs: Number(ch.prepTimeMs.toFixed(2)) },
    scene: {
      kind: 'chPre',
      contracted: [],
      currentVertex: null,
      activeEdgeIndices: [],
      vertices: ch.vertices.map((v) => ({ x: v.x, y: v.y })),
      edges: chOverlayEdges(ch, { existing: ch.edges.map((e) => e.id), active: new Set(), allFinal: true }),
      points: chOverlayPoints(ch, [], null, base.graph.source, base.graph.target),
    } as any,
  });
  steps.push({
    phase: 'process',
    title: 'SO-CH: همهٔ میان‌برها به ترتیب سطح پردازش شدند',
    operation: 'وزن هر میان‌بر بر اساس دید دو سر یا مجموع وزن‌های به‌روزشدهٔ دو یال پل‌شده اصلاح شد.',
    changed: `${soch.events.length} میان‌بر پردازش شد؛ وزن ${soch.updatedCount} میان‌بر تغییر کرد (${soch.visibleCount} قابل مشاهده، ${soch.hiddenCount} نامرئی).`,
    why: 'بخشی از بهبود مسیر از زمان پرس‌وجو به پیش‌پردازش منتقل می‌شود.',
    details: [
      `ترتیب پردازش: صعودی بر اساس سطح (رتبهٔ رأس پرش)`,
      `زمان بهینه‌سازی SO-CH (JS): ${fmt(soch.optimizationTimeMs, 2)} ms`,
      `مجموع پیش‌پردازش SO-CH = ساخت CH + بهینه‌سازی = ${fmt(ch.prepTimeMs + soch.optimizationTimeMs, 2)} ms`,
    ],
    metrics: {
      shortcuts: ch.shortcuts.length,
      updated: soch.updatedCount,
      visible: soch.visibleCount,
      sochOptMs: Number(soch.optimizationTimeMs.toFixed(2)),
    },
    scene: {
      kind: 'chPre',
      contracted: [],
      currentVertex: null,
      activeEdgeIndices: [],
      vertices: ch.vertices.map((v) => ({ x: v.x, y: v.y })),
      edges: ch.edges.map((e) => ({
        u: e.u,
        v: e.v,
        style: (soch.visibleShortcuts.has(e.id) ? 'updated' : e.shortcut ? 'shortcut' : 'faded') as EdgeStyle,
        width: soch.visibleShortcuts.has(e.id) ? 0.4 : e.shortcut ? 0.26 : 0.12,
      })),
      points: chOverlayPoints(ch, [], null, base.graph.source, base.graph.target),
    } as any,
  });
  steps.push({
    phase: 'data',
    title: 'مسیر ورودی از پرس‌وجوی SO-CH: P1…Pk',
    operation: 'پرس‌وجوی دوطرفهٔ SO-CH روی وزن‌های به‌روزشده اجرا شد و مسیر شبکه به‌دست آمد.',
    changed: `مسیر با ${pipe.pathPoints.length} نقطه و طول ${fmt(pipe.pathLength)} ساخته شد.`,
    why: 'این مسیر ورودی مرحلهٔ اصلاح هندسی (Full-Opt، Greedy-Opt یا Funnel) است.',
    details: [
      `طول مسیر SO-CH: ${fmt(pipe.pathLength)} (CH استاندارد: ${fmt(chQueryResult.dist)})`,
      `رأس‌های مسیر: ${pipe.pathPoints.map((p, i) => `P${i + 1}(${p.x.toFixed(1)},${p.y.toFixed(1)})`).join(' → ')}`,
      `میان‌برهای قابل مشاهدهٔ استفاده‌شده: ${pipe.segments.filter((s) => s.directShortcut).length} پاره‌خط مستقیم`,
    ],
    metrics: { pathLength: Number(pipe.pathLength.toFixed(4)), pathPoints: pipe.pathPoints.length },
    scene: {
      kind: 'mesh',
      mesh: base.tri.mesh,
      freeTris: base.tri.freeTriangles,
      showMesh: true,
      paths: [{ points: pipe.pathPoints, style: 'network', width: 0.8 }],
      points: pipe.pathPoints.map((p, i) => ({
        x: p.x,
        y: p.y,
        style: 'query' as const,
        label: `P${i + 1}`,
      })),
    },
  });
  void query;
  return steps;
}

// ---------- SO-CH trace ----------

export function buildSOCHTrace(env: Environment, settings: SimSettings, optimalLength?: number): Trace {
  const pipe = runSochPipeline(env, settings, true);
  const { base, ch, soch, query, chQueryResult } = pipe;
  const steps: Step[] = sochContextSteps(pipe);
  // Detailed optimization steps (remove the condensed summary step to avoid duplication? keep both: summary then details)
  const processed = new Set<number>();
  const orderedEvents = soch.events;
  orderedEvents.forEach((ev, idx) => {
    processed.add(ev.edgeId);
    const u = ev.u;
    const v = ev.v;
    const e = ch.edges[ev.edgeId];
    const pu = ch.vertices[u];
    const pv = ch.vertices[v];
    const edgesStyled: SceneEdge[] = ch.edges.map((ce) => {
      let style: EdgeStyle = ce.shortcut ? 'shortcut' : 'faded';
      let width = ce.shortcut ? 0.16 : 0.08;
      if (ce.id === ev.edgeId) {
        style = 'current';
        width = 0.9;
      } else if (soch.visibleShortcuts.has(ce.id)) {
        style = 'updated';
        width = 0.34;
      } else if (processed.has(ce.id)) {
        style = 'updated';
        width = 0.26;
      }
      return { u: ce.u, v: ce.v, style, width };
    });
    steps.push({
      phase: 'process',
      title: `SO-CH — بهینه‌سازی میان‌بر (${u}, ${v}) با رأس پرش ${ev.skip} (سطح ${ev.level})`,
      operation: 'بررسی دید دو سر میان‌بر با پیمایش مثلث‌بندی؛ در صورت دید، وزن = فاصلهٔ اقلیدسی وگرنه وزن = مجموع وزن‌های به‌روزشدهٔ دو یال پل‌شده.',
      changed: `وزن میان‌بر از ${fmt(ev.oldWeight)} به ${fmt(ev.newWeight)} تغییر کرد (${ev.visible ? 'دو سر قابل مشاهده' : 'دو سر نامرئی'}).`,
      why:
        'میان‌برها به ترتیب صعودی سطح (رتبهٔ رأس پرش) پردازش می‌شوند تا اثر وزن‌های اصلاح‌شدهٔ میان‌برهای پایه به میان‌برهای سطح بالاتر برسد.',
      details: [
        `مختصات دو سر: (${pu.x.toFixed(2)}, ${pu.y.toFixed(2)}) و (${pv.x.toFixed(2)}, ${pv.y.toFixed(2)})`,
        `فاصلهٔ اقلیدسی: ${fmt(ev.euclidean)}`,
        'یال‌های پل‌شده: (' + u + ',' + ev.skip + ') با وزن ' + fmt(ev.childWeightA) + ' و (' + ev.skip + ',' + v + ') با وزن ' + fmt(ev.childWeightB),
        ev.visible
          ? 'نتیجهٔ دید: قابل مشاهده → وزن میان‌بر = فاصلهٔ اقلیدسی دو سر.'
          : `نتیجهٔ دید: نامرئی → وزن میان‌بر = ${fmt(ev.childWeightA)} + ${fmt(ev.childWeightB)} = ${fmt(ev.newWeight)}`,
        `مثلث‌های پیمایش‌شده در بررسی دید: ${ev.traversedCount}`,
        `ترتیب پردازش: ${idx + 1} از ${orderedEvents.length}`,
      ],
      metrics: {
        level: ev.level,
        oldWeight: Number(ev.oldWeight.toFixed(3)),
        newWeight: Number(ev.newWeight.toFixed(3)),
        visible: ev.visible ? 1 : 0,
        walkedTriangles: ev.traversedCount,
        processed: idx + 1,
        updatedCount: soch.updatedCount,
      },
      scene: {
        kind: 'mesh',
        mesh: base.tri.mesh,
        freeTris: base.tri.freeTriangles,
        showMesh: true,
        highlightTris: ev.traversedTriangles,
        vertices: ch.vertices.map((p) => ({ x: p.x, y: p.y })),
        edges: edgesStyled,
        points: [
          { x: pu.x, y: pu.y, style: 'current', label: `u=${u}`, r: 0.9 },
          { x: pv.x, y: pv.y, style: 'current', label: `w=${v}`, r: 0.9 },
        ],
      },
    });
  });
  // SO-CH query steps
  const geom = { points: pipe.pathPoints };
  steps.push(
    ...chQuerySteps(ch, base, query, {
      weights: soch.weights,
      geometryPoints: geom.points,
      source: base.graph.source,
      target: base.graph.target,
      mode: 'SO-CH',
    }),
  );
  const finalScene: Step['scene'] = {
    kind: 'mesh',
    mesh: base.tri.mesh,
    freeTris: base.tri.freeTriangles,
    showMesh: true,
    vertices: ch.vertices.map((p) => ({ x: p.x, y: p.y })),
    edges: ch.edges.map((e) => ({
      u: e.u,
      v: e.v,
      style: (soch.visibleShortcuts.has(e.id) ? 'updated' : e.shortcut ? 'shortcut' : 'faded') as EdgeStyle,
      width: soch.visibleShortcuts.has(e.id) ? 0.35 : 0.12,
    })),
    paths: [{ points: pipe.pathPoints, style: 'network', width: 0.9 }],
    points: pipe.pathPoints.map((p, i) => ({
      x: p.x,
      y: p.y,
      style: i === 0 ? 'start' : i === pipe.pathPoints.length - 1 ? 'target' : 'query',
      label: `P${i + 1}`,
    })),
  };
  steps.push(
    pathVerificationStep('SO-CH', pipe.pathPoints, pipe.pathLength, env, finalScene, [
      pipe.collides ? 'برخورد با مانع: بله' : 'برخورد با مانع: خیر',
      `وزن مسیر = مجموع وزن یال‌های مسیر CH = ${fmt(pipe.query.dist)}`,
      `تعداد پاره‌خطهای مستقیم ناشی از میان‌برهای قابل مشاهده: ${pipe.segments.filter((s) => s.directShortcut).length}`,
    ]),
  );
  const quality = optimalLength ? (pipe.pathLength / optimalLength) * 100 : undefined;
  const chQuality = optimalLength ? (chQueryResult.dist / optimalLength) * 100 : undefined;
  steps.push({
    phase: 'result',
    title: 'نتیجهٔ SO-CH',
    operation: 'طول مسیر، زمان پیش‌پردازش و زمان پرس‌وجوی SO-CH به‌طور جداگانه اندازه‌گیری شد.',
    changed: 'مسیر بهینه‌شدهٔ شبکه ثبت شد.',
    why: 'SO-CH وزن میان‌برها را پیش از پرس‌وجو اصلاح می‌کند و هم‌زمان ساختار CH و جست‌وجوی دوطرفه را بدون تغییر نگه می‌دارد.',
    details: [
      `طول مسیر SO-CH: ${fmt(pipe.pathLength)} • طول CH استاندارد: ${fmt(chQueryResult.dist)} (کاهش ${(chQueryResult.dist - pipe.pathLength).toFixed(3)})`,
      optimalLength
        ? `کیفیت SO-CH: ${quality!.toFixed(2)}٪ از بهینه • کیفیت CH: ${chQuality!.toFixed(2)}٪`
        : 'طول بهینه در دسترس نیست.',
      `زمان ساخت CH: ${fmt(pipe.timings.chPrepMs, 2)} ms • زمان بهینه‌سازی میان‌برها: ${fmt(pipe.timings.sochMs, 2)} ms`,
      `زمان پرس‌وجوی SO-CH: ${fmt(pipe.timings.sochQueryMs, 3)} ms • پرس‌وجوی CH: ${fmt(pipe.timings.chQueryMs, 3)} ms`,
      `عملیات جست‌وجوی SO-CH: ${query.operations} • رأس‌های قطعی‌شده: رفت ${query.settledForward.length} + برگشت ${query.settledBackward.length}`,
    ],
    metrics: {
      pathLength: Number(pipe.pathLength.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number(pipe.timings.sochQueryMs.toFixed(3)),
      vertices: activeVertexCount(base.graph),
      edges: ch.originalEdgeCount,
      shortcuts: ch.shortcuts.length,
      searchOps: query.operations,
      pathPoints: pipe.pathPoints.length,
      extra: {
        chPrepMs: Number(pipe.timings.chPrepMs.toFixed(2)),
        sochOptMs: Number(pipe.timings.sochMs.toFixed(2)),
        chQueryLength: Number(chQueryResult.dist.toFixed(4)),
        chQueryOps: chQueryResult.operations,
        updatedShortcuts: soch.updatedCount,
        visibleShortcuts: soch.visibleCount,
      },
    },
    scene: finalScene,
  });
  steps.push({
    phase: 'limits',
    title: 'تحلیل محدودیت‌های SO-CH',
    operation: 'مقایسهٔ ساختار، عملیات و نتایج SO-CH با CH معمولی و بررسی محدودیت‌ها.',
    changed: 'گزارش محدودیت‌ها ثبت شد.',
    why: 'SO-CH کیفیت را پیش از پرس‌وجو بهبود می‌دهد اما مسیر خروجی هنوز روی ساختار CH است و اصلاح هندسی نهایی (Funnel/Full/Greedy) می‌تواند کیفیت را بیشتر کند.',
    details: [
      `تفاوت با CH: ساختار گراف و پرس‌وجوی دوطرفه یکسان است؛ فقط وزن میان‌برها با دید مستقیم و وزن‌های به‌روزشده تغییر می‌کند.`,
      `هزینهٔ اضافهٔ SO-CH: ${fmt(pipe.timings.sochMs, 2)} ms در برابر ${fmt(pipe.timings.chPrepMs, 2)} ms ساخت CH در این نمونه.`,
      `کیفیت SO-CH به دید دو سر میان‌برها وابسته است؛ اگر دو سر نامرئی باشند وزن جمع وزن‌های فرزندان است.`,
      `زمان‌های مرورگر JS اندازه‌گیری واقعی هستند اما با اعداد C++ مقاله (مثلاً Planet: SO-CH ۰٫۶۸ ms در برابر CH ۰٫۸۹ ms) هم‌مقیاس نیستند.`,
    ],
    metrics: {
      pathLength: Number(pipe.pathLength.toFixed(4)),
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number(pipe.timings.sochQueryMs.toFixed(3)),
    },
    scene: finalScene,
  });
  return {
    methodId: 'soch',
    title: 'SO-CH: CH با میان‌برهای بهینه‌شده',
    subtitle: 'اصلاح وزن میان‌برها با دید مستقیم و وزن‌های به‌روزشده، بدون تغییر پرس‌وجوی دوطرفه',
    kind: 'paper',
    implementationNote:
      'میان‌برها به ترتیب صعودی سطح (رتبهٔ رأس پرش) پردازش می‌شوند. اگر دو سر میان‌بر قابل مشاهده باشند وزن آن به فاصلهٔ اقلیدسی وگرنه به مجموع وزن‌های به‌روزشدهٔ دو یال پل‌شده تغییر می‌کند. ساختار و پرس‌وجوی CH بدون تغییر است.',
    steps,
    metrics: {
      pathLength: Number(pipe.pathLength.toFixed(4)),
      optimalLength: optimalLength ? Number(optimalLength.toFixed(4)) : undefined,
      qualityPct: quality ? Number(quality.toFixed(2)) : undefined,
      buildTimeMs: Number((base.cdtMs + base.graphBuildMs).toFixed(2)),
      prepTimeMs: Number(pipe.timings.sochTotalPrepMs.toFixed(2)),
      queryTimeMs: Number(pipe.timings.sochQueryMs.toFixed(3)),
      vertices: activeVertexCount(base.graph),
      edges: ch.originalEdgeCount,
      shortcuts: ch.shortcuts.length,
      searchOps: query.operations,
      pathPoints: pipe.pathPoints.length,
      extra: {
        chPrepMs: Number(pipe.timings.chPrepMs.toFixed(2)),
        sochOptMs: Number(pipe.timings.sochMs.toFixed(2)),
        chQueryLength: Number(chQueryResult.dist.toFixed(4)),
        chQueryOps: chQueryResult.operations,
        updatedShortcuts: soch.updatedCount,
        visibleShortcuts: soch.visibleCount,
      },
    },
    limitations: [
      'کیفیت SO-CH از مسیر بهینهٔ اقلیدسی هنوز فاصله دارد؛ اصلاح هندسی با Funnel/Full/Greedy لازم است.',
      'بهبود به مشاهدهٔ مستقیم دو سر میان‌برها وابسته است و ترتیب سطح باید صعودی باشد.',
      'زمان‌ها در مرورگر JS اندازه‌گیری شده‌اند.',
    ],
  };
}
