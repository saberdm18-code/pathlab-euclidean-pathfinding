import { C, EduSvg, LessonControls, LessonNotes, SvgNote, fa, useLesson } from './kit';
import { CH_EDGES, CH_QUERY, CH_RANK, CH_SHORTCUTS, CH_V, CH_VERTS } from './chGraph';

function sy(y: number): number {
  return 64 - y;
}

function distLabelFont(step: boolean): number {
  return step ? 2.2 : 2.2;
}

export default function Module5() {
  const wAG = CH_EDGES.find((e) => (e.a === CH_V.A && e.b === CH_V.G) || (e.a === CH_V.G && e.b === CH_V.A))?.w ?? 0;
  const fwdA = wAG;
  const fwdH = CH_SHORTCUTS[1].w;
  const fwdD = fwdA + CH_SHORTCUTS[3].w;
  const bwdD = CH_EDGES.find((e) => (e.a === CH_V.C && e.b === CH_V.D) || (e.a === CH_V.D && e.b === CH_V.C))?.w ?? 0;
  const bwdA = CH_SHORTCUTS[2].w;

  const STEPS = [
    {
      title: 'گراف اولیه',
      what: 'یک گراف سادهٔ وزن‌دار با ۸ رأس و ۸ یال داریم. وزن هر یال طول اقلیدسی آن است. S = G و T = C.',
      why: 'CH از یک گراف وزن‌دار شروع می‌کند و ترتیب پردازش رأس‌ها را انتخاب می‌کند.',
      learn: 'هدف: پاسخ سریع به پرس‌وجوی S تا T بدون جست‌وجو در کل گراف.',
    },
    {
      title: 'رتبه‌بندی رأس‌ها',
      what: 'به هر رأس یک رتبه داده شد: E=۱، F=۲، G=۳، H=۴، B=۵، C=۶، A=۷، D=۸ (رأس‌های کم‌اهمیت‌تر اول).',
      why: 'رأس‌های کم‌رتبه اول منقبض می‌شوند تا گراف به سمت بالا سلسله‌مراتبی شود.',
      learn: 'رتبه تعیین می‌کند کدام رأس زودتر حذف شود و کدام رأس در انتها بماند.',
    },
    {
      title: 'انقباض رأس E (رتبهٔ ۱)',
      what: `رأس E حذف می‌شود. همسایه‌های آن G و F هستند؛ میان‌بر G-F با وزن ${CH_SHORTCUTS[0].w.toFixed(2)} اضافه می‌شود.`,
      why: 'پس از حذف E، مسیر G→E→F باید همچنان در دسترس باشد؛ میان‌بر وزن مسیر از دست رفته را حفظ می‌کند.',
      learn: 'میان‌بر فقط وقتی ساخته می‌شود که مسیر جایگزین کوتاه‌تری وجود نداشته باشد.',
    },
    {
      title: 'انقباض رأس F (رتبهٔ ۲)',
      what: `رأس F حذف می‌شود. میان‌بر G-H با وزن ${CH_SHORTCUTS[1].w.toFixed(2)} ساخته می‌شود (G→F + F→H).`,
      why: 'مسیر G تا H از میان رأس‌های حذف‌شده حفظ می‌شود.',
      learn: 'میان‌برها می‌توانند به میان‌برهای قبلی متصل شوند؛ وزن‌ها جمع می‌شوند.',
    },
    {
      title: 'ادامهٔ انقباض',
      what: `رأس‌های G، H، B و C هم منقبض می‌شوند. میان‌برهای A-C (${CH_SHORTCUTS[2].w.toFixed(2)}) و A-D (${CH_SHORTCUTS[3].w.toFixed(2)}) اضافه شدند.`,
      why: 'هر بار حذف یک رأس، اتصال کوتاه‌ترین مسیر بین همسایه‌های باقی‌مانده تضمین می‌شود.',
      learn: 'گراف با حذف رأس‌هایی که به آن‌ها نیاز نداریم، کوچک و سلسله‌مراتبی می‌شود.',
    },
    {
      title: 'گراف سلسله‌مراتبی نهایی',
      what: 'فقط یال‌های «رو به بالا» (از رتبهٔ کمتر به بیشتر) نگه داشته می‌شوند؛ میان‌برها طلایی‌اند.',
      why: 'در پرس‌وجو فقط از همین یال‌های رو به بالا استفاده می‌شود؛ به همین دلیل جست‌وجو کوچک می‌ماند.',
      learn: 'CH گراف را طوری پیش‌پردازش می‌کند که جست‌وجو سریع باشد.',
    },
    {
      title: 'جست‌وجوی رو به جلو از S',
      what: `از G به سمت رتبه‌های بالاتر حرکت می‌کنیم: G→A (${fwdA.toFixed(2)})، G→H (${fwdH.toFixed(2)})، A→D (${fwdD.toFixed(2)}) و H→D.`,
      why: 'جست‌وجوی رو به جلو فقط یال‌های رو به بالا را دنبال می‌کند تا به رأس‌های بلندتر برسد.',
      learn: 'هر جست‌وجو فقط بخش کوچکی از گراف را می‌بیند.',
    },
    {
      title: 'جست‌وجوی رو به عقب از T',
      what: `از C در جهت معکوس و رو به بالا حرکت می‌کنیم: C→A (${bwdA.toFixed(2)}) و C→D (${bwdD.toFixed(2)}).`,
      why: 'جست‌وجوی رو به عقب از مقصد، مکمل جست‌وجوی رو به جلو است.',
      learn: 'دو جست‌وجوی کوچک از دو طرف، همدیگر را در یک رأس ملاقات می‌کنند.',
    },
    {
      title: 'ملاقات و مسیر نهایی',
      what: `دو جست‌وجو در رأس A ملاقات می‌کنند: ${fwdA.toFixed(2)} + ${bwdA.toFixed(2)} = ${CH_QUERY.total.toFixed(2)}. میان‌بر A→C به A→B→C باز می‌شود.`,
      why: 'بهترین رأس ملاقات، کوتاه‌ترین مسیر را می‌دهد؛ مسیر با بازگشایی میان‌برها بازیابی می‌شود.',
      learn: 'CH مسیر G→A→B→C را بدون جست‌وجو در کل گراف پیدا کرد.',
    },
  ];

  const lesson = useLesson(STEPS.length, 2300);
  const i = lesson.idx;
  const step = STEPS[i];

  const contracted = new Set<number>(
    i === 2
      ? [CH_V.E]
      : i === 3
        ? [CH_V.E, CH_V.F]
        : i === 4 || i === 5
          ? [CH_V.E, CH_V.F, CH_V.G, CH_V.H, CH_V.B, CH_V.C]
          : [],
  );
  const shortcutsShown =
    i === 2
      ? CH_SHORTCUTS.slice(0, 1)
      : i === 3
        ? CH_SHORTCUTS.slice(0, 2)
        : i >= 4
          ? CH_SHORTCUTS
          : [];
  const baseFaded = i === 4 || i === 5 || i >= 6;
  const showRanks = i >= 1;
  const showUpward = i === 5;
  const showFinalPath = i === 8;

  const forwardDists: Record<number, number> =
    i >= 6 ? { [CH_V.G]: 0, [CH_V.A]: fwdA, [CH_V.H]: fwdH, [CH_V.D]: fwdD } : {};
  const backwardDists: Record<number, number> =
    i >= 7 ? { [CH_V.C]: 0, [CH_V.D]: bwdD, [CH_V.A]: bwdA } : {};

  const forwardEdges =
    i === 6 || i === 7
      ? [
          [CH_V.G, CH_V.A],
          [CH_V.G, CH_V.H],
          [CH_V.A, CH_V.D],
          [CH_V.H, CH_V.D],
        ]
      : [];
  const backwardEdges =
    i === 7 || i === 8
      ? [
          [CH_V.C, CH_V.A],
          [CH_V.C, CH_V.D],
        ]
      : [];

  return (
    <>
      <EduSvg label="گراف نمونه و مراحل ساخت و پرس‌وجوی سلسله‌مراتب انقباضی">
        {/* Original edges */}
        {CH_EDGES.map((e, k) => {
          const dim = contracted.has(e.a) || contracted.has(e.b);
          const up = showUpward || i >= 6;
          return (
            <line
              key={`e-${k}`}
              x1={CH_VERTS[e.a].x}
              y1={sy(CH_VERTS[e.a].y)}
              x2={CH_VERTS[e.b].x}
              y2={sy(CH_VERTS[e.b].y)}
              stroke={C.green}
              strokeWidth={showUpward ? 0.55 : 0.5}
              opacity={baseFaded ? 0.14 : i === 6 || i === 7 ? 0.3 : dim ? 0.28 : 0.85}
              strokeLinecap="round"
              markerEnd={showUpward && up ? 'url(#eduArrowDark)' : undefined}
            />
          );
        })}

        {/* Shortcuts */}
        {shortcutsShown.map((s, k) => {
          const isUpdated = i === 8 && s.a === CH_V.A && s.b === CH_V.C;
          const isPathShortcut = i === 8;
          return (
            <g key={`sc-${k}`}>
              <line
                x1={CH_VERTS[s.a].x}
                y1={sy(CH_VERTS[s.a].y)}
                x2={CH_VERTS[s.b].x}
                y2={sy(CH_VERTS[s.b].y)}
                stroke={C.goldDark}
                strokeWidth={i === 2 || i === 3 ? 0.95 : showUpward ? 0.85 : 0.7}
                strokeDasharray={isPathShortcut ? '1.1 0.8' : i === 2 || i === 3 ? undefined : '1.3 0.85'}
                opacity={i === 8 && !isUpdated ? 0.25 : 0.95}
                strokeLinecap="round"
                markerEnd={showUpward ? 'url(#eduArrowGold)' : undefined}
              />
              {i >= 2 && i <= 4 ? (
                <SvgNote p={s.labelAt} text={s.w.toFixed(2)} color={C.goldDark} size={2.2} dir="ltr" />
              ) : null}
              {i === 5 ? (
                <SvgNote p={s.labelAt} text={s.w.toFixed(2)} color={C.goldDark} size={2.15} dir="ltr" />
              ) : null}
              {i === 8 && isUpdated ? (
                <SvgNote p={s.labelAt} text="میان‌بر A–C" color={C.goldDark} size={2.2} />
              ) : null}
            </g>
          );
        })}

        {/* Step 6/7 search edges */}
        {forwardEdges.map(([a, b], k) => (
          <line
            key={`f-${k}`}
            x1={CH_VERTS[a].x}
            y1={sy(CH_VERTS[a].y)}
            x2={CH_VERTS[b].x}
            y2={sy(CH_VERTS[b].y)}
            stroke={C.greenMid}
            strokeWidth={i === 6 ? 0.95 : 0.7}
            opacity={i === 6 ? 0.95 : 0.45}
            strokeLinecap="round"
            markerEnd={i === 6 ? 'url(#eduArrowGreen)' : undefined}
          />
        ))}
        {backwardEdges.map(([a, b], k) => (
          <line
            key={`b-${k}`}
            x1={CH_VERTS[a].x}
            y1={sy(CH_VERTS[a].y)}
            x2={CH_VERTS[b].x}
            y2={sy(CH_VERTS[b].y)}
            stroke={C.violet}
            strokeWidth={i === 7 ? 0.95 : 0.55}
            strokeDasharray={i === 8 ? '1 0.7' : undefined}
            opacity={i === 7 ? 0.95 : 0.4}
            strokeLinecap="round"
            markerEnd={i === 7 ? 'url(#eduArrowViolet)' : undefined}
          />
        ))}

        {/* Final unpacked path */}
        {showFinalPath ? (
          <>
            <polyline
              pathLength={100}
              className="edu-draw"
              points={[CH_V.G, CH_V.A, CH_V.B, CH_V.C]
                .map((v) => `${CH_VERTS[v].x},${sy(CH_VERTS[v].y)}`)
                .join(' ')}
              fill="none"
              stroke={C.greenMid}
              strokeWidth={1.15}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx={CH_VERTS[CH_QUERY.meet].x} cy={sy(CH_VERTS[CH_QUERY.meet].y)} r={2.3} fill="none" stroke={C.gold} strokeWidth={0.5} />
            <SvgNote p={{ x: 50, y: 35 }} text={`مسیر نهایی = ${CH_QUERY.total.toFixed(2)}`} color={C.greenMid} size={2.6} />
          </>
        ) : null}

        {/* Vertices, names, ranks, distances */}
        {CH_VERTS.map((v, k) => {
          const p = { x: v.x, y: v.y };
          const isC = contracted.has(k) && !showFinalPath;
          const isStart = k === CH_QUERY.start;
          const isTarget = k === CH_QUERY.target;
          return (
            <g key={k}>
              <circle
                cx={p.x}
                cy={sy(p.y)}
                r={isStart || isTarget ? 1.6 : isC ? 0.9 : 1.25}
                fill={isC ? '#9fb0a9' : isStart ? C.greenMid : isTarget ? C.orange : C.green}
                opacity={isC ? 0.65 : 1}
                stroke="#F7F5EF"
                strokeWidth={0.25}
              />
              <text
                x={p.x}
                y={sy(p.y) + 3.2}
                fontSize={2.5}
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
              {showRanks ? (
                <g>
                  <circle cx={p.x + 3} cy={sy(p.y) - 2.8} r={1.3} fill={C.gold} stroke="#FCFBF7" strokeWidth={0.2} />
                  <text
                    x={p.x + 3}
                    y={sy(p.y) - 2.05}
                    fontSize={1.8}
                    fontWeight={800}
                    fill={C.ink}
                    textAnchor="middle"
                    style={{ direction: 'ltr', userSelect: 'none' }}
                  >
                    {fa(CH_RANK[k])}
                  </text>
                </g>
              ) : null}
              {forwardDists[k] !== undefined ? (
                <text
                  x={p.x - 3.2}
                  y={sy(p.y) - 2.1}
                  fontSize={distLabelFont(true)}
                  fontWeight={800}
                  fill={C.greenMid}
                  textAnchor="end"
                  stroke="#FCFBF7"
                  strokeWidth={0.4}
                  paintOrder="stroke"
                  style={{ direction: 'ltr', userSelect: 'none' }}
                >
                  {forwardDists[k].toFixed(2)}
                </text>
              ) : null}
              {backwardDists[k] !== undefined ? (
                <text
                  x={p.x - 3.2}
                  y={sy(p.y) + 0.7}
                  fontSize={distLabelFont(true)}
                  fontWeight={800}
                  fill={C.violet}
                  textAnchor="end"
                  stroke="#FCFBF7"
                  strokeWidth={0.4}
                  paintOrder="stroke"
                  style={{ direction: 'ltr', userSelect: 'none' }}
                >
                  {backwardDists[k].toFixed(2)}
                </text>
              ) : null}
              {isStart && i <= 5 ? <SvgNote p={{ x: p.x, y: p.y + 6.2 }} text="S" color={C.greenMid} size={2.3} /> : null}
              {isTarget && i <= 5 ? <SvgNote p={{ x: p.x, y: p.y + 6.2 }} text="T" color={C.orange} size={2.3} /> : null}
            </g>
          );
        })}

        {/* small legend */}
        {i >= 1 && i <= 5 ? (
          <g>
            <line x1={3} y1={59.5} x2={8} y2={59.5} stroke={C.goldDark} strokeWidth={0.7} strokeDasharray="1.2 0.8" />
            <text x={9.5} y={60.3} fontSize={2.1} fill={C.goldDark} textAnchor="start">میان‌بر</text>
          </g>
        ) : null}
        {i === 6 || i === 7 ? (
          <g>
            <line x1={3} y1={59.5} x2={8} y2={59.5} stroke={C.greenMid} strokeWidth={0.8} />
            <text x={9.5} y={60.3} fontSize={2.1} fill={C.greenMid} textAnchor="start">جلو</text>
            <line x1={20} y1={59.5} x2={25} y2={59.5} stroke={C.violet} strokeWidth={0.8} />
            <text x={26.5} y={60.3} fontSize={2.1} fill={C.violet} textAnchor="start">عقب</text>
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
          <span>رأس‌ها</span>
          <b>۸</b>
        </div>
        <div className="edu-stat">
          <span>یال‌های اصلی</span>
          <b>۸</b>
        </div>
        <div className="edu-stat">
          <span>میان‌برها</span>
          <b>{fa(shortcutsShown.length)}</b>
        </div>
        {i >= 6 ? (
          <div className="edu-stat">
            <span>بهترین مسیر یافت‌شده</span>
            <b>{CH_QUERY.total.toFixed(2)}</b>
          </div>
        ) : null}
      </div>

      <div className="edu-callout">
        این گراف ۸ رأسی یک مثال آموزشی است. مراحل انقباض و وزن‌ها با محاسبهٔ سادهٔ همین گراف به دست آمده‌اند؛ برای اجرای واقعی
        CH روی مش محیط، از «شبیه‌ساز تعاملی» استفاده کنید.
      </div>
    </>
  );
}
