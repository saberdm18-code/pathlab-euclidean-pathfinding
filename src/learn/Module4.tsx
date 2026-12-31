import type { Point } from '../geometry/types';
import { C, EduSvg, LessonControls, LessonNotes, Obstacles, fa, useLesson } from './kit';
import { COARSE_MESH, DEMO_ENV, REFINED_MESH, type DemoMesh } from './demoMeshes';

function angleAt(u: Point, v: Point, w: Point): number {
  const ax = u.x - v.x;
  const ay = u.y - v.y;
  const bx = w.x - v.x;
  const by = w.y - v.y;
  const den = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (den === 0) return 0;
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / den));
  return (Math.acos(cos) * 180) / Math.PI;
}

function triangleMinAngle(pts: number[][]): number {
  const p: Point[] = pts.map(([x, y]) => ({ x, y }));
  if (p.length < 3) return 0;
  return Math.min(angleAt(p[1], p[0], p[2]), angleAt(p[0], p[1], p[2]), angleAt(p[0], p[2], p[1]));
}

function triPoints(pts: number[][]): string {
  return pts.map(([x, y]) => `${x},${64 - y}`).join(' ');
}

const SKINNY = new Set(
  COARSE_MESH.triangles.map((t, i) => ({ i, blocked: t.blocked, angle: triangleMinAngle(t.p) })).filter((t) => !t.blocked && t.angle < 15).map((t) => t.i),
);

function MeshLayer({
  mesh,
  faded = false,
  highlight,
  showSteiner = false,
}: {
  mesh: DemoMesh;
  faded?: boolean;
  highlight?: Set<number>;
  showSteiner?: boolean;
}) {
  return (
    <g opacity={faded ? 0.35 : 1}>
      {mesh.triangles.map((t, k) => {
        const hi = highlight?.has(k) ?? false;
        return (
          <polygon
            key={k}
            points={triPoints(t.p)}
            fill={hi ? 'rgba(213,168,91,0.62)' : t.blocked ? 'rgba(176,58,46,0.18)' : 'rgba(30,122,85,0.07)'}
            stroke={hi ? C.goldDark : 'rgba(23,63,53,0.32)'}
            strokeWidth={hi ? 0.3 : 0.13}
            strokeLinejoin="round"
          />
        );
      })}
      {showSteiner
        ? mesh.steiner.map(([x, y], k) => (
            <circle key={k} cx={x} cy={64 - y} r={0.9} fill={C.gold} stroke={C.ink} strokeWidth={0.22} />
          ))
        : null}
    </g>
  );
}

export default function Module4() {
  const STEPS = [
    {
      title: 'محیط و موانع',
      what: 'یک محیط ساده با دو مانع مستطیلی داریم؛ فضای آزاد همه‌جا به‌جز داخل موانع است.',
      why: 'مثلث‌بندی باید فقط فضای آزاد را پوشش دهد و مرز موانع را دقیقاً رعایت کند.',
      learn: 'ورودی مثلث‌بندی، موانع و مرزهای آن‌هاست.',
    },
    {
      title: 'تقسیم فضای آزاد به مثلث‌ها',
      what: `فضای آزاد به ${fa(COARSE_MESH.triangleCount)} مثلث تقسیم شد (${fa(COARSE_MESH.freeCount)} مثلث آزاد و بقیه داخل موانع).`,
      why: 'مثلث‌ها ساختار ساده و قابل پردازشی می‌سازند که همهٔ فضای آزاد را می‌پوشاند.',
      learn: 'مثلث‌بندی، فضای پیوسته را به قطعات کوچک و قابل مدیریت تبدیل می‌کند.',
    },
    {
      title: 'حفظ مرز موانع (یال‌های اجباری)',
      what: 'ضلع‌های موانع (خطوط قرمز پررنگ) دقیقاً در مش وجود دارند و هیچ مثلثی از آن‌ها عبور نمی‌کند.',
      why: 'این‌ها «یال‌های اجباری» مثلث‌بندی مقید دِلونی (CDT) هستند.',
      learn: 'CDT برخلاف مثلث‌بندی معمولی، مرز موانع را قربانی خوش‌شکلی مثلث‌ها نمی‌کند.',
    },
    {
      title: 'محیط به‌صورت مش مثلثی',
      what: 'مثلث‌های سبز در فضای آزادند و مثلث‌های قرمز داخل موانع قرار دارند.',
      why: 'برای مسیریابی فقط از مثلث‌های آزاد استفاده می‌کنیم؛ آن‌ها فضای عبور را نشان می‌دهند.',
      learn: 'از این مش می‌توان گراف ناوبری ساخت: رأس‌ها و یال‌های بین مثلث‌های آزاد.',
    },
    {
      title: 'مثلث‌های باریک و کم‌کیفیت',
      what: `بعضی مثلث‌های آزاد بسیار کشیده‌اند (طلایی)؛ کمینه زاویهٔ مش ${COARSE_MESH.minAngle.toFixed(2)}° است.`,
      why: 'مثلث‌های باریک باعث خطای عددی و مسیرهای ناهموار می‌شوند.',
      learn: 'مثلث‌بندی درشت می‌تواند مثلث‌های کم‌کیفیت داشته باشد؛ به همین دلیل پالایش لازم است.',
    },
    {
      title: 'بهبود مش با نقاط اشتاینر',
      what: `${fa(REFINED_MESH.steinerCount)} نقطهٔ اشتاینر (نقاط طلایی) اضافه شد؛ اکنون مش ${fa(REFINED_MESH.triangleCount)} مثلث دارد و کمینه زاویه ${REFINED_MESH.minAngle.toFixed(2)}° است.`,
      why: 'درج نقاط جدید، مثلث‌های باریک را به مثلث‌های خوش‌شکل‌تر تقسیم می‌کند.',
      learn: 'پالایش کیفیت مش را بهتر می‌کند، اما تعداد مثلث‌ها و رأس‌ها را هم بیشتر می‌کند.',
    },
  ];

  const lesson = useLesson(STEPS.length, 2400);
  const i = lesson.idx;
  const step = STEPS[i];

  return (
    <>
      <EduSvg label="مثلث‌بندی مقید محیط و پالایش با نقاط اشتاینر">
        {i === 0 ? <Obstacles obstacles={DEMO_ENV.obstacles} /> : null}

        {i === 1 || i === 3 ? <MeshLayer mesh={COARSE_MESH} /> : null}

        {i === 2 ? (
          <>
            <MeshLayer mesh={COARSE_MESH} faded />
            {DEMO_ENV.obstacles.map((o) => (
              <polygon
                key={o.id}
                points={o.vertices.map((p) => `${p.x},${64 - p.y}`).join(' ')}
                fill="none"
                stroke={C.red}
                strokeWidth={0.75}
                strokeLinejoin="round"
              />
            ))}
          </>
        ) : null}

        {i === 4 ? <MeshLayer mesh={COARSE_MESH} highlight={SKINNY} /> : null}

        {i === 5 ? <MeshLayer mesh={REFINED_MESH} showSteiner /> : null}

        {i === 3 || i === 4 || i === 5 ? (
          <g>
            <rect x={3} y={4.8} width={3} height={2.4} fill="rgba(30,122,85,0.25)" stroke="rgba(23,63,53,0.4)" strokeWidth={0.12} />
            <text x={7.2} y={6.8} fontSize={2.2} fill={C.ink} textAnchor="start" style={{ direction: 'ltr' }}>free</text>
            <rect x={3} y={8.6} width={3} height={2.4} fill="rgba(176,58,46,0.28)" stroke="rgba(23,63,53,0.4)" strokeWidth={0.12} />
            <text x={7.2} y={10.6} fontSize={2.2} fill={C.red} textAnchor="start" style={{ direction: 'ltr' }}>obstacle</text>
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
          <span>مثلث‌ها</span>
          <b>{fa(i >= 5 ? REFINED_MESH.triangleCount : COARSE_MESH.triangleCount)}</b>
        </div>
        <div className="edu-stat">
          <span>مثلث‌های آزاد</span>
          <b>{fa(i >= 5 ? REFINED_MESH.freeCount : COARSE_MESH.freeCount)}</b>
        </div>
        <div className="edu-stat">
          <span>نقاط اشتاینر</span>
          <b>{fa(i >= 5 ? REFINED_MESH.steinerCount : 0)}</b>
        </div>
        <div className="edu-stat">
          <span>کمینه زاویه</span>
          <b>{(i >= 5 ? REFINED_MESH.minAngle : COARSE_MESH.minAngle).toFixed(2)}°</b>
        </div>
      </div>

      <div className="edu-callout">
        این نمایش مفهومی است: دو مش (درشت و پالایش‌شده) از پیش روی همین محیط نمونه محاسبه شده‌اند تا ایدهٔ CDT و پالایش دیده
        شود. در شبیه‌ساز اصلی با برگهٔ «شبیه‌ساز تعاملی» می‌توانید CDT و پالایش روپرت را روی محیط دلخواه اجرا کنید.
      </div>
    </>
  );
}
