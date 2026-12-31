import { Fragment, useMemo, type ReactNode } from 'react';
import { C, LessonControls, LessonNotes, fa, useLesson } from './kit';

const sy = (y: number) => 64 - y;

interface Stage {
  key: string;
  short: string;
  title: string;
  role: string;
}

const STAGES: Stage[] = [
  {
    key: 'env',
    short: 'محیط چندضلعی',
    title: '۱) محیط چندضلعی',
    role: 'مسئله و موانع را تعریف می‌کند: مبدأ، مقصد و گوشه‌های موانع.',
  },
  {
    key: 'cdt',
    short: 'CDT',
    title: '۲) مثلث‌بندی مقید (CDT)',
    role: 'فضای آزاد را به مثلث‌ها تقسیم می‌کند و مرز موانع را حفظ می‌کند (با پالایش، مثلث‌های خوش‌شکل‌تر).',
  },
  {
    key: 'ch',
    short: 'Contraction Hierarchies',
    title: '۳) سلسله‌مراتب انقباضی (CH)',
    role: 'گراف مش را پیش‌پردازش می‌کند، میان‌بر می‌سازد و جست‌وجوی دوطرفهٔ رو به بالا را ممکن می‌کند.',
  },
  {
    key: 'soch',
    short: 'SO-CH',
    title: '۴) SO-CH',
    role: 'وزن میان‌برها را با دید هندسی بهبود می‌دهد تا مسیر اقلیدسی دقیق‌تری به دست آید.',
  },
  {
    key: 'opt',
    short: 'بهینه‌سازی مسیر',
    title: '۵) بهینه‌سازی مسیر (Full-Opt / Greedy-Opt)',
    role: 'مسیر اولیه را با بررسی دید بین رأس‌های آن کوتاه‌تر می‌کند.',
  },
  {
    key: 'final',
    short: 'مسیر نهایی',
    title: '۶) مسیر نهایی',
    role: 'مسیر نهایی (بهینه یا نزدیک به بهینه) با طول مناسب تحویل داده می‌شود.',
  },
];

function MiniSvg({ children }: { children: ReactNode }) {
  return (
    <svg className="edu-stage-svg" viewBox="0 0 100 64" role="img" aria-label="نمای کوچک مرحله">
      <rect x="0" y="0" width="100" height="64" fill="#FCFBF7" />
      {children}
    </svg>
  );
}

function stageIcon(key: string) {
  if (key === 'env') {
    return (
      <MiniSvg>
        <line x1="10" y1={sy(16)} x2="90" y2={sy(52)} stroke={C.red} strokeWidth="0.6" strokeDasharray="1.4 0.9" opacity="0.7" />
        <polygon points="30,22 46,22 46,42 30,42" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.5" />
        <polygon points="60,30 78,30 78,52 60,52" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.5" />
        <polyline points="10,48 30,40 46,40 60,30 78,30 90,12" fill="none" stroke={C.greenMid} strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="10" cy={sy(16)} r="1.6" fill={C.greenMid} />
        <circle cx="90" cy={sy(52)} r="1.6" fill={C.orange} />
      </MiniSvg>
    );
  }
  if (key === 'cdt') {
    const tris: string[] = [
      '4,6 38,6 4,58',
      '38,6 38,58 4,58',
      '62,6 96,6 96,58',
      '62,6 96,58 62,58',
      '38,46 62,46 38,58',
      '62,46 62,58 38,58',
      '38,6 62,6 62,18',
      '38,6 62,18 38,18',
    ];
    const toSvg = (s: string) =>
      s
        .split(' ')
        .map((pair) => {
          const [x, y] = pair.split(',').map(Number);
          return `${x},${64 - y}`;
        })
        .join(' ');
    return (
      <MiniSvg>
        {tris.map((t, k) => (
          <polygon key={k} points={toSvg(t)} fill="rgba(30,122,85,0.08)" stroke="rgba(23,63,53,0.4)" strokeWidth="0.35" />
        ))}
        <rect x="38" y={64 - 46} width="24" height="28" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.6" />
      </MiniSvg>
    );
  }
  if (key === 'ch' || key === 'soch') {
    const verts: Record<string, [number, number]> = {
      A: [16, 46],
      B: [46, 54],
      C: [82, 46],
      D: [16, 16],
      E: [46, 10],
      F: [82, 16],
    };
    const edges: [string, string][] = [
      ['A', 'B'],
      ['B', 'C'],
      ['A', 'D'],
      ['D', 'E'],
      ['E', 'F'],
      ['C', 'F'],
    ];
    return (
      <MiniSvg>
        {edges.map(([a, b], k) => (
          <line key={k} x1={verts[a][0]} y1={sy(verts[a][1])} x2={verts[b][0]} y2={sy(verts[b][1])} stroke={C.green} strokeWidth="0.6" opacity="0.65" />
        ))}
        <line
          x1={verts.D[0]}
          y1={sy(verts.D[1])}
          x2={verts.F[0]}
          y2={sy(verts.F[1])}
          stroke={key === 'soch' ? C.greenMid : C.goldDark}
          strokeWidth={key === 'soch' ? 1.2 : 0.9}
          strokeDasharray={key === 'soch' ? undefined : '1.3 0.8'}
          strokeLinecap="round"
        />
        {Object.entries(verts).map(([name, [x, y]]) => (
          <circle key={name} cx={x} cy={sy(y)} r="1.9" fill={C.green} stroke="#F7F5EF" strokeWidth="0.3" />
        ))}
      </MiniSvg>
    );
  }
  if (key === 'opt') {
    return (
      <MiniSvg>
        <polygon points="36,18 56,18 56,46 36,46" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.5" />
        <polyline points="10,50 36,46 56,46 56,18 90,14" fill="none" stroke={C.muted} strokeWidth="0.7" strokeDasharray="1.3 0.9" />
        <line x1="10" y1={sy(14)} x2="56" y2={sy(46)} stroke={C.greenMid} strokeWidth="0.25" strokeDasharray="0.7 0.5" opacity="0.6" />
        <line x1="10" y1={sy(14)} x2="46" y2={sy(46)} stroke={C.greenMid} strokeWidth="0.25" strokeDasharray="0.7 0.5" opacity="0.6" />
        <polyline points="10,50 56,46 90,14" fill="none" stroke={C.greenMid} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="10" cy={sy(14)} r="1.8" fill={C.greenMid} />
        <circle cx="90" cy={sy(50)} r="1.8" fill={C.orange} />
      </MiniSvg>
    );
  }
  return (
    <MiniSvg>
      <polygon points="30,22 46,22 46,42 30,42" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.5" />
      <polygon points="60,30 78,30 78,52 60,52" fill="rgba(176,58,46,0.18)" stroke={C.red} strokeWidth="0.5" />
      <polyline points="10,48 30,40 46,40 60,30 78,30 90,12" fill="none" stroke={C.greenMid} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="10" cy={sy(16)} r="1.8" fill={C.greenMid} />
      <circle cx="90" cy={sy(52)} r="1.8" fill={C.orange} />
    </MiniSvg>
  );
}

const SUMMARY = [
  { name: 'CH', text: 'جست‌وجوی سریع گراف پس از پیش‌پردازش.' },
  { name: 'SO-CH', text: 'بهبود وزن میان‌برها با استفاده از دید هندسی.' },
  { name: 'Full-Opt / Greedy-Opt', text: 'بهبود مسیر اولیه با بررسی دید؛ Full-Opt کامل‌تر و گران‌تر، Greedy-Opt سبک‌تر.' },
  { name: 'Funnel', text: 'یافتن کوتاه‌ترین مسیر در راهروی مثلثی انتخاب‌شده.' },
];

export default function Module8() {
  const STEPS = useMemo(
    () => [
      {
        title: 'محیط چندضلعی',
        what: 'همه‌چیز از یک محیط دوبعدی با موانع چندضلعی و دو نقطهٔ S و T شروع می‌شود.',
        why: 'مسئلهٔ مسیر اقلیدسی روی همین محیط تعریف می‌شود.',
        learn: 'مرحلهٔ ۱: ورودی مسئله.',
      },
      {
        title: 'مثلث‌بندی مقید (CDT)',
        what: 'فضای آزاد به مثلث‌ها تقسیم می‌شود و مرز موانع حفظ می‌شود.',
        why: 'مش مثلثی، ساختار پایه برای ساختن گراف ناوبری است.',
        learn: 'مرحلهٔ ۲: تبدیل فضای پیوسته به یک ساختار گسسته و قابل پردازش.',
      },
      {
        title: 'سلسله‌مراتب انقباضی (CH)',
        what: 'گراف مش پیش‌پردازش می‌شود، رأس‌ها منقبض می‌شوند و میان‌برها ساخته می‌شوند.',
        why: 'با میان‌برها، جست‌وجوی دوطرفهٔ رو به بالا فقط بخش کوچکی از گراف را می‌بیند.',
        learn: 'مرحلهٔ ۳: پیش‌پردازش برای جست‌وجوی سریع.',
      },
      {
        title: 'SO-CH',
        what: 'وزن میان‌برها با بررسی دید مستقیم دو سر آن‌ها بهبود می‌یابد.',
        why: 'وزن اولیهٔ میان‌بر ممکن است از فاصلهٔ اقلیدسی مستقیم بیشتر باشد.',
        learn: 'مرحلهٔ ۴: دقیق‌تر کردن وزن‌ها با اطلاعات هندسی محیط.',
      },
      {
        title: 'بهینه‌سازی مسیر',
        what: 'Full-Opt یا Greedy-Opt مسیر اولیه را با بررسی دید بین رأس‌های آن کوتاه‌تر می‌کنند.',
        why: 'مسیر خروجی گراف ممکن است از رأس‌های غیرضروری عبور کند.',
        learn: 'مرحلهٔ ۵: بهبود کیفیت هندسی مسیر نهایی.',
      },
      {
        title: 'مسیر نهایی',
        what: 'مسیر نهایی، بهینه یا نزدیک به بهینه، آماده است. هر شش مرحله پشت سر هم فعال شدند.',
        why: 'هر مرحله بخشی از هزینه و دقت را بر عهده دارد تا در نهایت مسیر خوب با محاسبهٔ کم به دست آید.',
        learn: 'مقاله ترکیبی از این مراحل را برای مسیریابی سریع و نزدیک به بهینه روی نقشه‌های بزرگ پیشنهاد می‌کند.',
      },
    ],
    [],
  );

  const lesson = useLesson(STEPS.length, 1900);
  const i = lesson.idx;
  const step = STEPS[i];

  return (
    <>
      <div className="edu-flow" role="list" aria-label="خط لولهٔ روش مقاله">
        {STAGES.map((s, k) => (
          <Fragment key={s.key}>
            <button
              type="button"
              role="listitem"
              className={`edu-flow-node ${k === i ? 'active' : ''} ${k < i ? 'done' : ''}`}
              onClick={() => lesson.go(k)}
            >
              <span className="edu-flow-num">{fa(k + 1)}</span>
              {s.short}
            </button>
            {k < STAGES.length - 1 ? <span className="edu-flow-arrow" aria-hidden="true">←</span> : null}
          </Fragment>
        ))}
      </div>

      <div className="edu-stage-grid">
        {STAGES.map((s, k) => {
          const active = k <= i;
          return (
            <div key={s.key} className={`edu-stage ${active ? 'active' : ''} ${k === i ? 'current' : ''}`}>
              <div className="edu-stage-head">
                <h4>{s.title}</h4>
                <span className="edu-stage-state">{k < i ? 'فعال ✓' : k === i ? 'در حال فعال شدن' : 'هنوز نه'}</span>
              </div>
              {stageIcon(s.key)}
              <p>{s.role}</p>
            </div>
          );
        })}
      </div>

      <LessonControls lesson={lesson} />
      <div className="edu-step-title">
        <span className="edu-step-tag">گام {fa(i + 1)}</span>
        <h4>{step.title}</h4>
      </div>
      <LessonNotes what={step.what} why={step.why} learn={step.learn} />

      <div className="edu-summary">
        <h4>جمع‌بندی نقش هر روش</h4>
        <ul>
          {SUMMARY.map((row) => (
            <li key={row.name}>
              <b dir="ltr">{row.name}</b>
              <span>{row.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="edu-callout">
        این جمع‌بندی، نمای کلی و مفهومی روش مقاله است. این بخش آموزشی، پیاده‌سازی کامل یا بازتولید علمی همهٔ الگوریتم‌های مقاله
        نیست؛ برای اجرای واقعی مراحل روی محیط دلخواه، به «شبیه‌ساز تعاملی» برگردید.
      </div>
    </>
  );
}
