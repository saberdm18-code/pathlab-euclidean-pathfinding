import { useMemo } from 'react';
import type { Point } from '../geometry/types';
import { C, Dot, EduSvg, LessonControls, LessonNotes, Obstacles, fa, useLesson } from './kit';
import { rect, visibilityGraph, type Poly } from './geometry';

interface MapEnv {
  start: Point;
  target: Point;
  obstacles: Poly[];
}

function buildSmallEnv(): MapEnv {
  return {
    start: { x: 8, y: 20 },
    target: { x: 94, y: 54 },
    obstacles: [
      { id: 'A', vertices: rect(20, 34, 32, 48) },
      { id: 'B', vertices: rect(42, 14, 54, 30) },
      { id: 'C', vertices: [{ x: 62, y: 36 }, { x: 74, y: 36 }, { x: 68, y: 50 }] },
      { id: 'D', vertices: rect(80, 10, 90, 24) },
    ],
  };
}

function buildLargeEnv(): MapEnv {
  const obstacles: Poly[] = [];
  let idx = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      const cx = 12 + c * 16;
      const cy = 10 + r * 12;
      const jx = Math.sin((r * 13 + c * 7 + 1) * 12.9898) * 0.9;
      const jy = Math.cos((r * 5 + c * 11 + 2) * 7.233) * 0.6;
      const label = String.fromCharCode(65 + (idx % 26));
      if ((r + c) % 2 === 0) {
        obstacles.push({ id: label, vertices: rect(cx - 3.6 + jx, cy - 2.7 + jy, cx + 3.6 + jx, cy + 2.7 + jy) });
      } else {
        obstacles.push({
          id: label,
          vertices: [
            { x: cx - 3.5 + jx, y: cy - 2.3 + jy },
            { x: cx + 3.5 + jx, y: cy - 2.3 + jy },
            { x: cx + jx, y: cy + 2.8 + jy },
          ],
        });
      }
      idx++;
    }
  }
  return { start: { x: 2.5, y: 2.5 }, target: { x: 97.5, y: 61.5 }, obstacles };
}

interface MapData {
  env: MapEnv;
  nodes: Point[];
  edges: [number, number][];
}

function buildMapData(env: MapEnv): MapData {
  const nodes: Point[] = [env.start, env.target, ...env.obstacles.flatMap((o) => o.vertices)];
  const edges = visibilityGraph(nodes, env.obstacles);
  return { env, nodes, edges };
}

function BarRow({ label, small, large, smallLabel, largeLabel }: { label: string; small: number; large: number; smallLabel: string; largeLabel: string }) {
  const pct = Math.max(1.5, (small / Math.max(1, large)) * 100);
  return (
    <div className="edu-bar-row">
      <span>{label}</span>
      <div className="edu-bar-duo">
        <div className="edu-bar-track" title={`${smallLabel}: ${small.toLocaleString('fa-IR')}`}>
          <div className="edu-bar-fill is-small" style={{ width: `${pct}%` }} />
        </div>
        <div className="edu-bar-track" title={`${largeLabel}: ${large.toLocaleString('fa-IR')}`}>
          <div className="edu-bar-fill is-large" style={{ width: '100%' }} />
        </div>
      </div>
      <b className="edu-bar-val">{large.toLocaleString('fa-IR')}</b>
    </div>
  );
}

export default function Module3() {
  const small = useMemo(() => buildMapData(buildSmallEnv()), []);
  const large = useMemo(() => buildMapData(buildLargeEnv()), []);

  const sV = small.nodes.length;
  const lV = large.nodes.length;
  const sPairs = (sV * (sV - 1)) / 2;
  const lPairs = (lV * (lV - 1)) / 2;
  const sE = small.edges.length;
  const lE = large.edges.length;

  const STEPS = useMemo(
    () => [
      {
        title: 'نقشهٔ کوچک',
        what: `یک نقشهٔ کوچک با ${fa(small.env.obstacles.length)} مانع، ${fa(sV)} رأس و ${fa(sE)} یال دید.`,
        why: 'در این اندازه، ساخت گراف دید و جست‌وجو روی آن به‌راحتی انجام می‌شود.',
        learn: 'روش‌های دقیق روی نقشه‌های کوچک کاملاً کاربردی‌اند.',
      },
      {
        title: 'نقشهٔ بزرگ',
        what: `همین نوع نقشه با ${fa(large.env.obstacles.length)} مانع و ${fa(lV)} رأس: گراف دید بسیار متراکم‌تر است (${fa(lE)} یال).`,
        why: 'با زیاد شدن رأس‌ها، تعداد جفت‌ها و در نتیجه یال‌ها به‌سرعت بالا می‌رود.',
        learn: 'افزایش تعداد موانع، گراف را سریع‌تر از خودِ نقشه بزرگ می‌کند.',
      },
      {
        title: 'رشد انفجاری تعداد یال‌ها',
        what: `جفت‌های ممکن از ${fa(sPairs)} در نقشهٔ کوچک به ${fa(lPairs)} در نقشهٔ بزرگ رسید و یال‌های دید از ${fa(sE)} به ${fa(lE)} رسیدند.`,
        why: 'تعداد جفت‌ها با n(n−1)/2 رشد می‌کند؛ یعنی تقریباً با مربع تعداد رأس‌ها.',
        learn: 'گرافی که روی ۱۰۰ رأس خوب کار می‌کند، روی ۱۰۰٬۰۰۰ رأس عملاً غیرقابل ساخت است.',
      },
      {
        title: 'هزینهٔ پیش‌پردازش و حافظه',
        what: 'با رشد گراف، زمان ساخت، حافظهٔ لازم و زمان جست‌وجو هم رشد می‌کنند.',
        why: 'برای نقشه‌های واقعی با میلیون‌ها رأس، ذخیره و پردازش چنین گرافی در زمان معقول ممکن نیست.',
        learn: 'روش‌های قبلی روی نقشه‌های کوچک خوب‌اند، اما برای مقیاس میلیون‌ها رأس به چالش می‌خورند.',
      },
      {
        title: 'جمع‌بندی چالش مقیاس‌پذیری',
        what: 'همین ایده‌ها روی نقشه‌های کوچک دقیق و سریع‌اند، اما اندازهٔ گراف مانع اصلی در نقشه‌های بزرگ است.',
        why: 'مقالهٔ حاضر دنبال روشی است که پیش‌پردازش و حافظهٔ کمتری بخواهد و همچنان مسیر نزدیک به بهینه بدهد.',
        learn: 'به همین دلیل، مقاله از مثلث‌بندی مقید، سلسله‌مراتب انقباضی و بهینه‌سازی مسیر استفاده می‌کند.',
      },
    ],
    [lE, lPairs, lV, sE, sPairs, sV, small.env.obstacles.length, large.env.obstacles.length],
  );

  const lesson = useLesson(STEPS.length, 2400);
  const i = lesson.idx;
  const step = STEPS[i];
  const showSmall = i === 0 || i === 2 || i === 3;
  const map = i === 0 ? small : large;
  const edgeOpacity = i === 0 ? 0.6 : i === 1 ? 0.32 : 0.18;
  const edgeWidth = i === 0 ? 0.2 : i === 1 ? 0.11 : 0.08;

  return (
    <>
      <EduSvg label={i === 0 ? 'نقشهٔ کوچک با گراف دید' : 'نقشهٔ بزرگ با گراف دید متراکم'}>
        {map.edges.map(([u, v], k) => (
          <line
            key={k}
            x1={map.nodes[u].x}
            y1={64 - map.nodes[u].y}
            x2={map.nodes[v].x}
            y2={64 - map.nodes[v].y}
            stroke={i === 0 ? C.greenMid : C.green}
            strokeWidth={edgeWidth}
            opacity={edgeOpacity}
          />
        ))}
        <Obstacles obstacles={map.env.obstacles} labels={i === 0} />
        <Dot p={map.env.start} color={C.greenMid} r={i === 0 ? 1.2 : 1.6} label="S" labelColor={C.greenMid} />
        <Dot p={map.env.target} color={C.orange} r={i === 0 ? 1.2 : 1.6} label="T" labelColor={C.orange} />
      </EduSvg>

      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />

      <div className="edu-stats">
        <div className="edu-stat">
          <span>نقشهٔ کوچک — رأس‌ها</span>
          <b>{fa(sV)}</b>
        </div>
        <div className="edu-stat">
          <span>نقشهٔ کوچک — یال‌های دید</span>
          <b>{fa(sE)}</b>
        </div>
        <div className="edu-stat">
          <span>نقشهٔ بزرگ — رأس‌ها</span>
          <b>{fa(lV)}</b>
        </div>
        <div className="edu-stat">
          <span>نقشهٔ بزرگ — یال‌های دید</span>
          <b>{fa(lE)}</b>
        </div>
      </div>

      {i === 2 || i === 3 ? (
        <>
          <div className="edu-bars">
            <div className="edu-bar-legend">
              <span><i className="edu-swatch is-small" /> نقشهٔ کوچک</span>
              <span><i className="edu-swatch is-large" /> نقشهٔ بزرگ</span>
            </div>
            <BarRow label="رأس‌ها" small={sV} large={lV} smallLabel="نقشهٔ کوچک" largeLabel="نقشهٔ بزرگ" />
            <BarRow label="جفت‌های ممکن" small={sPairs} large={lPairs} smallLabel="نقشهٔ کوچک" largeLabel="نقشهٔ بزرگ" />
            <BarRow label="یال‌های دید" small={sE} large={lE} smallLabel="نقشهٔ کوچک" largeLabel="نقشهٔ بزرگ" />
          </div>
          {i === 3 ? (
            <div className="edu-callout">
              برونیابی ریاضی (نه اندازه‌گیری): برای n = ۱٬۰۰۰٬۰۰۰ رأس، تعداد جفت‌ها n(n−1)/2 حدود ۵×۱۰¹¹ است. چنین گرافی نه در
              حافظهٔ معمولی جا می‌شود و نه ساخت آن در زمان معقول ممکن است.
            </div>
          ) : null}
        </>
      ) : null}

      {i === 4 ? (
        <div className="edu-callout">
          نتیجه: چالش اصلی «اندازهٔ گراف» است. راه‌حل مقاله، ساختن ساختاری سبک‌تر از مثلث‌بندی و پیش‌پردازش آن با
          سلسله‌مراتب انقباضی است تا جست‌وجو روی نقشه‌های بزرگ سریع بماند.
        </div>
      ) : null}

      {showSmall && i >= 2 ? (
        <p className="hint">
          مقایسهٔ گراف دید کوچک و بزرگ برای نشان دادن رشد تعداد یال‌ها؛ اعداد از ساخت واقعی گراف دید روی همین دو نقشهٔ نمونه به
          دست آمده‌اند.
        </p>
      ) : null}
      <p className="hint">
        این بخش یک نمایش مفهومی از رشد اندازهٔ گراف است. نقشه‌های مقاله تا ۱۵٫۴ میلیون رأس دارند و در مرورگر اجرا نمی‌شوند.
      </p>
    </>
  );
}
