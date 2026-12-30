import BarChart, { type BarItem } from './Charts';
import {
  TABLE1,
  TABLE3,
  TABLE4,
  TABLE5,
  TABLE6,
  TABLE7,
  TABLE7_NOTES,
  TABLE8,
  TABLE9,
  TABLE9_NOTES,
  TABLE10,
  TABLE10_NOTES,
  CHART_PAPER_CH_QUERY,
  CHART_PAPER_SOCH_QUERY,
  CHART_PAPER_DIJKSTRA,
  CHART_PAPER_QUALITY,
  CHART_PAPER_OPT_MAX_ERROR,
  CHART_PAPER_OPT_TIME_MAX,
  CHART_PAPER_HYBRID_TOTAL,
  CHART_PAPER_FPTAS_EDGES,
  PAPER_SOURCE,
} from '../data/paperResults';

function DataTable({
  title,
  note,
  headers,
  rows,
}: {
  title: string;
  note?: string;
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <section className="paper-table-card">
      <h3>{title}</h3>
      <div className="table-scroll">
        <table className="data-table paper-table">
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className={j === 0 ? 'td-method' : ''}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {note ? <p className="paper-note">{note}</p> : null}
    </section>
  );
}

const INST_HEADERS = ['معیار', 'Aegaeis', 'Medi', 'Pata', 'Planet'];

export default function PaperResultsPanel() {
  const maxErrItems: BarItem[] = CHART_PAPER_OPT_MAX_ERROR.flatMap((r) => [
    { label: `${r.instance} — Full-Opt`, value: r.full - 100, display: `${r.full.toFixed(1)}٪`, color: '#173F35' },
    { label: `${r.instance} — Greedy-Opt`, value: r.greedy - 100, display: `${r.greedy.toFixed(1)}٪`, color: '#D5A85B' },
    { label: `${r.instance} — Funnel`, value: r.funnel - 100, display: `${r.funnel.toFixed(1)}٪`, color: '#1e7a55' },
  ]);
  const optTimeItems: BarItem[] = CHART_PAPER_OPT_TIME_MAX.flatMap((r) => [
    { label: `${r.instance} — Full-Opt`, value: r.full, display: `${r.full.toFixed(1)} ms`, color: '#173F35' },
    { label: `${r.instance} — Greedy-Opt`, value: r.greedy, display: `${r.greedy.toFixed(1)} ms`, color: '#D5A85B' },
    { label: `${r.instance} — Funnel`, value: r.funnel, display: `${r.funnel.toFixed(1)} ms`, color: '#1e7a55' },
  ]);

  return (
    <section className="paper-panel">
      <div className="paper-banner">
        <div>
          <h2>نتایج تجربی گزارش‌شده در مقاله (IJCAI 2024)</h2>
          <p>
            همهٔ اعداد این بخش مستقیماً از PDF مقاله با عنوان «Scalable Ultrafast Almost-optimal Euclidean Shortest Paths» (Funke و
            همکاران، IJCAI 2024) استخراج شده‌اند و <b>دادهٔ شبیه‌ساز نیستند</b>. این بخش عمداً از پنل «مقایسهٔ واقعی» جدا است تا
            اعداد مقاله با خروجی اجرای مرورگر مخلوط نشوند.
          </p>
        </div>
        <div className="paper-source-chip">{PAPER_SOURCE}</div>
      </div>

      <div className="notice">
        <b>توجه:</b> اعداد مقاله روی نمونه‌های بسیار بزرگ (۲۰۷ هزار تا ۱۵٫۴ میلیون رأس) و با کد C++/CGAL اندازه‌گیری شده‌اند. شبیه‌ساز
        حاضر محیط‌های کوچک (۶۴×۱۰۰) را در JavaScript اجرا می‌کند؛ بنابراین زمان‌ها و اندازه‌ها با هم قابل مقایسهٔ مستقیم نیستند و فقط
        روند الگوریتم‌ها و کیفیت نسبی قابل مشاهده است.
      </div>

      <h3 className="paper-section-title">الف) نمودارهای دادهٔ مقاله</h3>
      <div className="chart-grid">
        <BarChart
          title="میانگین زمان پرس‌وجوی CH (میلی‌ثانیه)"
          subtitle="جدول ۳ مقاله"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_CH_QUERY}
        />
        <BarChart
          title="میانگین زمان پرس‌وجوی SO-CH (میلی‌ثانیه)"
          subtitle="جدول ۴ مقاله"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_SOCH_QUERY}
        />
        <BarChart
          title="میانگین زمان پرس‌وجوی دایکسترا (میلی‌ثانیه، لگاریتمی)"
          subtitle="جدول ۳ مقاله — برای نمایش فاصلهٔ زمانی با CH"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_DIJKSTRA}
          log
        />
        <BarChart
          title="کیفیت مسیر CH در برابر SO-CH (٪ از بهینه)"
          subtitle="جدول ۴ مقاله — هرچه نزدیک‌تر به ۱۰۰٪ بهتر"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_QUALITY}
          maxOverride={110}
          refValue={100}
          refLabel="بهینه = ۱۰۰٪"
        />
        <BarChart
          title="بیشینه خطای کیفیت بهینه‌سازها (درصدِ اضافه بر ۱۰۰٪)"
          subtitle="جدول ۵ مقاله — Full-Opt، Greedy-Opt و Funnel"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={maxErrItems}
        />
        <BarChart
          title="بیشینه زمان بهینه‌سازی هر پرس‌وجو (میلی‌ثانیه)"
          subtitle="جدول ۶ مقاله"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={optTimeItems}
        />
        <BarChart
          title="زمان کل پرس‌وجوی ترکیب GT + کران پایین (میلی‌ثانیه)"
          subtitle="جدول ۸ مقاله — پرس‌وجوی SO-CH + بهبود GT"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_HYBRID_TOTAL}
        />
        <BarChart
          title="تعداد یال‌های گراف FPTAS (مقیاس لگاریتمی)"
          subtitle="جدول ۱۰ مقاله — Aegaeis و Medi"
          source="دادهٔ مقاله (PDF) — نه شبیه‌ساز"
          items={CHART_PAPER_FPTAS_EDGES}
          log
        />
      </div>

      <h3 className="paper-section-title">ب) جدول‌های استخراج‌شده از مقاله</h3>
      <div className="paper-tables">
        <DataTable
          title="جدول ۱ — آمار نمونه‌ها و ساختارها"
          headers={['نمونه', 'رأس‌های ورودی', 'گراف دید', 'زمان CDT', 'مثلث‌های CDT', 'مثلث‌های پالایش‌شده']}
          rows={TABLE1.map((r) => [r.instance, r.inputVertices, r.vgBuild, r.cdtTime, r.cdtTriangles, r.refinedTriangles])}
          note="در مقاله ساخت گراف دید Planet ناممکن گزارش شده و ساخت CDT/پالایش آن نیز به‌صورت جداگانه ذکر شده است."
        />
        <DataTable
          title="جدول ۳ — CH: اندازه، ساخت و پرس‌وجو"
          headers={INST_HEADERS}
          rows={TABLE3.map((r) => [r.metric, r.aegaeis, r.medi, r.pata, r.planet])}
        />
        <DataTable
          title="جدول ۴ — SO-CH در برابر CH"
          headers={INST_HEADERS}
          rows={TABLE4.map((r) => [r.metric, r.aegaeis, r.medi, r.pata, r.planet])}
          note="کیفیت CH و SO-CH برای Planet در جدول مقاله گزارش نشده است (با — مشخص شده)."
        />
        <DataTable
          title="جدول ۵ — کیفیت مسیر پس از بهینه‌سازی هندسی (٪ از بهینه؛ میانگین / بیشینه)"
          headers={['روش', 'Aegaeis میانگین', 'Aegaeis بیشینه', 'Medi میانگین', 'Medi بیشینه', 'Pata میانگین', 'Pata بیشینه']}
          rows={TABLE5.map((r) => [r.method, r.aegaeisAvg, r.aegaeisMax, r.mediAvg, r.mediMax, r.pataAvg, r.pataMax])}
        />
        <DataTable
          title="جدول ۶ — زمان بهینه‌سازی هر پرس‌وجو (میلی‌ثانیه؛ میانگین / بیشینه)"
          headers={['روش', 'Aegaeis میانگین', 'Aegaeis بیشینه', 'Medi میانگین', 'Medi بیشینه', 'Pata میانگین', 'Pata بیشینه']}
          rows={TABLE6.map((r) => [r.method, r.aegaeisAvg, r.aegaeisMax, r.mediAvg, r.mediMax, r.pataAvg, r.pataMax])}
        />
        <DataTable
          title="جدول ۷ — کران پایین با ساده‌سازی موانع"
          headers={INST_HEADERS}
          rows={TABLE7.map((r) => [r.metric, r.aegaeis, r.medi, r.pata, r.planet])}
          note={TABLE7_NOTES.join(' ')}
        />
        <DataTable
          title="جدول ۸ — پرس‌وجوی ترکیبی GT + کران پایین"
          headers={INST_HEADERS}
          rows={TABLE8.map((r) => [r.metric, r.aegaeis, r.medi, r.pata, r.planet])}
        />
        <DataTable
          title="جدول ۹ — پرس‌وجوی Polyanya بدون پیش‌پردازش"
          headers={INST_HEADERS}
          rows={TABLE9.map((r) => [r.metric, r.aegaeis, r.medi, r.pata, r.planet])}
          note={TABLE9_NOTES.join(' ')}
        />
        <DataTable
          title="جدول ۱۰ — خط پایهٔ FPTAS"
          headers={['نمونه', 'زمان پیش‌پردازش', 'یال‌های گراف', 'میانگین کیفیت (٪)', 'بیشینه کیفیت (٪)']}
          rows={TABLE10.map((r) => [r.instance, r.preprocessTime, r.graphEdges, r.qualityAvg, r.qualityMax])}
          note={TABLE10_NOTES.join(' ')}
        />
      </div>
    </section>
  );
}
