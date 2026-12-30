/**
 * Experimental numbers extracted from the paper PDF:
 * "Scalable Ultrafast Almost-optimal Euclidean Shortest Paths" (Funke et al., IJCAI 2024).
 *
 * Every value in this file is copied from the attached paper (Tables 1–10 and text).
 * These are NOT simulator outputs and are shown in a separate panel with source labels.
 */

export interface PaperInstance {
  key: string;
  name: string;
  vertices?: string;
  polygons?: string;
}

export const PAPER_INSTANCES: PaperInstance[] = [
  { key: 'aegaeis', name: 'Aegaeis', vertices: '207k' },
  { key: 'medi', name: 'Medi', vertices: '316k' },
  { key: 'pata', name: 'Pata', vertices: '1.0M' },
  { key: 'planet', name: 'Planet', vertices: '15.4M', polygons: '645,628' },
];

export const PAPER_SOURCE = 'منبع: جدول‌های مقالهٔ IJCAI 2024 (فایل PDF پیوست)';

// Table 1: instance preprocessing statistics reported in the paper.
export interface Table1Row {
  instance: string;
  inputVertices: string;
  vgBuild: string;
  cdtTime: string;
  cdtTriangles: string;
  refinedTriangles: string;
}

export const TABLE1: Table1Row[] = [
  { instance: 'Aegaeis', inputVertices: '207k', vgBuild: '310M edges / 159 s', cdtTime: '—', cdtTriangles: '217k', refinedTriangles: '864k' },
  { instance: 'Medi', inputVertices: '316k', vgBuild: '721M edges / 466 s', cdtTime: '—', cdtTriangles: '329k', refinedTriangles: '826k' },
  { instance: 'Pata', inputVertices: '1.0M', vgBuild: '315M edges / 240 s', cdtTime: '—', cdtTriangles: '1.1M', refinedTriangles: '3.5M' },
  { instance: 'Planet', inputVertices: '15.4M', vgBuild: 'غیرعملی', cdtTime: '178 s', cdtTriangles: '16.4M', refinedTriangles: '58.3M' },
];

// Table 3: CH preprocessing and query performance (Planet included).
export interface Table3Row {
  metric: string;
  aegaeis: string;
  medi: string;
  pata: string;
  planet: string;
}

export const TABLE3: Table3Row[] = [
  { metric: 'یال‌های اصلی', aegaeis: '2.8M', medi: '4.2M', pata: '11.6M', planet: '185.8M' },
  { metric: 'میان‌بُرها', aegaeis: '2.6M', medi: '3.9M', pata: '11.9M', planet: '195.4M' },
  { metric: 'زمان ساخت CH', aegaeis: '16 s', medi: '25 s', pata: '96 s', planet: '1914 s' },
  { metric: 'پرس‌وجوی دایکسترا (میانگین)', aegaeis: '37.7 ms', medi: '66.6 ms', pata: '96.3 ms', planet: '3406.8 ms' },
  { metric: 'پرس‌وجوی CH (میانگین)', aegaeis: '0.13 ms', medi: '0.15 ms', pata: '0.28 ms', planet: '0.89 ms' },
];

// Table 4: SO-CH versus CH.
export interface Table4Row {
  metric: string;
  aegaeis: string;
  medi: string;
  pata: string;
  planet: string;
}

export const TABLE4: Table4Row[] = [
  { metric: 'زمان ساخت SO-CH', aegaeis: '3.1 s', medi: '5.1 s', pata: '20.5 s', planet: '80.2 s' },
  { metric: 'پرس‌وجوی CH (میانگین)', aegaeis: '0.13 ms', medi: '0.15 ms', pata: '0.28 ms', planet: '0.89 ms' },
  { metric: 'پرس‌وجوی SO-CH (میانگین)', aegaeis: '0.11 ms', medi: '0.13 ms', pata: '0.23 ms', planet: '0.68 ms' },
  { metric: 'کیفیت CH (٪ از بهینه)', aegaeis: '104.8', medi: '104.8', pata: '104.1', planet: '—' },
  { metric: 'کیفیت SO-CH (٪ از بهینه)', aegaeis: '101.2', medi: '101.1', pata: '100.8', planet: '—' },
];

// Table 5: path quality after geometric optimization (percent of shortest path length).
export interface OptimizerQualityRow {
  method: string;
  aegaeisAvg: string;
  aegaeisMax: string;
  mediAvg: string;
  mediMax: string;
  pataAvg: string;
  pataMax: string;
}

export const TABLE5: OptimizerQualityRow[] = [
  { method: 'Full-Opt', aegaeisAvg: '100.2', aegaeisMax: '102.3', mediAvg: '100.2', mediMax: '102.2', pataAvg: '100.3', pataMax: '102.1' },
  { method: 'Greedy-Opt', aegaeisAvg: '100.3', aegaeisMax: '103.8', mediAvg: '100.3', mediMax: '102.7', pataAvg: '100.3', pataMax: '102.1' },
  { method: 'Funnel', aegaeisAvg: '100.1', aegaeisMax: '102.2', mediAvg: '100.1', mediMax: '101.7', pataAvg: '100.2', pataMax: '100.9' },
];

// Table 6: optimization overhead per query (average / maximum in milliseconds).
export interface OptimizerTimeRow {
  method: string;
  aegaeisAvg: string;
  aegaeisMax: string;
  mediAvg: string;
  mediMax: string;
  pataAvg: string;
  pataMax: string;
}

export const TABLE6: OptimizerTimeRow[] = [
  { method: 'Full-Opt', aegaeisAvg: '0.6', aegaeisMax: '2.8', mediAvg: '1.3', mediMax: '11.1', pataAvg: '8.2', pataMax: '79.0' },
  { method: 'Greedy-Opt', aegaeisAvg: '0.1', aegaeisMax: '0.4', mediAvg: '0.1', mediMax: '0.7', pataAvg: '0.5', pataMax: '3.1' },
  { method: 'Funnel', aegaeisAvg: '0.1', aegaeisMax: '0.2', mediAvg: '0.1', mediMax: '0.4', pataAvg: '0.3', pataMax: '1.5' },
];

// Table 7: lower-bound graph and simplification.
export interface Table7Row {
  metric: string;
  aegaeis: string;
  medi: string;
  pata: string;
  planet: string;
}

export const TABLE7: Table7Row[] = [
  { metric: 'رأس‌های گراف کران پایین', aegaeis: '2760', medi: '4078', pata: '14176', planet: '188269' },
  { metric: 'یال‌های گراف کران پایین', aegaeis: '506k', medi: '829k', pata: '1.8M', planet: '173M' },
  { metric: 'کیفیت کران پایین (میانگین ٪)', aegaeis: '96.7', medi: '96.7', pata: '92.0', planet: '—' },
  { metric: 'کمینه کیفیت کران پایین (٪)', aegaeis: '30.7', medi: '48.1', pata: '38.4', planet: '—' },
  { metric: 'بیشینه کیفیت کران پایین (٪)', aegaeis: '100', medi: '100', pata: '100', planet: '—' },
];

export const TABLE7_NOTES: string[] = [
  'Planet: ساده‌سازی موانع ۱۹ ثانیه و ساخت گراف دید نمونهٔ ساده‌شده ۹ ثانیه طول کشیده است.',
  'در مقاله، کران پایین از ساده‌سازی ۹۵٪ رأس‌ها (و ۹۹٫۵٪ برای چندضلعی‌های بیش از ۲۰۰۰ رأس) به دست آمده است.',
];

// Table 8: GT + lower bound hybrid query.
export interface Table8Row {
  metric: string;
  aegaeis: string;
  medi: string;
  pata: string;
  planet: string;
}

export const TABLE8: Table8Row[] = [
  { metric: 'کیفیت مسیر GT (٪ از بهینه)', aegaeis: '100.1', medi: '100.1', pata: '100.2', planet: '—' },
  { metric: 'کیفیت کران پایین (٪)', aegaeis: '104.5', medi: '103.9', pata: '109.5', planet: '101.6' },
  { metric: 'زمان پرس‌وجوی SO-CH', aegaeis: '0.11 ms', medi: '0.13 ms', pata: '0.23 ms', planet: '0.68 ms' },
  { metric: 'زمان بهبود GT', aegaeis: '0.06 ms', medi: '0.08 ms', pata: '0.27 ms', planet: '0.69 ms' },
  { metric: 'زمان کل پرس‌وجو', aegaeis: '0.17 ms', medi: '0.21 ms', pata: '0.50 ms', planet: '1.37 ms' },
];

// Table 9: Polyanya (no preprocessing) query times.
export interface Table9Row {
  metric: string;
  aegaeis: string;
  medi: string;
  pata: string;
  planet: string;
}

export const TABLE9: Table9Row[] = [
  { metric: 'میانگین زمان پرس‌وجو', aegaeis: '20.5 ms', medi: '70.3 ms', pata: '1.1 s', planet: '56.6 s' },
  { metric: 'بیشینه زمان پرس‌وجو', aegaeis: '722.5 ms', medi: '1.84 s', pata: '4.7 s', planet: '449.5 s' },
];

export const TABLE9_NOTES: string[] = [
  'روی Planet تنها ۱۰۰ پرس‌وجوی Polyanya کامل شد؛ میانگین ۵۶٫۶ ثانیه و بیشینه ۴۴۹٫۵ ثانیه.',
];

// Table 10: FPTAS baseline preprocessing / quality.
export interface Table10Row {
  instance: string;
  preprocessTime: string;
  graphEdges: string;
  qualityAvg: string;
  qualityMax: string;
}

export const TABLE10: Table10Row[] = [
  { instance: 'Aegaeis', preprocessTime: '56.3 s / 57.5 s', graphEdges: '1.3e12', qualityAvg: '100.7', qualityMax: '108.0' },
  { instance: 'Medi', preprocessTime: '69.5 s / 70.5 s', graphEdges: '1.2e15', qualityAvg: '101.0', qualityMax: '107.1' },
];

export const TABLE10_NOTES: string[] = [
  'حافظهٔ مصرفی FPTAS در مقاله کمتر از ۶۴ گیگابایت گزارش شده است.',
  'دو زمان preprocessing مربوط به دو نسخه/تنظیم ε گزارش‌شده در جدول مقاله است.',
];

// Chart-ready series directly from the tables above.
export interface PaperSeriesPoint {
  label: string;
  value: number;
  display: string;
}

export const CHART_PAPER_CH_QUERY: PaperSeriesPoint[] = [
  { label: 'Aegaeis', value: 0.13, display: '0.13 ms' },
  { label: 'Medi', value: 0.15, display: '0.15 ms' },
  { label: 'Pata', value: 0.28, display: '0.28 ms' },
  { label: 'Planet', value: 0.89, display: '0.89 ms' },
];

export const CHART_PAPER_SOCH_QUERY: PaperSeriesPoint[] = [
  { label: 'Aegaeis', value: 0.11, display: '0.11 ms' },
  { label: 'Medi', value: 0.13, display: '0.13 ms' },
  { label: 'Pata', value: 0.23, display: '0.23 ms' },
  { label: 'Planet', value: 0.68, display: '0.68 ms' },
];

export const CHART_PAPER_DIJKSTRA: PaperSeriesPoint[] = [
  { label: 'Aegaeis', value: 37.7, display: '37.7 ms' },
  { label: 'Medi', value: 66.6, display: '66.6 ms' },
  { label: 'Pata', value: 96.3, display: '96.3 ms' },
  { label: 'Planet', value: 3406.8, display: '3406.8 ms' },
];

export const CHART_PAPER_QUALITY: PaperSeriesPoint[] = [
  { label: 'CH (Aegaeis)', value: 104.8, display: '104.8٪' },
  { label: 'SO-CH (Aegaeis)', value: 101.2, display: '101.2٪' },
  { label: 'CH (Medi)', value: 104.8, display: '104.8٪' },
  { label: 'SO-CH (Medi)', value: 101.1, display: '101.1٪' },
  { label: 'CH (Pata)', value: 104.1, display: '104.1٪' },
  { label: 'SO-CH (Pata)', value: 100.8, display: '100.8٪' },
];

export const CHART_PAPER_OPT_MAX_ERROR: { instance: string; full: number; greedy: number; funnel: number }[] = [
  { instance: 'Aegaeis', full: 102.3, greedy: 103.8, funnel: 102.2 },
  { instance: 'Medi', full: 102.2, greedy: 102.7, funnel: 101.7 },
  { instance: 'Pata', full: 102.1, greedy: 102.1, funnel: 100.9 },
];

export const CHART_PAPER_OPT_TIME_MAX: { instance: string; full: number; greedy: number; funnel: number }[] = [
  { instance: 'Aegaeis', full: 2.8, greedy: 0.4, funnel: 0.2 },
  { instance: 'Medi', full: 11.1, greedy: 0.7, funnel: 0.4 },
  { instance: 'Pata', full: 79.0, greedy: 3.1, funnel: 1.5 },
];

export const CHART_PAPER_HYBRID_TOTAL: PaperSeriesPoint[] = [
  { label: 'Aegaeis', value: 0.17, display: '0.17 ms' },
  { label: 'Medi', value: 0.21, display: '0.21 ms' },
  { label: 'Pata', value: 0.5, display: '0.50 ms' },
  { label: 'Planet', value: 1.37, display: '1.37 ms' },
];

export const CHART_PAPER_FPTAS_EDGES: PaperSeriesPoint[] = [
  { label: 'Aegaeis', value: 1.3e12, display: '1.3×10¹²' },
  { label: 'Medi', value: 1.2e15, display: '1.2×10¹⁵' },
];
