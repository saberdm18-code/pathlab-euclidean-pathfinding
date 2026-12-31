import { useEffect, useRef, useState, type ComponentType } from 'react';
import { fa } from './kit';
import Module1 from './Module1';
import Module2 from './Module2';
import Module3 from './Module3';
import Module4 from './Module4';
import Module5 from './Module5';
import Module6 from './Module6';
import Module7 from './Module7';
import Module8 from './Module8';

interface ModuleDef {
  id: string;
  short: string;
  title: string;
  sub: string;
  Comp: ComponentType;
}

const MODULES: ModuleDef[] = [
  {
    id: 'problem',
    short: 'مسئله چیست؟',
    title: 'مسئله چیست؟ — Euclidean Shortest Path',
    sub: 'مبدأ، مقصد، موانع و تفاوت مسیر مستقیم با مسیر معتبر را می‌بینیم.',
    Comp: Module1,
  },
  {
    id: 'previous',
    short: 'روش‌های قبلی',
    title: 'روش‌های قبلی و محدودیت آن‌ها',
    sub: 'سه ایدهٔ آشنای پیشین: گراف دید، دایکسترای پیوسته و FPTAS — با نگاه ساده و تصویری.',
    Comp: Module2,
  },
  {
    id: 'scale',
    short: 'چالش مقیاس‌پذیری',
    title: 'چالش مقیاس‌پذیری',
    sub: 'چرا روش‌هایی که روی نقشه‌های کوچک خوب کار می‌کنند، روی نقشه‌های بزرگ به مشکل می‌خورند.',
    Comp: Module3,
  },
  {
    id: 'cdt',
    short: 'مثلث‌بندی فضا (CDT)',
    title: 'مثلث‌بندی فضا — CDT',
    sub: 'تقسیم فضای آزاد به مثلث‌ها، حفظ مرز موانع و بهبود کیفیت مش با نقاط اشتاینر.',
    Comp: Module4,
  },
  {
    id: 'ch',
    short: 'سلسله‌مراتب انقباضی (CH)',
    title: 'سلسله‌مراتب انقباضی — Contraction Hierarchies (CH)',
    sub: 'مهم‌ترین ماژول: انقباض رأس‌ها، ساخت میان‌بر و پرس‌وجوی دوطرفهٔ رو به بالا روی یک گراف ۸ رأسی.',
    Comp: Module5,
  },
  {
    id: 'soch',
    short: 'بهبود مسیر (SO-CH)',
    title: 'بهبود مسیر — SO-CH',
    sub: 'چگونه دید هندسی بین دو سر میان‌بر، وزن آن را بهتر می‌کند — و چه زمانی اجازهٔ این کار وجود ندارد.',
    Comp: Module6,
  },
  {
    id: 'optimize',
    short: 'بهینه‌سازی نهایی مسیر',
    title: 'بهینه‌سازی نهایی مسیر — Full-Opt, Greedy-Opt, Funnel',
    sub: 'سه روش برای کوتاه‌تر کردن مسیر اولیه، کنار هم و گام‌به‌گام.',
    Comp: Module7,
  },
  {
    id: 'summary',
    short: 'جمع‌بندی روش مقاله',
    title: 'جمع‌بندی روش مقاله',
    sub: 'نمای کلی خط لوله: محیط چندضلعی ← CDT ← CH ← SO-CH ← بهینه‌سازی ← مسیر نهایی.',
    Comp: Module8,
  },
];

export default function LearnSection({ onBackToSim }: { onBackToSim: () => void }) {
  const [active, setActive] = useState(0);
  const sectionRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [active]);

  const m = MODULES[active];
  const Comp = m.Comp;

  const go = (k: number) => setActive(Math.max(0, Math.min(MODULES.length - 1, k)));

  return (
    <section className="learn-section" ref={sectionRef} aria-label="بخش اول: آشنایی با مسئله و روش مقاله">
      <div className="learn-head">
        <div className="learn-head-text">
          <span className="learn-eyebrow">بخش اول • آموزش تصویری و تعاملی</span>
          <h2>بخش اول: آشنایی با مسئله و روش مقاله</h2>
          <p className="learn-sub">
            یادگیری تصویری و تعاملی الگوریتم‌های مقاله <span dir="ltr">Scalable Ultrafast Almost-optimal Euclidean Shortest Paths</span>
          </p>
        </div>
        <button type="button" className="btn btn-gold" onClick={onBackToSim}>
          بازگشت به شبیه‌ساز اصلی
        </button>
      </div>

      <div className="learn-progress">
        <div className="learn-progress-head">
          <span>
            ماژول <b>{fa(active + 1)}</b> از <b>{fa(MODULES.length)}</b>
          </span>
          <span className="hint">آموزش مفهومی و گام‌به‌گام • بدون نیاز به دانش برنامه‌نویسی</span>
        </div>
        <div className="learn-stepper" role="tablist" aria-label="فهرست ماژول‌ها">
          {MODULES.map((mod, k) => (
            <button
              key={mod.id}
              type="button"
              role="tab"
              aria-selected={k === active}
              className={`learn-step-btn ${k === active ? 'current' : ''} ${k < active ? 'done' : ''}`}
              onClick={() => go(k)}
              title={mod.title}
            >
              <span className="num">{k < active ? '✓' : fa(k + 1)}</span>
              <span>{mod.short}</span>
            </button>
          ))}
        </div>
        <div className="edu-progress" aria-hidden="true">
          <div className="edu-progress-fill" style={{ width: `${(active / (MODULES.length - 1)) * 100}%` }} />
        </div>
      </div>

      <article className="edu-card" key={m.id}>
        <div className="edu-head">
          <div className="edu-head-text">
            <span className="edu-step-tag">ماژول {fa(active + 1)} از {fa(MODULES.length)}</span>
            <h3>{m.title}</h3>
            <p>{m.sub}</p>
          </div>
          <span className="edu-badge">نمایش مفهومی و آموزشی</span>
        </div>

        <Comp />

        <div className="edu-module-nav">
          <button type="button" className="btn btn-ghost" onClick={() => go(active - 1)} disabled={active === 0}>
            ماژول قبلی
          </button>
          {active < MODULES.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={() => go(active + 1)}>
              ماژول بعدی: {MODULES[active + 1].short}
            </button>
          ) : (
            <button type="button" className="btn btn-gold" onClick={onBackToSim}>
              پایان بخش اول — بازگشت به شبیه‌ساز اصلی
            </button>
          )}
        </div>
      </article>

      <div className="notice">
        این بخش، «بخش اول» آموزشی و مفهومی است و پیاده‌سازی کامل یا بازتولید علمی همهٔ الگوریتم‌های مقاله نیست. نمایش‌ها با
        محیط‌های کوچک و نمونه ساده شده‌اند تا ایدهٔ اصلی روش دیده شود. برای اجرای واقعی الگوریتم‌ها و مقایسهٔ عددی روی یک محیط
        دلخواه، از شبیه‌ساز اصلی استفاده کنید.
      </div>
    </section>
  );
}
