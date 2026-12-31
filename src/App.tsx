import { useEffect, useMemo, useRef, useState } from 'react';
import type { Environment } from './geometry/types';
import { defaultEnvironment } from './data/environment';
import { DEFAULT_SETTINGS, type SimSettings } from './algorithms/prereq';
import {
  METHOD_MAP,
  computeOptimal,
  runMethod,
  type MethodId,
  type MethodInfo,
} from './algorithms/registry';
import type { PhaseKey, RunMetrics, Trace } from './algorithms/types';
import SimCanvas from './components/SimCanvas';
import MethodPicker from './components/MethodPicker';
import Controls from './components/Controls';
import StepPanel from './components/StepPanel';
import EnvironmentPanel from './components/EnvironmentPanel';
import ComparisonPanel from './components/ComparisonPanel';
import PaperResultsPanel from './components/PaperResultsPanel';
import LearnSection from './learn/LearnSection';

type Tab = 'learn' | 'sim' | 'compare' | 'paper' | 'about';

const TABS: { id: Tab; label: string }[] = [
  { id: 'learn', label: 'بخش اول' },
  { id: 'sim', label: 'شبیه‌ساز تعاملی' },
  { id: 'compare', label: 'مقایسهٔ واقعی روش‌ها' },
  { id: 'paper', label: 'نتایج مقاله (PDF)' },
  { id: 'about', label: 'درباره، معماری و محدودیت‌ها' },
];

function badgeClass(info: MethodInfo): string {
  if (info.badge === 'دقیق') return 'badge badge-exact';
  if (info.badge === 'پیاده‌سازی مقاله') return 'badge badge-paper';
  if (info.badge === 'کمکی') return 'badge badge-extra';
  return 'badge badge-edu';
}

function statChips(metrics: RunMetrics): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (metrics.pathLength !== undefined) out.push({ label: 'طول مسیر', value: metrics.pathLength.toFixed(3) });
  if (metrics.lowerBoundLength !== undefined) out.push({ label: 'کران پایین', value: metrics.lowerBoundLength.toFixed(3) });
  if (metrics.qualityPct !== undefined) out.push({ label: 'کیفیت نسبت به بهینه', value: `${metrics.qualityPct.toFixed(2)}٪` });
  if (metrics.buildTimeMs !== undefined) out.push({ label: 'ساخت ساختار', value: `${metrics.buildTimeMs.toFixed(2)} ms` });
  if (metrics.prepTimeMs !== undefined && metrics.prepTimeMs > 0) out.push({ label: 'پیش‌پردازش', value: `${metrics.prepTimeMs.toFixed(2)} ms` });
  if (metrics.queryTimeMs !== undefined) out.push({ label: 'پرس‌وجو', value: `${metrics.queryTimeMs.toFixed(3)} ms` });
  if (metrics.vertices !== undefined) out.push({ label: 'رأس‌ها', value: String(metrics.vertices) });
  if (metrics.edges !== undefined) out.push({ label: 'یال‌ها', value: String(metrics.edges) });
  if (metrics.shortcuts !== undefined && metrics.shortcuts > 0) out.push({ label: 'میان‌بُرها', value: String(metrics.shortcuts) });
  if (metrics.visibilityChecks !== undefined) out.push({ label: 'بررسی دید', value: String(metrics.visibilityChecks) });
  if (metrics.searchOps !== undefined) out.push({ label: 'عملیات جست‌وجو', value: String(metrics.searchOps) });
  if (metrics.triangles !== undefined) out.push({ label: 'مثلث‌ها', value: String(metrics.triangles) });
  if (metrics.freeTriangles !== undefined) out.push({ label: 'مثلث آزاد', value: String(metrics.freeTriangles) });
  if (metrics.steinerPoints !== undefined) out.push({ label: 'نقاط اشتاینر', value: String(metrics.steinerPoints) });
  if (metrics.minAngleDeg !== undefined) out.push({ label: 'کمینه زاویه', value: `${metrics.minAngleDeg.toFixed(2)}°` });
  return out;
}

function AboutPanel() {
  return (
    <section className="about-panel">
      <div className="about-grid">
        <article className="info-card">
          <h3>این شبیه‌ساز چه کاری انجام می‌دهد؟</h3>
          <p>
            این وب‌سایت یک محیط محاسباتی واقعی برای مقالهٔ «Scalable Ultrafast Almost-optimal Euclidean Shortest Paths» (Funke و
            همکاران، IJCAI 2024) است. هیچ مرحله‌ای با تصویر ثابت یا انیمیشن تزئینی جایگزین نشده است؛ هر مثلث، یال، میان‌بُر، رأس
            صف، بررسی دید و مسیر از اجرای الگوریتم‌ها روی داده‌های واقعی محیط تولید می‌شود.
          </p>
          <ul>
            <li>مثلث‌بندی مقید دِلونی به‌صورت افزایشی با بازیابی یال‌های اجباری و قانونی‌سازی دِلونی، سپس پالایش روپرت.</li>
            <li>ساخت گراف مش با یال‌های مجاز/غیرمجاز و وزن اقلیدسی واقعی.</li>
            <li>CH با ترتیب انقباض مبتنی بر اختلاف یال، شاهدجویی دقیق، میان‌بُر با رأس پرش و بازگشایی بازگشتی.</li>
            <li>SO-CH با به‌روزرسانی وزن میان‌برها به ترتیب صعودی سطح و بررسی دید واقعی.</li>
            <li>Full-Opt و Greedy-Opt با گراف دید محدود به رأس‌های مسیر و بررسی دید از طریق پیمایش مثلث‌بندی.</li>
            <li>Funnel با استخراج راهروی مثلثی، کانال ساده، مرزهای چپ/راست و اجرای زندهٔ الگوریتم قیف.</li>
            <li>کران پایین با ساده‌سازی واقعی موانع، گراف دید نمونهٔ ساده‌شده و دایکسترا.</li>
          </ul>
        </article>

        <article className="info-card">
          <h3>معماری ماژولار</h3>
          <ul className="arch-list">
            <li><code>src/geometry/</code> — انواع هندسی، گزاره‌ها، چندضلعی‌ها، CDT و پالایش، گراف مش، بررسی دید.</li>
            <li><code>src/algorithms/</code> — دایکسترا/A*، گراف دید، CH، SO-CH، بهینه‌سازها، قیف، کران پایین، سازندگان رد مرحله‌ای، رجیستری و مقایسه.</li>
            <li><code>src/data/</code> — محیط پیش‌فرض و پیش‌تنظیم‌ها، اعداد استخراج‌شده از مقاله.</li>
            <li><code>src/components/</code> — بوم SVG، انتخاب روش، کنترل‌ها، پنل مرحله، پنل محیط، مقایسه، نمودارها، نتایج مقاله.</li>
            <li><code>src/algorithms/registry.test.ts</code> و تست‌های هندسی — اجرای واقعی همهٔ روش‌ها، بررسی برخورد، وزن‌ها و تغییر محیط.</li>
          </ul>
          <p className="hint">
            اجرای تست‌ها: <code>npm test</code> • بررسی نوع‌ها: <code>npm run typecheck</code> • ساخت: <code>npm run build</code>
          </p>
        </article>
      </div>

      <article className="info-card limitations-card">
        <h3>محدودیت‌های شفاف پیاده‌سازی</h3>
        <p>برای رعایت صداقت علمی، موارد زیر صریحاً اعلام می‌شوند:</p>
        <ol>
          <li>
            <b>روش‌های پیشین:</b> Visibility Graph دقیق است. اما «دایکسترای پیوسته» یک تقریب شبکه‌ای آموزشی است، نه الگوریتم دقیق
            Mitchell یا Hershberger–Suri. «FPTAS» نسخهٔ ساده‌شدهٔ گسسته‌سازی مرزی است، نه گراف دقیق حفظ‌کنندهٔ مسیر Aleksandrov.
            «Polyanya» در این شبیه‌ساز A* روی گراف مش است (نه حالت‌های بازه‌ای any-angle)، «Polyanya + CPD» جدول همه‌جفت روی همهٔ
            رأس‌های مش است (نه CPD دقیق روی رئوس محدب)، و «محاسبهٔ آنلاین» گراف دید تنبل آموزشی است (نه پیاده‌سازی دقیق
            Hechenberger). این برچسب‌ها در فهرست روش‌ها، جدول مقایسه و پنل هر روش نمایش داده می‌شوند.
          </li>
          <li>
            <b>CDT و پالایش:</b> پیاده‌سازی از CGAL استفاده نمی‌کند؛ گزاره‌های هندسی با اپسیلون ممیز شناور هستند. پالایش نسخهٔ
            منطبق روپرت است: در صورت نقض یال اجباری، یال در نقطهٔ میانی شکسته می‌شود، اما یال‌های کوتاه‌تر از حد مجاز شکسته
            نمی‌شوند و درج نقاط اشتاینر با سقف و آستانهٔ کمینه زاویه متوقف می‌شود.
          </li>
          <li>
            <b>قیف (Funnel):</b> راهرو به‌صورت اجتماع مثلث‌های آزادِ مسیر و سپس انتخاب یک کانال سادهٔ مثلثی از گراف دوگان
            استخراج می‌شود. این کانال زیرمجموعه‌ای از راهروی کامل است؛ بنابراین مسیر قیف در همهٔ حالت‌ها (به‌ویژه وقتی یک رأس
            بهینه روی مرز یک مثلث خارج از کانال باشد) ممکن است بهینهٔ مطلق نباشد، هرچند در محیط پیش‌فرض به طول بهینه رسیده است.
          </li>
          <li>
            <b>کران پایین:</b> آستانهٔ حذف رأس در مقاله ۹۵٪ (و ۹۹٫۵٪ برای چندضلعی‌های بزرگ) است. روی موانع کوچک این محیط، آن
            آستانه همهٔ چندضلعی‌ها را حذف می‌کند؛ بنابراین مقدار پیش‌فرض ۴۰٪ است و در پنل محیط قابل تنظیم و برچسب‌گذاری شده است.
          </li>
          <li>
            <b>دامنهٔ ورودی:</b> در مقاله مبدأ و مقصد روی رأس‌های موانع قرار دارند. محیط پیش‌فرض نیز از همین دامنه استفاده
            می‌کند؛ اگر کاربر s یا t را به فضای آزاد بکشد، شبیه‌ساز آن را به‌عنوان رأس پرس‌وجو به مثلث‌بندی اضافه می‌کند. این یک
            توسعهٔ فراتر از دامنهٔ مقاله است و در پنل محیط و راهنمای بوم نیز اعلام شده است.
          </li>
          <li>
            <b>زمان‌ها:</b> همهٔ زمان‌ها در JavaScript مرورگر اندازه‌گیری می‌شوند و با اعداد C++/CGAL مقاله قابل مقایسهٔ مستقیم
            نیستند. اعداد مقاله در پنل جداگانه و با ذکر منبع نمایش داده می‌شوند.
          </li>
          <li>
            <b>مقیاس:</b> محیط پیش‌فرض ۱۰۰×۶۴ با چند مانع است؛ نمونه‌های مقاله (تا ۱۵٫۴ میلیون رأس) در مرورگر قابل اجرا نیستند و
            شبیه‌ساز ادعای اجرای آن‌ها را ندارد.
          </li>
        </ol>
      </article>

      <article className="info-card">
        <h3>مقالهٔ مرجع</h3>
        <p>
          D. Funke, et al. «Scalable Ultrafast Almost-optimal Euclidean Shortest Paths». Proceedings of the Thirty-Third International
          Joint Conference on Artificial Intelligence (IJCAI 2024). همهٔ اعداد پنل «نتایج مقاله» از جدول‌های ۱ تا ۱۰ همین PDF
          استخراج شده‌اند.
        </p>
      </article>
    </section>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('sim');
  const [env, setEnv] = useState<Environment>(() => defaultEnvironment());
  const [settings, setSettings] = useState<SimSettings>({ ...DEFAULT_SETTINGS });
  const [activeId, setActiveId] = useState<MethodId>('visibility');
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(450);
  const mainRef = useRef<HTMLElement>(null);

  const optimal = useMemo(() => computeOptimal(env), [env]);

  const traceState = useMemo((): { trace?: Trace; error?: string } => {
    try {
      return { trace: runMethod(activeId, env, settings, optimal) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [activeId, env, settings, optimal]);

  const trace = traceState.trace;
  const total = trace ? trace.steps.length : 0;

  // Reset to first step whenever the trace changes (method, environment, settings).
  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [trace]);

  // Keep step index valid if step count shrinks.
  useEffect(() => {
    if (total > 0 && stepIdx > total - 1) setStepIdx(total - 1);
  }, [total, stepIdx]);

  // Playback.
  useEffect(() => {
    if (!playing || !trace) return;
    if (stepIdx >= trace.steps.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => {
      setStepIdx((i) => Math.min(i + 1, trace.steps.length - 1));
    }, speed);
    return () => clearTimeout(t);
  }, [playing, stepIdx, speed, trace]);

  const selectMethod = (id: MethodId) => {
    setPlaying(false);
    setStepIdx(0);
    setActiveId(id);
    setTab('sim');
    mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleStep = (delta: number) => {
    setPlaying(false);
    setStepIdx((i) => Math.max(0, Math.min(total - 1, i + delta)));
  };

  const handleReset = () => {
    setPlaying(false);
    setStepIdx(0);
  };

  const handleFast = () => {
    if (stepIdx >= total - 1) return;
    setSpeed(60);
    setPlaying(true);
  };

  const handleFull = () => {
    setPlaying(false);
    setStepIdx(total - 1);
  };

  const jumpPhase = (phase: PhaseKey) => {
    if (!trace) return;
    const idx = trace.steps.findIndex((s) => s.phase === phase);
    if (idx >= 0) {
      setPlaying(false);
      setStepIdx(idx);
    }
  };

  const info = METHOD_MAP[activeId];
  const step = trace ? trace.steps[Math.min(stepIdx, trace.steps.length - 1)] : undefined;
  const chips = trace ? statChips(trace.metrics) : [];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 44 44">
              <rect x="2" y="2" width="40" height="40" rx="10" fill="#173F35" />
              <path d="M8 31 L18 11 L30 17 Z" fill="none" stroke="#D5A85B" strokeWidth="1.8" />
              <path d="M18 11 L36 30 L8 31" fill="none" stroke="#F7F5EF" strokeWidth="1.3" opacity="0.8" />
              <circle cx="8" cy="31" r="2.6" fill="#F7F5EF" />
              <circle cx="36" cy="30" r="2.6" fill="#D5A85B" />
              <path d="M8 31 L18 11 L36 30" fill="none" stroke="#D5A85B" strokeWidth="2.4" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <h1>آزمایشگاه مسیر اقلیدسی</h1>
            <p>شبیه‌ساز تعاملی و واقعی الگوریتم‌های مقالهٔ IJCAI 2024 — Scalable Ultrafast Almost-optimal Euclidean Shortest Paths</p>
          </div>
        </div>
        <nav className="tabs" aria-label="بخش‌های سایت">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-btn ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="status-ribbon">
        <span>● اجرای واقعی محاسبات در مرورگر</span>
        <span>CDT + Ruppert</span>
        <span>CH / SO-CH</span>
        <span>Full-Opt / Greedy-Opt / Funnel</span>
        <span>Visibility Graph و روش‌های پیشین</span>
      </div>

      <main className="main-area" ref={mainRef}>
        {tab === 'learn' ? (
          <div className="page-narrow">
            <LearnSection
              onBackToSim={() => {
                setTab('sim');
                mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          </div>
        ) : null}

        {tab === 'sim' ? (
          <div className="sim-layout">
            <MethodPicker activeId={activeId} onSelect={selectMethod} />

            <section className="stage-col">
              {traceState.error || !trace ? (
                <div className="error-card">
                  <h2>خطا در اجرای روش روی محیط فعلی</h2>
                  <p>{traceState.error ?? 'اجرای روش ممکن نشد.'}</p>
                  <p className="hint">محیط را بازنشانی کنید یا موانع را طوری جابه‌جا کنید که چندضلعی‌ها ساده و بدون تداخل بمانند.</p>
                </div>
              ) : (
                <>
                  <div className="stage-head">
                    <div className="stage-head-text">
                      <div className="stage-title-row">
                        <h2>{trace.title}</h2>
                        <span className={badgeClass(info)}>{info.badge}</span>
                      </div>
                      <p className="stage-sub">{trace.subtitle}</p>
                      {info.statusNote ? <p className="stage-warning">⚠ {info.statusNote}</p> : null}
                    </div>
                    <div className="stat-chips">
                      {chips.map((c) => (
                        <div key={c.label} className="stat-chip">
                          <span>{c.label}</span>
                          <b>{c.value}</b>
                        </div>
                      ))}
                    </div>
                  </div>

                  <SimCanvas env={env} scene={step ? step.scene : null} editable onEnvChange={setEnv} />

                  <Controls
                    stepIdx={stepIdx}
                    total={total}
                    playing={playing}
                    speed={speed}
                    onStep={handleStep}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onReset={handleReset}
                    onFast={handleFast}
                    onFull={handleFull}
                    onSpeed={(ms) => setSpeed(ms)}
                  />

                  {step ? <StepPanel trace={trace} stepIdx={Math.min(stepIdx, trace.steps.length - 1)} onJumpPhase={jumpPhase} /> : null}
                </>
              )}
            </section>

            <EnvironmentPanel env={env} onChange={setEnv} settings={settings} onSettings={setSettings} />
          </div>
        ) : null}

        {tab === 'compare' ? (
          <div className="page-narrow">
            <ComparisonPanel env={env} settings={settings} />
          </div>
        ) : null}

        {tab === 'paper' ? (
          <div className="page-narrow">
            <PaperResultsPanel />
          </div>
        ) : null}

        {tab === 'about' ? (
          <div className="page-narrow">
            <AboutPanel />
          </div>
        ) : null}
      </main>

      <footer className="footer">
        <p>
          ساخته‌شده برای ارائهٔ دانشگاهی مقالهٔ IJCAI 2024 • تمام ساختارها، گراف‌ها و مسیرها از اجرای واقعی الگوریتم‌ها در مرورگر شما
          تولید می‌شوند • اعداد مقاله در پنل جداگانه با ذکر منبع نمایش داده می‌شوند.
        </p>
      </footer>
    </div>
  );
}
