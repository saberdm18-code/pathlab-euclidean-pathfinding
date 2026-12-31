import { useMemo } from 'react';
import type { Point } from '../geometry/types';
import { C, Dot, EduSvg, LessonControls, LessonNotes, Obstacles, SvgNote, fa, sy, useLesson } from './kit';
import {
  dijkstra,
  dist,
  funnelYUp,
  polylineLength,
  rect,
  visibleSegment,
  type Poly,
  type WeightedEdge,
} from './geometry';

const OBS: Poly[] = [
  { id: 'A', vertices: rect(26, 26, 42, 46) },
  { id: 'B', vertices: rect(58, 18, 74, 46) },
];
const S: Point = { x: 10, y: 14 };
const T: Point = { x: 90, y: 56 };
const INITIAL: Point[] = [S, { x: 26, y: 26 }, { x: 42, y: 26 }, { x: 58, y: 18 }, { x: 74, y: 18 }, { x: 74, y: 46 }, T];

/** Funnel corridor around the same initial path: upper (left) and lower (right) chains. */
const CORRIDOR_L: Point[] = [S, { x: 26, y: 26 }, { x: 42, y: 26 }, { x: 58, y: 18 }, { x: 74, y: 18 }, { x: 74, y: 46 }, T];
const CORRIDOR_R: Point[] = [S, { x: 22, y: 4 }, { x: 42, y: 4 }, { x: 58, y: 6 }, { x: 82, y: 8 }, { x: 86, y: 46 }, T];

const CORRIDOR_TRIANGLES: Point[][] = (() => {
  const out: Point[][] = [];
  const n = CORRIDOR_L.length;
  for (let k = 0; k < n - 1; k++) {
    const l0 = CORRIDOR_L[k];
    const l1 = CORRIDOR_L[k + 1];
    const r0 = CORRIDOR_R[k];
    const r1 = CORRIDOR_R[k + 1];
    if (k > 0) out.push([l0, l1, r0]);
    if (k < n - 2) out.push([l1, r1, r0]);
  }
  return out;
})();

function pstr(pts: Point[]): string {
  return pts.map((p) => `${p.x},${sy(p)}`).join(' ');
}

function PathLine({
  pts,
  color,
  width,
  dashed,
  animate,
  opacity,
}: {
  pts: Point[];
  color: string;
  width: number;
  dashed?: boolean;
  animate?: boolean;
  opacity?: number;
}) {
  return (
    <polyline
      className={animate ? 'edu-draw' : undefined}
      pathLength={animate ? 100 : undefined}
      points={pstr(pts)}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeDasharray={dashed ? '1.3 0.9' : undefined}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity ?? 1}
    />
  );
}

function initialPathLabels(showAll: boolean) {
  return INITIAL.map((p, k) => {
    const isS = k === 0;
    const isT = k === INITIAL.length - 1;
    return (
      <Dot
        key={k}
        p={p}
        color={isS ? C.greenMid : isT ? C.orange : C.ink}
        r={isS || isT ? 1.15 : 0.8}
        label={isS ? 'S' : isT ? 'T' : showAll ? `P${k}` : undefined}
        labelColor={isS ? C.greenMid : isT ? C.orange : C.ink}
      />
    );
  });
}

export default function Module7() {
  const full = useMemo(() => {
    const checks: { i: number; j: number; visible: boolean }[] = [];
    const edges: WeightedEdge[] = [];
    for (let i = 0; i < INITIAL.length; i++) {
      for (let j = i + 1; j < INITIAL.length; j++) {
        const adjacent = j === i + 1;
        const visible = adjacent ? true : visibleSegment(INITIAL[i], INITIAL[j], OBS);
        if (!adjacent) checks.push({ i, j, visible });
        if (visible) edges.push({ u: i, v: j, w: dist(INITIAL[i], INITIAL[j]) });
      }
    }
    const res = dijkstra(INITIAL.length, edges, 0, INITIAL.length - 1);
    return { checks, resultIdx: res.path, points: res.path.map((k) => INITIAL[k]), length: res.dist };
  }, []);

  const greedy = useMemo(() => {
    const checks: { i: number; j: number; visible: boolean }[] = [];
    const jumps: [Point, Point][] = [];
    const pathIdx: number[] = [0];
    const n = INITIAL.length;
    let cur = 0;
    while (cur < n - 1) {
      let next = -1;
      for (let j = n - 1; j > cur; j--) {
        const adjacent = j === cur + 1;
        const visible = adjacent ? true : visibleSegment(INITIAL[cur], INITIAL[j], OBS);
        if (!adjacent) checks.push({ i: cur, j, visible });
        if (visible) {
          next = j;
          break;
        }
      }
      if (next < 0) next = cur + 1;
      jumps.push([INITIAL[cur], INITIAL[next]]);
      pathIdx.push(next);
      cur = next;
    }
    const points = pathIdx.map((k) => INITIAL[k]);
    return { checks, jumps, pathIdx, points, length: polylineLength(points) };
  }, []);

  const funnel = useMemo(() => {
    const portals = CORRIDOR_L.map((p, k) => ({ left: p, right: CORRIDOR_R[k] }));
    const res = funnelYUp(portals);
    return { ...res, length: polylineLength(res.path) };
  }, []);

  const initialLength = useMemo(() => polylineLength(INITIAL), []);
  const fullChecks = full.checks.length;
  const greedyChecks = greedy.checks.length;

  const STEPS = useMemo(
    () => [
      {
        title: 'مسیر اولیه در هر سه روش',
        what: `هر سه روش از یک مسیر اولیهٔ معتبر شروع می‌کنند: S → P1 → … → P5 → T با طول ${initialLength.toFixed(2)}.`,
        why: 'خروجی مرحلهٔ گراف و CH یک مسیر معتبر است، اما لزوماً کوتاه‌ترین مسیر هندسی نیست.',
        learn: 'روش‌های بهینه‌سازی می‌خواهند همین مسیر را با «بررسی دید» کوتاه‌تر کنند.',
      },
      {
        title: 'Full-Opt: بررسی دید همهٔ جفت‌ها',
        what: `Full-Opt دید بین همهٔ جفت‌رأس‌های غیرمجاور مسیر را بررسی می‌کند: ${fa(fullChecks)} بررسی (سبز = قابل دید، قرمز = مسدود).`,
        why: 'اگر دو رأس مسیر یکدیگر را ببینند، می‌توان بخش میانی را حذف کرد و مسیر کوتاه‌تر شد.',
        learn: 'Full-Opt کامل‌ترین جست‌وجو را انجام می‌دهد، اما تعداد بررسی‌ها با طول مسیر به‌سرعت زیاد می‌شود.',
      },
      {
        title: 'Full-Opt: نتیجه',
        what: `کوتاه‌ترین مسیر روی گراف دید رأس‌های مسیر پیدا شد: S → P4 → T با طول ${full.length.toFixed(2)} (${fa(fullChecks)} بررسی دید).`,
        why: 'S و P4 همدیگر را می‌بینند و P4 و T هم؛ پس دو یال مستقیم جای چند یال اولیه را می‌گیرند.',
        learn: 'Full-Opt با دید کامل، مسیر را بهینه می‌کند اما هزینهٔ بررسی دید بیشتری دارد.',
      },
      {
        title: 'Greedy-Opt: پرش حریصانه',
        what: `Greedy-Opt از هر رأس، دورترین رأس قابل دید را انتخاب می‌کند: از S دورترین رأس قابل دید P4 است (T و P5 مسدودند) و از P4 به T می‌پرد. فقط ${fa(greedyChecks)} بررسی.`,
        why: 'برای سریع‌تر بودن، به‌جای همهٔ جفت‌ها فقط از رأس فعلی به عقب بررسی می‌کند و در اولین دید می‌پرد.',
        learn: 'Greedy-Opt بررسی‌های بسیار کمتری انجام می‌دهد، اما تضمین بهینگی Full-Opt را ندارد.',
      },
      {
        title: 'Greedy-Opt: نتیجه',
        what: `مسیر حریصانه S → P4 → T با طول ${greedy.length.toFixed(2)} به دست آمد؛ در این مثال با Full-Opt برابر است.`,
        why: 'در این مثال، اولین پرش حریصانه اتفاقاً بهترین انتخاب است.',
        learn: 'نتیجهٔ Greedy-Opt همیشه به خوبی Full-Opt نیست، اما با هزینهٔ کمتر اجرا می‌شود.',
      },
      {
        title: 'Funnel: قیف باز در راهرو',
        what: `راهروی مثلثی (${fa(CORRIDOR_TRIANGLES.length)} مثلث) دور مسیر اولیه ساخته شد. قیف از S باز می‌شود و مرزهای بالا (سبز) و پایین (قرمز) دارد.`,
        why: 'Funnel به‌جای بررسی جفت‌رأس‌ها، در یک راهروی مشخص مثلثی کار می‌کند.',
        learn: 'مسیر اولیه فقط راهرو را تعیین می‌کند؛ مسیر نهایی داخل راهرو با خود الگوریتم قیف پیدا می‌شود.',
      },
      {
        title: 'Funnel: تنگ شدن قیف و چرخش مرز',
        what: 'با پیش رفتن در راهرو، مرزهای قیف تنگ می‌شوند. وقتی یک مرز از مرز دیگر عبور کند، رأس قبلی ثبت می‌شود و قیف از همان رأس (P4) دوباره باز می‌شود.',
        why: 'این «چرخش» تضمین می‌کند که مسیر نهایی، کوتاه‌ترین مسیر داخل راهرو باشد.',
        learn: 'Funnel با یک پیمایش خطی روی راهرو، مسیر را درون همان راهرو کوتاه می‌کند.',
      },
      {
        title: 'هر سه مسیر نهایی',
        what: `هر سه روش به مسیر S → P4 → T با طول ${funnel.length.toFixed(2)} رسیدند: Full-Opt با ${fa(fullChecks)} بررسی، Greedy-Opt با ${fa(greedyChecks)} بررسی و Funnel با یک پیمایش خطی روی راهرو.`,
        why: 'هر سه روش مسیر اولیه را کوتاه‌تر می‌کنند، اما با راهبردها و هزینه‌های متفاوت.',
        learn: 'Full-Opt کامل‌تر و گران‌تر است؛ Greedy-Opt سبک‌تر است و Funnel فقط داخل راهروی انتخاب‌شده کار می‌کند و ممکن است به بهینهٔ بیرون راهرو نرسد.',
      },
    ],
    [initialLength, fullChecks, full.length, greedyChecks, greedy.length, funnel.length],
  );

  const lesson = useLesson(STEPS.length, 2600);
  const i = lesson.idx;
  const step = STEPS[i];

  const portals = CORRIDOR_L.map((p, k) => ({ left: p, right: CORRIDOR_R[k] }));
  const snapOpen = funnel.snapshots[3]; // portal 4
  const snapTurn = funnel.snapshots[4]; // portal 5, apex moves to P4

  return (
    <>
      <div className="edu-panels3">
        {/* ---------------- Panel A: Full-Opt ---------------- */}
        <div className="edu-panel">
          <div className="edu-panel-head">
            <span>الف) Full-Opt</span>
            <small>بررسی دید همهٔ جفت‌ها</small>
          </div>
          <EduSvg label="نمایش Full-Opt روی مسیر اولیه">
            {i === 0 || i === 1 || i >= 2 ? <PathLine pts={INITIAL} color={C.muted} width={i === 0 ? 0.75 : 0.42} dashed /> : null}
            <Obstacles obstacles={OBS} labels={false} />
            {i === 1
              ? full.checks.map((c, k) => (
                  <line
                    key={k}
                    x1={INITIAL[c.i].x}
                    y1={sy(INITIAL[c.i])}
                    x2={INITIAL[c.j].x}
                    y2={sy(INITIAL[c.j])}
                    stroke={c.visible ? C.greenMid : C.red}
                    strokeWidth={0.24}
                    strokeDasharray="0.7 0.5"
                    opacity={0.6}
                  />
                ))
              : null}
            {i === 1 ? initialPathLabels(true) : null}
            {i >= 2 ? (
              <>
                <PathLine pts={full.points} color={C.greenMid} width={1.05} animate={i === 2} />
                <Dot p={S} color={C.greenMid} r={1.2} label="S" labelColor={C.greenMid} />
                <Dot p={T} color={C.orange} r={1.2} label="T" labelColor={C.orange} />
                <SvgNote p={{ x: 50, y: 55 }} text={`طول = ${full.length.toFixed(2)}`} color={C.greenMid} size={2.5} />
              </>
            ) : null}
            {i === 0 ? initialPathLabels(false) : null}
          </EduSvg>
          <div className="edu-panel-meta">
            <span>{i === 1 || i >= 2 ? `${fa(fullChecks)} بررسی دید` : 'مسیر اولیه'}</span>
            <span>{i >= 2 ? `طول ${full.length.toFixed(2)}` : `طول اولیه ${initialLength.toFixed(2)}`}</span>
          </div>
        </div>

        {/* ---------------- Panel B: Greedy-Opt ---------------- */}
        <div className="edu-panel">
          <div className="edu-panel-head">
            <span>ب) Greedy-Opt</span>
            <small>پرش حریصانه</small>
          </div>
          <EduSvg label="نمایش Greedy-Opt روی مسیر اولیه">
            {i >= 3 ? <PathLine pts={INITIAL} color={C.muted} width={0.42} dashed /> : null}
            <Obstacles obstacles={OBS} labels={false} />
            {i <= 2 ? <PathLine pts={INITIAL} color={C.muted} width={0.75} dashed /> : null}
            {i === 3 ? (
              <>
                {greedy.checks.map((c, k) => (
                  <line
                    key={k}
                    x1={INITIAL[c.i].x}
                    y1={sy(INITIAL[c.i])}
                    x2={INITIAL[c.j].x}
                    y2={sy(INITIAL[c.j])}
                    stroke={c.visible ? C.greenMid : C.red}
                    strokeWidth={0.24}
                    strokeDasharray="0.7 0.5"
                    opacity={0.6}
                  />
                ))}
                {greedy.jumps.map(([a, b], k) => (
                  <line
                    key={`j-${k}`}
                    x1={a.x}
                    y1={sy(a)}
                    x2={b.x}
                    y2={sy(b)}
                    stroke={C.greenMid}
                    strokeWidth={0.95}
                    markerEnd="url(#eduArrowGreen)"
                    strokeLinecap="round"
                  />
                ))}
                {initialPathLabels(true)}
              </>
            ) : null}
            {i >= 4 ? (
              <>
                <PathLine pts={greedy.points} color={C.greenMid} width={1.05} animate={i === 4} />
                <Dot p={S} color={C.greenMid} r={1.2} label="S" labelColor={C.greenMid} />
                <Dot p={T} color={C.orange} r={1.2} label="T" labelColor={C.orange} />
                <SvgNote p={{ x: 50, y: 55 }} text={`طول = ${greedy.length.toFixed(2)}`} color={C.greenMid} size={2.5} />
              </>
            ) : null}
            {i === 0 ? initialPathLabels(false) : null}
          </EduSvg>
          <div className="edu-panel-meta">
            <span>{i >= 3 ? `${fa(greedyChecks)} بررسی دید` : 'مسیر اولیه'}</span>
            <span>{i >= 4 ? `طول ${greedy.length.toFixed(2)}` : `طول اولیه ${initialLength.toFixed(2)}`}</span>
          </div>
        </div>

        {/* ---------------- Panel C: Funnel ---------------- */}
        <div className="edu-panel">
          <div className="edu-panel-head">
            <span>ج) Funnel</span>
            <small>مسیر داخل راهروی مثلثی</small>
          </div>
          <EduSvg label="نمایش الگوریتم قیف در راهروی مثلثی">
            {CORRIDOR_TRIANGLES.map((tri, k) => (
              <polygon
                key={k}
                points={pstr(tri)}
                fill={i >= 7 ? 'rgba(213,168,91,0.16)' : 'rgba(213,168,91,0.3)'}
                stroke="rgba(184,134,43,0.55)"
                strokeWidth={0.14}
                strokeLinejoin="round"
              />
            ))}
            <Obstacles obstacles={OBS} labels={false} />
            {i <= 4 ? (
              <>
                {portals.map((po, k) => (
                  <line
                    key={k}
                    x1={po.left.x}
                    y1={sy(po.left)}
                    x2={po.right.x}
                    y2={sy(po.right)}
                    stroke="rgba(23,63,53,0.28)"
                    strokeWidth={0.2}
                    strokeDasharray="0.6 0.5"
                  />
                ))}
                <PathLine pts={INITIAL} color={C.muted} width={0.7} dashed />
                <Dot p={S} color={C.greenMid} r={1.2} label="S" labelColor={C.greenMid} />
                <Dot p={T} color={C.orange} r={1.2} label="T" labelColor={C.orange} />
              </>
            ) : null}
            {i === 5 && snapOpen ? (
              <>
                {portals.map((po, k) => (
                  <line
                    key={k}
                    x1={po.left.x}
                    y1={sy(po.left)}
                    x2={po.right.x}
                    y2={sy(po.right)}
                    stroke={k === snapOpen.portalIndex ? C.goldDark : 'rgba(23,63,53,0.25)'}
                    strokeWidth={k === snapOpen.portalIndex ? 0.55 : 0.18}
                    strokeDasharray={k === snapOpen.portalIndex ? undefined : '0.6 0.5'}
                  />
                ))}
                <line x1={snapOpen.apex.x} y1={sy(snapOpen.apex)} x2={snapOpen.upper.x} y2={sy(snapOpen.upper)} stroke={C.greenMid} strokeWidth={0.7} strokeLinecap="round" />
                <line x1={snapOpen.apex.x} y1={sy(snapOpen.apex)} x2={snapOpen.lower.x} y2={sy(snapOpen.lower)} stroke={C.red} strokeWidth={0.7} strokeLinecap="round" />
                <Dot p={snapOpen.apex} color={C.gold} r={1.35} label="S" labelColor={C.greenMid} />
                <SvgNote p={{ x: 50, y: 56.5 }} text="قیف باز است؛ مرزها در حرکت‌اند" color={C.goldDark} size={2.3} />
              </>
            ) : null}
            {i === 6 && snapTurn ? (
              <>
                {portals.map((po, k) => (
                  <line
                    key={k}
                    x1={po.left.x}
                    y1={sy(po.left)}
                    x2={po.right.x}
                    y2={sy(po.right)}
                    stroke={k === snapTurn.portalIndex ? C.goldDark : 'rgba(23,63,53,0.2)'}
                    strokeWidth={k === snapTurn.portalIndex ? 0.55 : 0.16}
                    strokeDasharray={k === snapTurn.portalIndex ? undefined : '0.6 0.5'}
                  />
                ))}
                {snapTurn.path.length > 1 ? <PathLine pts={snapTurn.path} color={C.greenMid} width={1.05} /> : null}
                <line x1={snapTurn.apex.x} y1={sy(snapTurn.apex)} x2={snapTurn.upper.x} y2={sy(snapTurn.upper)} stroke={C.greenMid} strokeWidth={0.65} strokeLinecap="round" />
                <line x1={snapTurn.apex.x} y1={sy(snapTurn.apex)} x2={snapTurn.lower.x} y2={sy(snapTurn.lower)} stroke={C.red} strokeWidth={0.65} strokeLinecap="round" />
                <Dot p={snapTurn.apex} color={C.gold} r={1.45} label="P4" labelColor={C.goldDark} />
                <Dot p={S} color={C.greenMid} r={1.1} label="S" labelColor={C.greenMid} />
                <SvgNote p={{ x: 49, y: 56.5 }} text="چرخش مرز: قیف از P4 دوباره باز شد" color={C.goldDark} size={2.2} />
              </>
            ) : null}
            {i >= 7 ? (
              <>
                <PathLine pts={INITIAL} color={C.muted} width={0.35} dashed opacity={0.6} />
                <PathLine pts={funnel.path} color={C.greenMid} width={1.1} animate={i === 7} />
                <Dot p={S} color={C.greenMid} r={1.2} label="S" labelColor={C.greenMid} />
                <Dot p={T} color={C.orange} r={1.2} label="T" labelColor={C.orange} />
                <SvgNote p={{ x: 50, y: 55 }} text={`طول = ${funnel.length.toFixed(2)}`} color={C.greenMid} size={2.5} />
              </>
            ) : null}
          </EduSvg>
          <div className="edu-panel-meta">
            <span>{fa(CORRIDOR_TRIANGLES.length)} مثلث در راهرو</span>
            <span>{i >= 7 ? `طول ${funnel.length.toFixed(2)}` : i === 5 || i === 6 ? 'قیف در حال اجرا' : 'بدون بررسی جفت‌رأس‌ها'}</span>
          </div>
        </div>
      </div>

      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />

      <div className="edu-stats">
        <div className="edu-stat">
          <span>طول مسیر اولیه</span>
          <b>{initialLength.toFixed(2)}</b>
        </div>
        <div className="edu-stat">
          <span>Full-Opt</span>
          <b>
            {full.length.toFixed(2)} ({fa(fullChecks)} بررسی)
          </b>
        </div>
        <div className="edu-stat">
          <span>Greedy-Opt</span>
          <b>
            {greedy.length.toFixed(2)} ({fa(greedyChecks)} بررسی)
          </b>
        </div>
        <div className="edu-stat">
          <span>Funnel</span>
          <b>{funnel.length.toFixed(2)}</b>
        </div>
      </div>

      <div className="edu-callout">
        هر سه روش روی یک محیط نمونهٔ ساده اجرا می‌شوند. Full-Opt و Greedy-Opt از گراف دید رأس‌های مسیر استفاده می‌کنند و Funnel
        کوتاه‌ترین مسیر را داخل راهروی انتخاب‌شده پیدا می‌کند؛ اگر مسیر بهینه از بیرون این راهرو بگذرد، Funnel به آن نمی‌رسد.
      </div>
    </>
  );
}
