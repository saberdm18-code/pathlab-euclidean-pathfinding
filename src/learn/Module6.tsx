import { C, EduSvg, LessonControls, LessonNotes, Obstacles, SvgNote, fa, useLesson } from './kit';
import { CH_EDGES, CH_SHORTCUTS, CH_V, CH_VERTS, chDist, type ChShortcut } from './chGraph';
import { visibleSegment, type Poly } from './geometry';

function sy(y: number): number {
  return 64 - y;
}

const OBSTACLE: Poly = {
  id: 'M',
  vertices: [
    { x: 32, y: 48 },
    { x: 40, y: 48 },
    { x: 40, y: 54 },
    { x: 32, y: 54 },
  ],
};

const startV = CH_V.G;
const targetV = CH_V.H;
const gh: ChShortcut = CH_SHORTCUTS[1];
const gf: ChShortcut = CH_SHORTCUTS[0];
const ac: ChShortcut = CH_SHORTCUTS[2];

const euclidGF = chDist(CH_V.G, CH_V.F);
const euclidGH = chDist(CH_V.G, CH_V.H);
const ghVisible = visibleSegment(CH_VERTS[CH_V.G], CH_VERTS[CH_V.H], [OBSTACLE]);
const gfVisible = visibleSegment(CH_VERTS[CH_V.G], CH_VERTS[CH_V.F], [OBSTACLE]);
const acVisible = visibleSegment(CH_VERTS[CH_V.A], CH_VERTS[CH_V.C], [OBSTACLE]);

export default function Module6() {
  const STEPS = [
    {
      title: 'گراف و میان‌برها از ماژول قبل',
      what: 'همان گراف ۸ رأس و همان چهار میان‌بر ماژول قبل را داریم. اکنون یک مانع هم اضافه شده است. S = G و T = H.',
      why: 'SO-CH دقیقاً روی همین میان‌برهای CH کار می‌کند و وزن آن‌ها را بهبود می‌دهد.',
      learn: 'SO-CH ساختار CH را عوض نمی‌کند؛ فقط وزن میان‌برها را دقیق‌تر می‌کند.',
    },
    {
      title: 'میان‌بر G-H و وزن اولیهٔ آن',
      what: `میان‌بر G-H وزن ${gh.w.toFixed(2)} دارد. این وزن برابر مجموع مسیر G→E→F→H است.`,
      why: 'CH وزن میان‌بر را از روی مسیر اصلی (G-E-F-H) حساب کرده است.',
      learn: 'وزن اولیهٔ میان‌بر ممکن است از فاصلهٔ مستقیم دو سر آن بیشتر باشد.',
    },
    {
      title: 'بررسی دید مستقیم',
      what: `دو سر میان‌بر G و H همدیگر را می‌بینند (خط سبز). فاصلهٔ مستقیم آن‌ها ${euclidGH.toFixed(2)} است.`,
      why: 'SO-CH فقط وقتی می‌تواند وزن را با فاصلهٔ مستقیم جایگزین کند که مسیر مستقیم بین دو سر میان‌بر در فضای آزاد باشد.',
      learn: 'اطلاعات هندسی محیط به کمک می‌آید: اگر دید مستقیم برقرار باشد، مسیر کوتاه‌تر است.',
    },
    {
      title: 'به‌روزرسانی وزن میان‌بر',
      what: `وزن G-H از ${gh.w.toFixed(2)} به ${euclidGH.toFixed(2)} کاهش یافت. میان‌بر G-F هم از ${gf.w.toFixed(2)} به ${euclidGF.toFixed(2)} به‌روز شد.`,
      why: 'میان‌برها به ترتیب سطح (صعودی) پردازش می‌شوند و وزن‌های به‌روز به میان‌برهای سطح بالاتر منتقل می‌شوند.',
      learn: 'SO-CH وزن میان‌برها را با دید هندسی دقیق‌تر می‌کند، بدون اینکه گراف را تغییر دهد.',
    },
    {
      title: 'همهٔ میان‌برها قابل جایگزینی نیستند',
      what: acVisible
        ? 'دو سر میان‌بر A-C دید مستقیم دارند.'
        : `دو سر میان‌بر A-C دید مستقیم ندارند: مانع جلوی خط مستقیم A→C است. پس وزن آن ${ac.w.toFixed(2)} می‌ماند.`,
      why: 'اگر بین دو سر میان‌بر مانعی باشد، مسیر مستقیم معتبر نیست و جایگزینی آن با خط مستقیم مجاز نیست.',
      learn: 'SO-CH فقط در صورت وجود دید هندسی وزن را عوض می‌کند؛ نه برای هر میان‌بری.',
    },
    {
      title: 'مقایسهٔ مسیر CH و SO-CH',
      what: `مسیر CH از G→E→F→H با طول ${gh.w.toFixed(2)} می‌گذرد، اما مسیر SO-CH مستقیم G→H با طول ${euclidGH.toFixed(2)} است.`,
      why: 'میان‌بر G-H در SO-CH وزن دقیق‌تری گرفته و مسیر نهایی کوتاه‌تر شده است.',
      learn: 'SO-CH با استفاده از دید هندسی، مسیر اقلیدسی بهتری از همان گراف CH به دست می‌دهد.',
    },
  ];

  const lesson = useLesson(STEPS.length, 2400);
  const i = lesson.idx;
  const step = STEPS[i];

  const highlightGH = i === 1 || i === 2 || i === 3 || i === 5;
  const highlightAC = i === 4;
  const showUnderlying = i === 1 || i === 5;
  const showStraight = i === 2 || i === 3 || i === 5;
  const showBlocked = i === 4;

  return (
    <>
      <EduSvg label="بهبود وزن میان‌برها با دید هندسی در SO-CH">
        {/* Original edges */}
        {CH_EDGES.map((e, k) => (
          <line
            key={`e-${k}`}
            x1={CH_VERTS[e.a].x}
            y1={sy(CH_VERTS[e.a].y)}
            x2={CH_VERTS[e.b].x}
            y2={sy(CH_VERTS[e.b].y)}
            stroke={C.green}
            strokeWidth={0.45}
            opacity={0.5}
            strokeLinecap="round"
          />
        ))}

        {/* All shortcuts */}
        {CH_SHORTCUTS.map((s, k) => {
          const isGH = s === gh;
          const isAC = s === ac;
          const dim = (isGH && highlightGH) || (isAC && highlightAC) ? false : i >= 1 && i !== 0;
          return (
            <g key={`sc-${k}`}>
              <line
                x1={CH_VERTS[s.a].x}
                y1={sy(CH_VERTS[s.a].y)}
                x2={CH_VERTS[s.b].x}
                y2={sy(CH_VERTS[s.b].y)}
                stroke={C.goldDark}
                strokeWidth={(isGH && highlightGH) || (isAC && highlightAC) ? 1.0 : 0.65}
                strokeDasharray={isGH && i === 3 ? undefined : '1.3 0.85'}
                opacity={dim ? 0.25 : 0.92}
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* Underlying CH path G-E-F-H */}
        {showUnderlying ? (
          <polyline
            points={[CH_V.G, CH_V.E, CH_V.F, CH_V.H].map((v) => `${CH_VERTS[v].x},${sy(CH_VERTS[v].y)}`).join(' ')}
            fill="none"
            stroke={i === 5 ? C.violet : C.goldDark}
            strokeWidth={0.75}
            strokeDasharray="0.7 0.55"
            opacity={0.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        <Obstacles obstacles={[OBSTACLE]} />

        {/* Straight visibility G-H */}
        {showStraight ? (
          <>
            <line
              x1={CH_VERTS[startV].x}
              y1={sy(CH_VERTS[startV].y)}
              x2={CH_VERTS[targetV].x}
              y2={sy(CH_VERTS[targetV].y)}
              stroke={C.greenMid}
              strokeWidth={1.15}
              strokeLinecap="round"
            />
            {i === 2 ? (
              <SvgNote p={{ x: 50, y: 20.5 }} text={`دید مستقیم ✓  ${euclidGH.toFixed(2)}`} color={C.greenMid} size={2.3} />
            ) : null}
          </>
        ) : null}

        {/* Blocked straight A-C */}
        {showBlocked ? (
          <>
            <line
              x1={CH_VERTS[CH_V.A].x}
              y1={sy(CH_VERTS[CH_V.A].y)}
              x2={CH_VERTS[CH_V.C].x}
              y2={sy(CH_VERTS[CH_V.C].y)}
              stroke={C.red}
              strokeWidth={0.75}
              strokeDasharray="1 0.65"
            />
            <SvgNote p={{ x: 46, y: 43.6 }} text="دید برقرار نیست ✕" color={C.red} size={2.3} />
          </>
        ) : null}

        {/* Weight labels */}
        {i === 0 || i === 1 ? (
          <SvgNote p={{ x: 54, y: 22 }} text={`وزن G–H = ${gh.w.toFixed(2)}`} color={C.goldDark} size={2.3} />
        ) : null}
        {i === 3 ? (
          <SvgNote p={{ x: 50, y: 20.5 }} text={`وزن جدید G–H = ${euclidGH.toFixed(2)}`} color={C.greenMid} size={2.3} />
        ) : null}
        {i === 4 ? (
          <SvgNote p={{ x: 60, y: 39.4 }} text={`وزن A–C = ${ac.w.toFixed(2)} (بدون تغییر)`} color={C.goldDark} size={2.2} />
        ) : null}
        {i === 1 ? (
          <SvgNote p={{ x: 50, y: 25.5 }} text="مسیر G→E→F→H" color={C.goldDark} size={2.1} />
        ) : null}
        {i === 5 ? (
          <>
            <SvgNote p={{ x: 46, y: 27.5 }} text={`CH: ${gh.w.toFixed(2)}`} color={C.violet} size={2.3} dir="ltr" />
            <SvgNote p={{ x: 50, y: 20.5 }} text={`SO-CH: ${euclidGH.toFixed(2)}`} color={C.greenMid} size={2.3} dir="ltr" />
          </>
        ) : null}

        {/* Vertex dots */}
        {CH_VERTS.map((v, k) => (
          <g key={k}>
            <circle
              cx={v.x}
              cy={sy(v.y)}
              r={k === startV || k === targetV ? 1.6 : 1.15}
              fill={k === startV ? C.greenMid : k === targetV ? C.orange : C.green}
              stroke="#F7F5EF"
              strokeWidth={0.25}
            />
            <text
              x={v.x}
              y={sy(v.y) + 3.2}
              fontSize={2.4}
              fontWeight={800}
              fill={C.ink}
              textAnchor="middle"
              stroke="#FCFBF7"
              strokeWidth={0.45}
              paintOrder="stroke"
              style={{ direction: 'ltr', userSelect: 'none' }}
            >
              {v.id}
            </text>
          </g>
        ))}
        <SvgNote p={{ x: CH_VERTS[startV].x, y: CH_VERTS[startV].y - 4.6 }} text="S" color={C.greenMid} size={2.3} />
        <SvgNote p={{ x: CH_VERTS[targetV].x, y: CH_VERTS[targetV].y - 4.6 }} text="T" color={C.orange} size={2.3} />
      </EduSvg>

      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />

      <div className="edu-stats">
        <div className="edu-stat">
          <span>وزن میان‌بر G–H در CH</span>
          <b>{gh.w.toFixed(2)}</b>
        </div>
        <div className="edu-stat">
          <span>فاصلهٔ مستقیم G–H</span>
          <b>{euclidGH.toFixed(2)}</b>
        </div>
        <div className="edu-stat">
          <span>دید G–H</span>
          <b style={{ color: ghVisible ? C.greenMid : C.red }}>{ghVisible ? 'برقرار' : 'مسدود'}</b>
        </div>
        <div className="edu-stat">
          <span>دید G–F / دید A–C</span>
          <b style={{ color: C.ink }}>
            {gfVisible ? '✓' : '✕'} / {acVisible ? '✓' : '✕'}
          </b>
        </div>
        {i === 5 ? (
          <div className="edu-stat">
            <span>بهبود مسیر</span>
            <b>{(((gh.w - euclidGH) / gh.w) * 100).toFixed(1)}٪</b>
          </div>
        ) : null}
      </div>

      <div className="edu-callout">
        شرط مقاله: وزن یک میان‌بر فقط وقتی با فاصلهٔ اقلیدسی جایگزین می‌شود که دو سر آن دید مستقیم داشته باشند؛ در غیر این
        صورت وزن از روی فرزندانش محاسبه می‌شود. در این نمایش، مانع جلوی دید A–C را گرفته است، پس وزن A–C تغییر نمی‌کند.
      </div>
    </>
  );
}
