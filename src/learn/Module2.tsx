import { useMemo, useState } from 'react';
import type { Point } from '../geometry/types';
import {
  C,
  Dot,
  EduSvg,
  LessonControls,
  LessonNotes,
  Obstacles,
  SvgNote,
  fa,
  useLesson,
} from './kit';
import {
  dijkstra,
  dist,
  freeCellCenters,
  gridShortestPath,
  rect,
  visibilityGraph,
  waveGrid,
  type Poly,
  type WeightedEdge,
} from './geometry';

/* ================================================================== */
/* A. Visibility Graph + Dijkstra                                      */
/* ================================================================== */

const VIS_OBSTACLES: Poly[] = [
  { id: 'A', vertices: rect(28, 26, 42, 50) },
  { id: 'B', vertices: rect(58, 14, 72, 38) },
];
const VIS_S: Point = { x: 8, y: 18 };
const VIS_T: Point = { x: 92, y: 46 };

function DemoVisibility() {
  const nodes = useMemo<Point[]>(
    () => [VIS_S, VIS_T, ...VIS_OBSTACLES.flatMap((o) => o.vertices)],
    [],
  );
  const { edges, path, length, pathPoints } = useMemo(() => {
    const edges = visibilityGraph(nodes, VIS_OBSTACLES);
    const weighted: WeightedEdge[] = edges.map(([u, v]) => ({ u, v, w: dist(nodes[u], nodes[v]) }));
    const res = dijkstra(nodes.length, weighted, 0, 1);
    return { edges, path: res.path, length: res.dist, pathPoints: res.path.map((k) => nodes[k]) };
  }, [nodes]);

  const STEPS = useMemo(
    () => [
      {
        title: 'رأس‌های گراف',
        what: 'مبدأ، مقصد و گوشه‌های موانع به‌عنوان رأس‌های یک گراف در نظر گرفته می‌شوند.',
        why: 'در کوتاه‌ترین مسیر، تغییر جهت فقط در گوشه‌های موانع رخ می‌دهد؛ پس همین رأس‌ها کافی‌اند.',
        learn: 'گراف دید، فضای پیوسته را به یک مسئلهٔ گرافی تبدیل می‌کند.',
      },
      {
        title: 'یال‌های دید',
        what: `هر دو رأس که پاره‌خط بین آن‌ها مانعی را قطع نکند، با یک یال وصل می‌شوند. در این نمونه ${fa(edges.length)} یال دید ساخته شد.`,
        why: 'اگر بین دو رأس مانعی نباشد، می‌توان مستقیم و بدون خطر از یکی به دیگری رفت.',
        learn: 'تعداد این اتصال‌ها با افزایش رأس‌ها به‌سرعت زیاد می‌شود.',
      },
      {
        title: 'کوتاه‌ترین مسیر با دایکسترا',
        what: `دایکسترا روی گراف دید اجرا شد و کوتاه‌ترین مسیر با طول ${length.toFixed(2)} پیدا شد.`,
        why: 'دایکسترا با کنار هم گذاشتن یال‌های دید، کوتاه‌ترین مسیر کلاسیک را می‌یابد.',
        learn: 'گراف دید جواب دقیق می‌دهد، اما ساخت آن برای هر جفت رأس یک بررسی دید لازم دارد.',
      },
      {
        title: 'چرا تعداد یال‌ها مهم است؟',
        what: 'برای n رأس، حداکثر n(n−1)/2 یال ممکن است. در این نمونه ۱۰ رأس حداکثر ۴۵ یال دارند.',
        why: 'با ۱٬۰۰۰ رأس این عدد به ۴۹۹٬۵۰۰ یال می‌رسد و با ۱٬۰۰۰٬۰۰۰ رأس به حدود ۵×۱۰¹¹ یال.',
        learn: 'گراف دید ساده و دقیق است، اما برای نقشه‌های بزرگ بسیار سنگین می‌شود.',
      },
    ],
    [edges.length, length],
  );

  const lesson = useLesson(STEPS.length, 2000);
  const i = lesson.idx;
  const step = STEPS[i];
  const showEdges = i >= 1;
  const highlightPath = i === 2;

  return (
    <>
      <EduSvg label="گراف دید روی موانع و مسیر دایکسترا">
        {showEdges
          ? edges.map(([u, v], k) => (
              <line
                key={k}
                x1={nodes[u].x}
                y1={64 - nodes[u].y}
                x2={nodes[v].x}
                y2={64 - nodes[v].y}
                stroke={C.green}
                strokeWidth={0.16}
                opacity={highlightPath ? 0.16 : i === 3 ? 0.35 : 0.5}
              />
            ))
          : null}
        <Obstacles obstacles={VIS_OBSTACLES} />
        {highlightPath && pathPoints.length > 1 ? (
          <polyline
            className="edu-draw"
            pathLength={100}
            points={pathPoints.map((p) => `${p.x},${64 - p.y}`).join(' ')}
            fill="none"
            stroke={C.goldDark}
            strokeWidth={1.05}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {nodes.map((p, k) => (
          <Dot
            key={k}
            p={p}
            color={k === 0 ? C.greenMid : k === 1 ? C.orange : C.ink}
            r={k < 2 ? 1.3 : 0.95}
            label={k === 0 ? 'S' : k === 1 ? 'T' : undefined}
            labelColor={k === 0 ? C.greenMid : k === 1 ? C.orange : undefined}
          />
        ))}
        {highlightPath && pathPoints.length > 1 ? (
          <SvgNote p={{ x: 50, y: 58 }} text={`طول مسیر = ${length.toFixed(2)}`} color={C.goldDark} size={2.5} />
        ) : null}
      </EduSvg>
      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />
      <div className="edu-stats">
        <div className="edu-stat">
          <span>رأس‌های گراف</span>
          <b>{fa(nodes.length)}</b>
        </div>
        <div className="edu-stat">
          <span>یال‌های دید</span>
          <b>{fa(edges.length)}</b>
        </div>
        <div className="edu-stat">
          <span>حداکثر یال ممکن</span>
          <b>{fa((nodes.length * (nodes.length - 1)) / 2)}</b>
        </div>
        {i >= 2 ? (
          <div className="edu-stat">
            <span>طول مسیر</span>
            <b>{length.toFixed(2)}</b>
          </div>
        ) : null}
      </div>
      {i === 3 ? (
        <div className="edu-callout">
          تعداد جفت‌رأس‌ها با فرمول <span dir="ltr">n(n−1)/2</span> رشد می‌کند: ۱۰ رأس ← ۴۵ یال، ۱٬۰۰۰ رأس ← ۴۹۹٬۵۰۰ یال،
          ۱٬۰۰۰٬۰۰۰ رأس ← حدود ۵×۱۰¹¹ یال. این رشد، محدودیت اصلی گراف دید است.
        </div>
      ) : null}
    </>
  );
}

/* ================================================================== */
/* B. Continuous Dijkstra (wavefront, conceptual)                      */
/* ================================================================== */

const WAVE_OBSTACLES: Poly[] = [
  { id: 'A', vertices: rect(32, 30, 48, 50) },
  { id: 'B', vertices: rect(60, 14, 76, 34) },
];
const WAVE_S: Point = { x: 10, y: 32 };
const WAVE_CELL = 2;
const WAVE_THRESHOLDS = [-1, 6, 14, 26, 999];

function DemoWave() {
  const grid = useMemo(() => waveGrid(100, 64, WAVE_CELL, WAVE_OBSTACLES, WAVE_S), []);
  const corners = useMemo(
    () => WAVE_OBSTACLES.flatMap((o) => o.vertices),
    [],
  );

  const STEPS = useMemo(
    () => [
      {
        title: 'مبدأ و موانع',
        what: 'جبههٔ موج از نقطهٔ S شروع می‌شود و باید در فضای آزاد حرکت کند.',
        why: 'دایکسترای پیوسته مسیر را با «رسیدن موج» به نقاط مختلف فضای آزاد تعریف می‌کند.',
        learn: 'به‌جای گراف ثابت، موج به‌تدریج فضای آزاد را کشف می‌کند.',
      },
      {
        title: 'موج اولیه',
        what: 'نزدیک‌ترین نقاط به S اول دیده می‌شوند (خانه‌های روشن‌تر و مرز طلایی).',
        why: 'موج بر اساس فاصله از مبدأ پیش می‌رود؛ مثل دایره‌ای که بزرگ می‌شود.',
        learn: 'هر نقطه وقتی دیده می‌شود که موج به آن برسد.',
      },
      {
        title: 'گسترش موج در فضای آزاد',
        what: 'موج در فضای آزاد پخش می‌شود و پشت موانع هنوز نرسیده است.',
        why: 'موانع جلوی موج را می‌گیرند و آن را مجبور می‌کنند از اطراف عبور کند.',
        learn: 'شکل موج با موانع تغییر می‌کند؛ این همان بخش دشوارِ فضای پیوسته است.',
      },
      {
        title: 'شکستن موج در گوشه‌ها',
        what: 'موج به گوشه‌های موانع می‌رسد و از آن‌ها می‌پیچد (نقاط طلایی).',
        why: 'در کوتاه‌ترین مسیر، تغییر جهت در همین گوشه‌ها رخ می‌دهد.',
        learn: 'گوشه‌های موانع محل پیچیدن موج‌اند؛ نگه‌داشتن دقیق موج در همهٔ این نقاط دشوار است.',
      },
      {
        title: 'چالش الگوریتم پیوسته',
        what: 'موج اکنون بخش بزرگی از فضای آزاد را پوشانده است؛ در فضای واقعی این موج پیوسته و بی‌شمار نقطه دارد.',
        why: 'ذخیره و مقایسهٔ دقیق موج‌های دایره‌ای و شکسته‌شده در اطراف موانع، محاسبات سنگینی می‌خواهد.',
        learn: 'ایدهٔ دایکسترای پیوسته زیباست، اما پیاده‌سازی دقیق آن پیچیده و پرهزینه است. این نمایش فقط مفهومی و روی یک شبکهٔ درشت است.',
      },
    ],
    [],
  );

  const lesson = useLesson(STEPS.length, 2000);
  const i = lesson.idx;
  const step = STEPS[i];
  const t = WAVE_THRESHOLDS[i];

  return (
    <>
      <EduSvg label="نمایش مفهومی جبههٔ موج روی شبکه">
        {grid.dist.map((d, k) => {
          if (d < 0 || d > t) return null;
          const ci = k % grid.cols;
          const cj = Math.floor(k / grid.cols);
          const frontier = t < grid.maxDist && d === t;
          const frac = grid.maxDist > 0 ? d / grid.maxDist : 0;
          return (
            <rect
              key={k}
              x={ci * grid.cell + 0.14}
              y={64 - (cj + 1) * grid.cell + 0.14}
              width={grid.cell - 0.28}
              height={grid.cell - 0.28}
              rx={0.35}
              fill={frontier ? C.gold : C.greenMid}
              opacity={frontier ? 0.95 : 0.14 + 0.3 * (1 - frac)}
            />
          );
        })}
        <Obstacles obstacles={WAVE_OBSTACLES} />
        {i >= 3
          ? corners.map((p, k) => (
              <circle key={k} cx={p.x} cy={64 - p.y} r={1.15} fill="none" stroke={C.gold} strokeWidth={0.42} />
            ))
          : null}
        <Dot p={WAVE_S} color={C.greenMid} r={1.3} label="S" labelColor={C.greenMid} />
      </EduSvg>
      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />
      <div className="edu-callout">
        این نمایش مفهومی است: موج روی یک شبکهٔ ۲×۲ واحدی نشان داده می‌شود تا ایدهٔ گسترش از مبدأ دیده شود. پیاده‌سازی دقیق
        الگوریتم‌های Mitchell و Hershberger–Suri در این بخش انجام نشده است.
      </div>
    </>
  );
}

/* ================================================================== */
/* C. FPTAS (approximate graph, conceptual)                            */
/* ================================================================== */

const FPTAS_OBSTACLES: Poly[] = [
  { id: 'A', vertices: rect(30, 15, 45, 35) },
  { id: 'B', vertices: rect(60, 30, 75, 50) },
];
const FPTAS_S: Point = { x: 10, y: 20 };
const FPTAS_T: Point = { x: 90, y: 40 };
const FPTAS_CELL = 5;

function DemoFptas() {
  const exact = useMemo(() => {
    const nodes: Point[] = [FPTAS_S, FPTAS_T, ...FPTAS_OBSTACLES.flatMap((o) => o.vertices)];
    const edges = visibilityGraph(nodes, FPTAS_OBSTACLES);
    const weighted: WeightedEdge[] = edges.map(([u, v]) => ({ u, v, w: dist(nodes[u], nodes[v]) }));
    const res = dijkstra(nodes.length, weighted, 0, 1);
    return { points: res.path.map((k) => nodes[k]), length: res.dist };
  }, []);
  const approx = useMemo(
    () => gridShortestPath(100, 64, FPTAS_CELL, FPTAS_OBSTACLES, FPTAS_S, FPTAS_T),
    [],
  );
  const gridDots = useMemo(() => freeCellCenters(100, 64, FPTAS_CELL, FPTAS_OBSTACLES), []);
  const approxLen = approx ? approx.length : 0;
  const diffPct = ((approxLen - exact.length) / exact.length) * 100;

  const STEPS = useMemo(
    () => [
      {
        title: 'محیط و مسیر دقیق',
        what: `مسیر سبز، کوتاه‌ترین مسیر دقیق این محیط است (طول ${exact.length.toFixed(2)}).`,
        why: 'مسیر دقیق از گوشه‌های موانع می‌گذرد و به گراف دید کامل نیاز دارد.',
        learn: 'مسیر دقیق مرجع مقایسه است.',
      },
      {
        title: 'گراف ساده‌شده',
        what: 'محیط به یک شبکهٔ منظم از خانه‌های کوچک تبدیل می‌شود؛ نقاط سبز مرکز خانه‌های آزادند.',
        why: 'یک شبکهٔ سادهٔ محدود، محاسبه را آسان‌تر می‌کند، اما گوشه‌های واقعی موانع را دقیق نشان نمی‌دهد.',
        learn: 'به‌جای فضای پیوسته، روی یک گراف تقریبی و کوچک‌تر مسیریابی می‌کنیم.',
      },
      {
        title: 'مسیر تقریبی روی گراف',
        what: `دایکسترا روی شبکه اجرا شد و مسیر طلایی با طول ${approxLen.toFixed(2)} به دست آمد.`,
        why: 'مسیر از مرکز خانه‌ها می‌گذرد و گوشه‌ها را پله‌پله دور می‌زند.',
        learn: 'مسیر تقریبی معتبر است، اما معمولاً کمی بلندتر از مسیر دقیق است.',
      },
      {
        title: 'مقایسهٔ دو مسیر',
        what: `اختلاف طول دو مسیر ${diffPct.toFixed(1)}٪ است: مسیر تقریبی کمی بلندتر است.`,
        why: 'گسسته‌سازی فضا باعث می‌شود جزئیات هندسی گوشه‌ها از دست برود.',
        learn: 'تقریب، دقت کمی را با محاسبهٔ ساده‌تر معاوضه می‌کند.',
      },
      {
        title: 'مبادلهٔ دقت و هزینه',
        what: 'هرچه شبکه ریزتر (نمونه‌ها بیشتر) باشد، مسیر به دقیق نزدیک‌تر و گراف بزرگ‌تر می‌شود.',
        why: 'دقت بیشتر یعنی نقاط و یال‌های بیشتر و در نتیجه زمان و حافظهٔ بیشتر.',
        learn: 'FPTAS همین مبادله را با پارامتر ε کنترل می‌کند: ε کوچک‌تر ← دقت بیشتر، هزینهٔ بیشتر. این نمایش مفهومی است و پیاده‌سازی کامل مقاله نیست.',
      },
    ],
    [exact.length, approxLen, diffPct],
  );

  const lesson = useLesson(STEPS.length, 2000);
  const i = lesson.idx;
  const step = STEPS[i];
  const showExact = i === 0 || i === 1 || i === 3 || i === 4;
  const showApprox = i === 2 || i === 3 || i === 4;
  const showGrid = i >= 1;

  return (
    <>
      <EduSvg label="مقایسهٔ مسیر دقیق و مسیر تقریبی روی گراف شبکه‌ای">
        {showGrid
          ? gridDots.map((p, k) => (
              <circle
                key={k}
                cx={p.x}
                cy={64 - p.y}
                r={i === 1 ? 0.5 : 0.34}
                fill={C.greenMid}
                opacity={i === 1 ? 0.65 : 0.3}
              />
            ))
          : null}
        <Obstacles obstacles={FPTAS_OBSTACLES} />
        {showExact ? (
          <polyline
            points={exact.points.map((p) => `${p.x},${64 - p.y}`).join(' ')}
            fill="none"
            stroke={C.greenMid}
            strokeWidth={showApprox ? 0.85 : 1.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {showApprox && approx ? (
          <polyline
            className={i === 2 ? 'edu-draw' : ''}
            pathLength={100}
            points={approx.points.map((p) => `${p.x},${64 - p.y}`).join(' ')}
            fill="none"
            stroke={C.goldDark}
            strokeWidth={0.85}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={i >= 3 ? 0.9 : 1}
          />
        ) : null}
        <Dot p={FPTAS_S} color={C.greenMid} r={1.3} label="S" labelColor={C.greenMid} />
        <Dot p={FPTAS_T} color={C.orange} r={1.3} label="T" labelColor={C.orange} />
        {i === 3 || i === 4 ? (
          <g>
            <line x1={50} y1={62} x2={58} y2={62} stroke={C.greenMid} strokeWidth={0.7} />
            <SvgNote p={{ x: 66, y: 61.6 }} text="دقیق" color={C.greenMid} size={2.2} />
            <line x1={50} y1={58.4} x2={58} y2={58.4} stroke={C.goldDark} strokeWidth={0.7} />
            <SvgNote p={{ x: 66, y: 58 }} text="تقریبی" color={C.goldDark} size={2.2} />
          </g>
        ) : null}
      </EduSvg>
      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />
      <div className="edu-stats">
        <div className="edu-stat">
          <span>طول مسیر دقیق</span>
          <b>{exact.length.toFixed(2)}</b>
        </div>
        <div className="edu-stat">
          <span>طول مسیر تقریبی</span>
          <b>{approxLen.toFixed(2)}</b>
        </div>
        <div className="edu-stat">
          <span>اختلاف</span>
          <b>{diffPct.toFixed(1)}٪</b>
        </div>
        <div className="edu-stat">
          <span>خانه‌های آزاد شبکه</span>
          <b>{fa(gridDots.length)}</b>
        </div>
      </div>
      <div className="edu-callout">
        این نمایش مفهومی است: به‌جای گراف دقیق حفظ‌کنندهٔ مسیر FPTAS مقالهٔ Aleksandrov و همکاران، از یک شبکهٔ سادهٔ ۵×۵ واحدی
        استفاده شده تا ایدهٔ تقریب و مبادلهٔ دقت/هزینه دیده شود.
      </div>
    </>
  );
}

/* ================================================================== */

type DemoTab = 'vis' | 'wave' | 'fptas';

const TABS: { id: DemoTab; label: string }[] = [
  { id: 'vis', label: 'الف) گراف دید + دایکسترا' },
  { id: 'wave', label: 'ب) دایکسترای پیوسته' },
  { id: 'fptas', label: 'ج) FPTAS' },
];

export default function Module2() {
  const [tab, setTab] = useState<DemoTab>('vis');
  return (
    <>
      <div className="edu-tabs" role="tablist" aria-label="سه روش پیشین">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`edu-tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'vis' ? <DemoVisibility /> : null}
      {tab === 'wave' ? <DemoWave /> : null}
      {tab === 'fptas' ? <DemoFptas /> : null}
    </>
  );
}
