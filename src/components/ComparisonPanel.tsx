import { useEffect, useState } from 'react';
import type { Environment } from '../geometry/types';
import type { SimSettings } from '../algorithms/prereq';
import { runComparison, type ComparisonResult } from '../algorithms/registry';
import BarChart, { type BarItem } from './Charts';

interface Props {
  env: Environment;
  settings: SimSettings;
}

function fmtMs(v: number | undefined): string {
  if (v === undefined) return '—';
  if (v === 0) return '0';
  if (v < 0.01) return v.toFixed(4);
  if (v < 1) return v.toFixed(3);
  if (v < 100) return v.toFixed(2);
  return v.toFixed(1);
}

function fmtNum(v: number | undefined, digits = 3): string {
  if (v === undefined) return '—';
  return v.toFixed(digits);
}

export default function ComparisonPanel({ env, settings }: Props) {
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    const timer = setTimeout(() => {
      try {
        const r = runComparison(env, settings);
        if (!cancelled) {
          setResult(r);
          setBusy(false);
        }
      } catch (e) {
        if (!cancelled) {
          setBusy(false);
          setResult(null);
        }
      }
    }, 25);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [env, settings]);

  const rows = result?.rows ?? [];

  const qualityItems: BarItem[] = rows
    .filter((r) => r.qualityPct !== undefined)
    .map((r) => ({
      label: r.label,
      value: r.qualityPct!,
      display: `${r.qualityPct!.toFixed(2)}٪`,
      color: r.qualityPct! > 100.5 ? '#D5A85B' : '#1e7a55',
    }));

  const queryItems: BarItem[] = rows
    .filter((r) => r.queryTimeMs !== undefined)
    .map((r) => ({
      label: r.label,
      value: Math.max(r.queryTimeMs!, 0.0001),
      display: `${fmtMs(r.queryTimeMs)} ms`,
      color: r.methodId === 'soch' || r.methodId === 'funnel' || r.methodId === 'greedy' || r.methodId === 'full' ? '#D5A85B' : '#173F35',
    }));

  const totalItems: BarItem[] = rows
    .filter((r) => r.totalTimeMs !== undefined)
    .map((r) => ({
      label: r.label,
      value: Math.max(r.totalTimeMs!, 0.0001),
      display: `${fmtMs(r.totalTimeMs)} ms`,
      color: '#173F35',
    }));

  const opsItems: BarItem[] = rows
    .filter((r) => r.searchOps !== undefined)
    .map((r) => ({
      label: r.label,
      value: r.searchOps!,
      display: r.searchOps!.toLocaleString('fa-IR'),
      color: '#b8862b',
    }));

  return (
    <section className="compare-panel">
      <div className="section-head">
        <div>
          <h2>مقایسهٔ واقعی روش‌ها روی یک ورودی یکسان</h2>
          <p className="section-desc">
            همهٔ ردیف‌ها با همین محیط، همین موانع و همین مبدأ/مقصد و تنظیمات فعلی اجرا شده‌اند. طول مسیر، کیفیت، زمان‌ها و شمارش‌ها
            خروجی مستقیم اجرای کد در مرورگر شما هستند (JavaScript) و با زمان‌های C++ مقاله قابل مقایسهٔ مستقیم نیستند.
          </p>
        </div>
        <div className="compare-summary">
          {busy ? <span className="busy">در حال اجرای همهٔ روش‌ها…</span> : null}
          {result ? (
            <>
              <span>
                طول بهینهٔ اقلیدسی (گراف دید): <b>{fmtNum(result.optimal.length)}</b>
              </span>
              <span>
                گراف دید: <b>{result.optimal.vertices}</b> رأس، <b>{result.optimal.edges}</b> یال
              </span>
              <span>
                زمان کل اجرای مقایسه: <b>{result.totalRunMs.toFixed(1)}</b> ms
              </span>
            </>
          ) : null}
        </div>
      </div>

      <div className="table-scroll">
        <table className="data-table compare-table">
          <thead>
            <tr>
              <th>روش</th>
              <th>وضعیت پیاده‌سازی</th>
              <th>طول مسیر</th>
              <th>کیفیت (٪ از بهینه)</th>
              <th>ساخت ساختار (ms)</th>
              <th>پیش‌پردازش (ms)</th>
              <th>پرس‌وجو (ms)</th>
              <th>مجموع (ms)</th>
              <th>رأس</th>
              <th>یال</th>
              <th>میان‌بُر</th>
              <th>عملیات جست‌وجو</th>
              <th>بررسی دید</th>
              <th>مراحل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.methodId} className={r.methodId === 'funnel' || r.methodId === 'soch' ? 'row-paper' : ''}>
                <td className="td-method">
                  <b>{r.label}</b>
                  {r.notes ? <div className="td-note">{r.notes}</div> : null}
                </td>
                <td>
                  <span className={`badge ${r.badge === 'دقیق' ? 'badge-exact' : r.badge === 'پیاده‌سازی مقاله' ? 'badge-paper' : 'badge-edu'}`}>
                    {r.badge}
                  </span>
                </td>
                <td>{fmtNum(r.pathLength)}</td>
                <td>{r.qualityPct !== undefined ? `${r.qualityPct.toFixed(2)}٪` : '—'}</td>
                <td>{fmtMs(r.buildTimeMs)}</td>
                <td>{fmtMs(r.prepTimeMs)}</td>
                <td>{fmtMs(r.queryTimeMs)}</td>
                <td>{fmtMs(r.totalTimeMs)}</td>
                <td>{r.vertices ?? '—'}</td>
                <td>{r.edges ?? '—'}</td>
                <td>{r.shortcuts ?? '—'}</td>
                <td>{r.searchOps ?? '—'}</td>
                <td>{r.visibilityChecks ?? '—'}</td>
                <td>{r.steps}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.some((r) => r.notes) ? (
        <div className="compare-notes">
          <b>شفاف‌سازی وضعیت پیاده‌سازی:</b>
          <ul>
            {rows
              .filter((r) => r.notes)
              .map((r) => (
                <li key={r.methodId}>
                  <b>{r.label}:</b> {r.notes}
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      <div className="chart-grid">
        <BarChart
          title="کیفیت مسیر (٪ از طول بهینه)"
          subtitle="هر ستون از اجرای واقعی همان روش روی محیط فعلی"
          source="دادهٔ شبیه‌ساز — اجرای واقعی در مرورگر"
          items={qualityItems}
          maxOverride={Math.max(115, ...qualityItems.map((i) => i.value))}
          refValue={100}
          refLabel="بهینه = ۱۰۰٪"
        />
        <BarChart
          title="زمان پرس‌وجو (میلی‌ثانیه)"
          subtitle="مقیاس لگاریتمی؛ زمان‌های کمتر از یک‌صدم هم نمایش داده می‌شوند"
          source="دادهٔ شبیه‌ساز — JavaScript مرورگر، نه C++ مقاله"
          items={queryItems}
          log
        />
        <BarChart
          title="زمان کل (ساخت + پیش‌پردازش + پرس‌وجو)"
          subtitle="مقیاس لگاریتمی"
          source="دادهٔ شبیه‌ساز — اجرای واقعی در مرورگر"
          items={totalItems}
          log
        />
        <BarChart
          title="تعداد عملیات جست‌وجو"
          subtitle="رأس‌های قطعی‌شده، شل‌سازی‌ها، بررسی‌های دید یا رویدادهای قیف بسته به روش"
          source="دادهٔ شبیه‌ساز — شمارنده‌های واقعی الگوریتم"
          items={opsItems}
        />
      </div>
    </section>
  );
}
