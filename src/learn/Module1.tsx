import type { Point } from '../geometry/types';
import { C, Dot, EduSvg, LessonControls, LessonNotes, Obstacles, SvgNote, sy, useLesson } from './kit';

const OBSTACLES = [
  { id: 'A', vertices: [{ x: 28, y: 10 }, { x: 44, y: 10 }, { x: 44, y: 34 }, { x: 28, y: 34 }] },
  { id: 'B', vertices: [{ x: 56, y: 30 }, { x: 72, y: 30 }, { x: 72, y: 52 }, { x: 56, y: 52 }] },
];

const S: Point = { x: 10, y: 12 };
const T: Point = { x: 90, y: 50 };
const CORNERS: Point[] = [
  { x: 28, y: 34 },
  { x: 44, y: 34 },
  { x: 56, y: 30 },
  { x: 72, y: 30 },
];
const VALID_PATH: Point[] = [S, ...CORNERS, T];
const SLOPE = (T.y - S.y) / (T.x - S.x);
const HIT_A: Point = { x: 28, y: S.y + SLOPE * (28 - S.x) };
const HIT_B: Point = { x: 44, y: S.y + SLOPE * (44 - S.x) };

const STEPS = [
  {
    title: 'محیط و دو نقطه',
    what: 'مبدأ S و مقصد T در یک صفحهٔ دوبعدی با دو مانع چندضلعی قرار دارند.',
    why: 'برای حل مسئله باید هم موانع و هم دو نقطه را بشناسیم.',
    learn: 'مسئله در فضای پیوسته مطرح است؛ نه روی یک شبکهٔ از پیش تعیین‌شده.',
  },
  {
    title: 'خط مستقیم بین S و T',
    what: 'خط مستقیم S تا T کوتاه‌ترین اتصال ممکن از نظر طول است.',
    why: 'اگر مانعی نبود، همین خط جواب بود.',
    learn: 'خط مستقیم معیار مقایسه است، اما همیشه معتبر نیست.',
  },
  {
    title: 'برخورد خط مستقیم با مانع',
    what: 'خط مستقیم از داخل مانع A عبور می‌کند؛ بخش قرمز همان قسمت است.',
    why: 'مسیر معتبر اجازهٔ عبور از داخل هیچ مانعی را ندارد.',
    learn: 'این مسیر نامعتبر است، هرچند از همه کوتاه‌تر است.',
  },
  {
    title: 'چرا این مسیر نامعتبر است؟',
    what: 'هر قسمت از مسیر که داخل یک مانع بیفتد، کل مسیر را نامعتبر می‌کند.',
    why: 'در این مسئله موانع غیرقابل عبورند و فقط فضای آزاد مجاز است.',
    learn: 'باید مسیر را طوری تغییر دهیم که کامل در فضای آزاد بماند.',
  },
  {
    title: 'یک مسیر معتبر',
    what: 'مسیر سبز از کنار موانع می‌پیچد و هیچ مانعی را قطع نمی‌کند.',
    why: 'با دور زدن موانع، مسیر معتبر می‌شود؛ طول آن از خط مستقیم بیشتر است.',
    learn: 'هدف، کوتاه‌ترین مسیر «معتبر» است؛ نه صرفاً کوتاه‌ترین خط.',
  },
  {
    title: 'گوشه‌های تغییر جهت',
    what: 'مسیر در چهار گوشهٔ موانع تغییر جهت می‌دهد؛ این گوشه‌ها با حلقه مشخص شده‌اند.',
    why: 'در کوتاه‌ترین مسیر، تغییر جهت فقط در گوشه‌های محدب موانع رخ می‌دهد.',
    learn: 'به همین دلیل، گوشه‌های موانع مهم‌ترین نقاط برای الگوریتم‌های مسیریابی‌اند.',
  },
];

export default function Module1() {
  const lesson = useLesson(STEPS.length, 1800);
  const i = lesson.idx;
  const step = STEPS[i];

  return (
    <>
      <EduSvg label="محیط دوبعدی با مبدأ، مقصد، موانع و مسیر معتبر">
        <Obstacles obstacles={OBSTACLES} />

        {i >= 1 ? (
          <line
            x1={S.x}
            y1={sy(S)}
            x2={T.x}
            y2={sy(T)}
            stroke={i >= 2 ? 'rgba(176,58,46,0.55)' : C.goldDark}
            strokeWidth={i >= 4 ? 0.4 : 0.55}
            strokeDasharray="1.6 1.1"
          />
        ) : null}

        {i === 2 || i === 3 ? (
          <line x1={HIT_A.x} y1={sy(HIT_A)} x2={HIT_B.x} y2={sy(HIT_B)} stroke={C.red} strokeWidth={1.1} strokeLinecap="round" />
        ) : null}

        {i === 2 || i === 3 ? (
          <SvgNote p={{ x: 36, y: 40 }} text="نامعتبر ✕" color={C.red} size={2.6} />
        ) : null}

        {i >= 4 ? (
          <polyline
            key={`valid-${i}`}
            className={i === 4 ? 'edu-draw' : ''}
            pathLength={100}
            points={VALID_PATH.map((p) => `${p.x},${sy(p)}`).join(' ')}
            fill="none"
            stroke={C.greenMid}
            strokeWidth={1.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {i === 5
          ? CORNERS.map((p, k) => (
              <g key={k}>
                <circle cx={p.x} cy={sy(p)} r={2.1} fill="none" stroke={C.gold} strokeWidth={0.5} />
                <circle cx={p.x} cy={sy(p)} r={1.15} fill={C.gold} stroke={C.ink} strokeWidth={0.18} />
              </g>
            ))
          : null}

        <Dot p={S} color={C.greenMid} r={1.3} label="S" labelColor={C.greenMid} />
        <Dot p={T} color={C.orange} r={1.3} label="T" labelColor={C.orange} />
      </EduSvg>

      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {lesson.idx + 1}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />

      {i >= 4 ? (
        <div className="edu-stats">
          <div className="edu-stat">
            <span>طول خط مستقیم</span>
            <b>{Math.hypot(T.x - S.x, T.y - S.y).toFixed(2)}</b>
          </div>
          <div className="edu-stat">
            <span>طول مسیر معتبر</span>
            <b>
              {VALID_PATH.reduce((sum, p, k) => (k === 0 ? 0 : sum + Math.hypot(p.x - VALID_PATH[k - 1].x, p.y - VALID_PATH[k - 1].y)), 0).toFixed(2)}
            </b>
          </div>
          <div className="edu-stat">
            <span>گوشه‌های تغییر جهت</span>
            <b>۴</b>
          </div>
        </div>
      ) : null}
    </>
  );
}
