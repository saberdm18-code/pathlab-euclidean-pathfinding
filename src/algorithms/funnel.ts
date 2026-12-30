import type { RefinedTriangulation, CdtMeshData } from '../geometry/cdt';
import { edgeKey } from '../geometry/cdt';
import type { Point } from '../geometry/types';
import { sub, cross, orient } from '../geometry/predicates';

export interface Portal {
  left: Point;
  right: Point;
  shared?: [number, number];
}

export interface FunnelEvent {
  type: 'init' | 'tighten-left' | 'tighten-right' | 'emit-left' | 'emit-right' | 'pass' | 'finish';
  portalIndex: number;
  apexIndex: number;
  leftIndex: number;
  rightIndex: number;
  apex: Point;
  left: Point;
  right: Point;
  path: Point[]; // vertices emitted so far
  message: string;
  operation: string;
  changed: string;
  why: string;
}

export interface CorridorExtraction {
  strip: number[];
  corridorTris: number[];
  portals: Portal[];
  segmentTriangles: number[][];
  leftChain: Point[];
  rightChain: Point[];
  corridorBoundary: Point[];
  notes: string[];
}

function clipTriangleInterior(a: Point, b: Point, v0: Point, v1: Point, v2: Point): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const vs = [v0, v1, v2];
  for (let i = 0; i < 3; i++) {
    const p = vs[i];
    const q = vs[(i + 1) % 3];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const num = ex * (a.y - p.y) - ey * (a.x - p.x);
    const den = ex * dy - ey * dx;
    if (Math.abs(den) < 1e-14) {
      if (num <= 1e-9) return null;
    } else if (den > 0) {
      const t = (1e-9 - num) / den;
      if (t > t0) t0 = t;
    } else {
      const t = (1e-9 - num) / den;
      if (t < t1) t1 = t;
    }
  }
  if (t1 - t0 <= 1e-10) return null;
  return [t0, t1];
}

function edgeOverlapTriangle(a: Point, b: Point, mesh: CdtMeshData, tid: number): boolean {
  const t = mesh.triangles[tid];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const vs = t.v.map((i) => mesh.vertices[i]);
  for (let i = 0; i < 3; i++) {
    const p = vs[i];
    const q = vs[(i + 1) % 3];
    if (Math.abs(orient(a, b, p)) > 1e-7 || Math.abs(orient(a, b, q)) > 1e-7) continue;
    const tp = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    const tq = ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2;
    const lo = Math.max(0, Math.min(tp, tq));
    const hi = Math.min(1, Math.max(tp, tq));
    if (hi - lo > 1e-8) return true;
  }
  return false;
}

/** Ordered free triangles strictly crossed by segment a->b; if it runs along edges, returns adjacent free triangles. */
export function segmentCorridorTriangles(mesh: CdtMeshData, freeTris: number[], a: Point, b: Point): number[] {
  const strict: { tid: number; t0: number }[] = [];
  const overlap: number[] = [];
  for (const tid of freeTris) {
    const t = mesh.triangles[tid];
    const v0 = mesh.vertices[t.v[0]];
    const v1 = mesh.vertices[t.v[1]];
    const v2 = mesh.vertices[t.v[2]];
    const iv = clipTriangleInterior(a, b, v0, v1, v2);
    if (iv) strict.push({ tid, t0: iv[0] });
    else if (edgeOverlapTriangle(a, b, mesh, tid)) overlap.push(tid);
  }
  if (strict.length) {
    strict.sort((x, y) => x.t0 - y.t0);
    return strict.map((s) => s.tid);
  }
  return overlap;
}

function buildDualAdjacency(mesh: CdtMeshData, freeTris: number[]): { adj: Map<number, number[]>; incident: Map<number, number[]> } {
  const freeSet = new Set(freeTris);
  const adj = new Map<number, number[]>();
  const incident = new Map<number, number[]>();
  const edgeMap = new Map<string, number[]>();
  for (const tid of freeTris) {
    adj.set(tid, []);
    const t = mesh.triangles[tid];
    for (let i = 0; i < 3; i++) {
      const u = t.v[i];
      const v = t.v[(i + 1) % 3];
      const key = edgeKey(u, v);
      const arr = edgeMap.get(key);
      if (arr) arr.push(tid);
      else edgeMap.set(key, [tid]);
      const vu = incident.get(u);
      if (vu) vu.push(tid);
      else incident.set(u, [tid]);
    }
  }
  for (const arr of edgeMap.values()) {
    if (arr.length === 2 && freeSet.has(arr[0]) && freeSet.has(arr[1])) {
      adj.get(arr[0])!.push(arr[1]);
      adj.get(arr[1])!.push(arr[0]);
    }
  }
  return { adj, incident };
}

function sharedEdge(mesh: CdtMeshData, t1: number, t2: number): [number, number] | null {
  const a = mesh.triangles[t1];
  const b = mesh.triangles[t2];
  const common = a.v.filter((v) => b.v.includes(v));
  if (common.length === 2) return [common[0], common[1]];
  return null;
}

/** Shortest dual path between two free triangles, optionally restricted to an allowed triangle set. */
function dualPath(
  mesh: CdtMeshData,
  adj: Map<number, number[]>,
  from: number,
  to: number,
  allowed?: Set<number>,
): number[] | null {
  if (from === to) return [from];
  const q: number[] = [from];
  const prev = new Map<number, number>();
  prev.set(from, -1);
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    for (const v of adj.get(u) ?? []) {
      if (prev.has(v)) continue;
      if (allowed && !allowed.has(v) && v !== to) continue;
      prev.set(v, u);
      if (v === to) {
        const path: number[] = [];
        let cur: number = v;
        while (cur !== -1) {
          path.push(cur);
          cur = prev.get(cur)!;
        }
        path.reverse();
        return path;
      }
      q.push(v);
    }
  }
  return null;
}

/** Extract triangle corridor strip and portals for the funnel algorithm from a geometric path. */
export function extractCorridor(tri: RefinedTriangulation, pathPoints: Point[]): CorridorExtraction {
  const { mesh, freeTriangles } = tri;
  const { adj, incident } = buildDualAdjacency(mesh, freeTriangles);
  const notes: string[] = [];
  const segmentTriangles: number[][] = [];
  const corridorSet = new Set<number>();

  for (let seg = 0; seg + 1 < pathPoints.length; seg++) {
    const a = pathPoints[seg];
    const b = pathPoints[seg + 1];
    let list = segmentCorridorTriangles(mesh, freeTriangles, a, b);
    if (!list.length) {
      const va = findVertexId(tri, a);
      const vb = findVertexId(tri, b);
      const ia = incident.get(va) ?? [];
      const ib = incident.get(vb) ?? [];
      list = ia.filter((t) => ib.includes(t));
      notes.push(`پاره‌خط ${seg + 1} روی یال مش قرار داشت؛ مثلث‌های مجاور آن انتخاب شدند.`);
    }
    segmentTriangles.push(list);
    for (const t of list) corridorSet.add(t);
  }

  // Connect consecutive segment lists through the free fan around their shared path vertex.
  for (let seg = 1; seg < segmentTriangles.length; seg++) {
    const prevList = segmentTriangles[seg - 1];
    const nextList = segmentTriangles[seg];
    if (!prevList.length || !nextList.length) continue;
    const v = findVertexId(tri, pathPoints[seg]);
    const prevEnd = prevList[prevList.length - 1];
    const nextStart = nextList[0];
    if (prevEnd !== nextStart) {
      const inc = incident.get(v) ?? [];
      const allowed = inc.length ? new Set(inc) : undefined;
      const p = dualPath(mesh, adj, prevEnd, nextStart, allowed) ?? dualPath(mesh, adj, prevEnd, nextStart);
      if (p) {
        for (const t of p) corridorSet.add(t);
      } else {
        notes.push(`اتصال دو بخش راهرو در رأس مسیر ${seg + 1} ممکن نشد.`);
      }
    }
  }

  // Choose a simple triangle channel (no repeated triangles) inside the corridor union.
  const firstSegment = segmentTriangles[0] ?? [];
  const lastSegment = segmentTriangles[segmentTriangles.length - 1] ?? [];
  const startTri = firstSegment[0];
  const endTri = lastSegment[lastSegment.length - 1];
  let strip: number[] = [];
  if (startTri === undefined || endTri === undefined) {
    notes.push('راهروی مثلثی قابل ساخت نبود.');
  } else if (startTri === endTri) {
    strip = [startTri];
  } else {
    const allowed = new Set(corridorSet);
    const p = dualPath(mesh, adj, startTri, endTri, allowed);
    if (p) strip = p;
    else {
      // fallback: full dual graph
      const p2 = dualPath(mesh, adj, startTri, endTri);
      if (p2) strip = p2;
      notes.push('کانال ساده در راهرو پیدا نشد؛ از کوتاه‌ترین مسیر دوگان آزاد استفاده شد.');
    }
  }
  const corridorTris = [...corridorSet];

  // Portals along the channel
  const portals: Portal[] = [{ left: pathPoints[0], right: pathPoints[0] }];
  for (let i = 1; i < strip.length; i++) {
    const t1 = strip[i - 1];
    const t2 = strip[i];
    const se = sharedEdge(mesh, t1, t2);
    if (!se) {
      notes.push(`مثلث‌های ${t1} و ${t2} یال مشترک ندارند؛ پورتال نادیده گرفته شد.`);
      continue;
    }
    const pA = mesh.vertices[se[0]];
    const pB = mesh.vertices[se[1]];
    const c1 = centroid(mesh, t1);
    const c2 = centroid(mesh, t2);
    const dir = sub(c2, c1);
    const mid = { x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2 };
    const sideA = cross(dir, sub(pA, mid));
    const sideB = cross(dir, sub(pB, mid));
    let left = pA;
    let right = pB;
    if (sideA > 0 && sideB < 0) {
      left = pA;
      right = pB;
    } else if (sideB > 0 && sideA < 0) {
      left = pB;
      right = pA;
    } else {
      // fallback: use orientation of first triangle
      const t = mesh.triangles[t1];
      const p0 = mesh.vertices[t.v[0]];
      const p1 = mesh.vertices[t.v[1]];
      const p2 = mesh.vertices[t.v[2]];
      const ccw = orient(p0, p1, p2) > 0;
      left = ccw ? pB : pA;
      right = ccw ? pA : pB;
    }
    portals.push({ left: { x: left.x, y: left.y }, right: { x: right.x, y: right.y }, shared: se });
  }
  const end = pathPoints[pathPoints.length - 1];
  portals.push({ left: end, right: end });

  const leftChain: Point[] = [];
  const rightChain: Point[] = [];
  for (const p of portals) {
    if (!leftChain.length || distPt(leftChain[leftChain.length - 1], p.left) > 1e-9) leftChain.push(p.left);
    if (!rightChain.length || distPt(rightChain[rightChain.length - 1], p.right) > 1e-9) rightChain.push(p.right);
  }

  const boundary = extractBoundary(mesh, corridorTris, freeTriangles);
  return { strip, corridorTris, portals, segmentTriangles, leftChain, rightChain, corridorBoundary: boundary, notes };
}

function distPt(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function findVertexId(tri: RefinedTriangulation, p: Point): number {
  let best = -1;
  let bd = 1e9;
  for (const v of tri.mesh.vertices) {
    const d = Math.hypot(v.x - p.x, v.y - p.y);
    if (d < bd) {
      bd = d;
      best = v.id;
    }
  }
  return bd < 1e-4 ? best : -1;
}

function centroid(mesh: CdtMeshData, tid: number): Point {
  const t = mesh.triangles[tid];
  const a = mesh.vertices[t.v[0]];
  const b = mesh.vertices[t.v[1]];
  const c = mesh.vertices[t.v[2]];
  return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
}

/** Boundary of the union of corridor triangles (as a polygon cycle if possible). */
function extractBoundary(mesh: CdtMeshData, corridorTris: number[], freeTris: number[]): Point[] {
  const set = new Set(corridorTris);
  const free = new Set(freeTris);
  const nextMap = new Map<number, number>();
  const edges: { u: number; v: number }[] = [];
  for (const tid of corridorTris) {
    const t = mesh.triangles[tid];
    for (let i = 0; i < 3; i++) {
      const u = t.v[i];
      const v = t.v[(i + 1) % 3];
      // find the triangle across this edge among free triangles
      let nb = -1;
      for (const other of corridorTris) {
        if (other === tid) continue;
        const s = sharedEdge(mesh, tid, other);
        if (s && ((s[0] === u && s[1] === v) || (s[0] === v && s[1] === u))) {
          nb = other;
          break;
        }
      }
      if (nb === -1) {
        // check if edge is along outer boundary; if neighbor outside corridor but free, it is boundary too
        edges.push({ u, v });
        nextMap.set(u, v);
      }
    }
  }
  void free;
  if (!edges.length) return [];
  // follow cycle starting from first edge
  const start = edges[0].u;
  const pts: Point[] = [];
  let cur = start;
  const seen = new Set<number>();
  for (let k = 0; k < edges.length + 2; k++) {
    const v = nextMap.get(cur);
    if (v === undefined) break;
    const p = mesh.vertices[cur];
    pts.push({ x: p.x, y: p.y });
    cur = v;
    if (cur === start) break;
    if (seen.has(cur)) break;
    seen.add(cur);
  }
  return pts;
}

// ---------- Funnel algorithm (Lee–Preparata / Mononen) ----------

function triarea2(a: Point, b: Point, c: Point): number {
  return (c.x - a.x) * (b.y - a.y) - (b.x - a.x) * (c.y - a.y);
}

function vequal(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7;
}

export interface FunnelRunResult {
  path: Point[];
  events: FunnelEvent[];
}

export function runFunnelAlgorithm(portals: Portal[]): FunnelRunResult {
  const events: FunnelEvent[] = [];
  const path: Point[] = [];
  if (!portals.length) return { path, events };
  const start = portals[0].left;
  let apex: Point = { ...start };
  let left: Point = { ...start };
  let right: Point = { ...start };
  let apexIndex = 0;
  let leftIndex = 0;
  let rightIndex = 0;
  path.push({ ...start });
  events.push({
    type: 'init',
    portalIndex: 0,
    apexIndex,
    leftIndex,
    rightIndex,
    apex,
    left,
    right,
    path: path.slice(),
    message: 'قیف اولیه: رأس، مرز چپ و مرز راست همگی روی نقطهٔ شروع قرار دارند.',
    operation: 'مقداردهی اولیهٔ قیف: apex = left = right = P1.',
    changed: 'قیف هنوز باز نشده است.',
    why: 'الگوریتم قیف از نقطهٔ شروع به‌سمت مقصد، پورتال‌های راهرو را یکی‌یکی پردازش می‌کند.',
  });
  const n = portals.length;
  let i = 1;
  let guard = 0;
  while (i < n && guard < n * 6 + 20) {
    guard++;
    const L = portals[i].left;
    const R = portals[i].right;
    let action: FunnelEvent['type'] = 'pass';
    let message = `پورتال ${i}: هر دو سر پورتال داخل قیف فعلی هستند؛ قیف بدون تغییر ماند.`;
    let operation = `بررسی پورتال ${i} (چپ و راست) نسبت به رأس قیف.`;
    let changed = 'وضعیت قیف تغییر نکرد.';
    let why = 'تا وقتی پورتال جدید قیف را نقض نکند، مرزهای قیف ثابت می‌مانند.';
    // Update right vertex
    if (triarea2(apex, right, R) <= 1e-12) {
      // Degenerate funnel sides (apex == left or apex == right) must open instead of
      // emitting the apex itself. This is the standard Mononen test plus the
      // degenerate-boundary case that occurs when consecutive portals share the apex.
      if (vequal(apex, right) || vequal(apex, left) || triarea2(apex, left, R) > 1e-12) {
        if (!vequal(right, R)) {
          right = { ...R };
          rightIndex = i;
          action = 'tighten-right';
          message = `مرز راست قیف به سر راست پورتال ${i} تنگ شد.`;
          operation = `به‌روزرسانی مرز راست: right = راستِ پورتال ${i}.`;
          changed = 'مرز راست قیف جابه‌جا شد.';
          why = 'سر راست پورتال جدید در سمت راستِ مرز راست فعلی و هنوز داخل قیف است.';
        }
      } else {
        // right crosses left -> emit left as corner
        path.push({ ...left });
        events.push({
          type: 'emit-left',
          portalIndex: i,
          apexIndex,
          leftIndex,
          rightIndex,
          apex,
          left,
          right,
          path: path.slice(),
          message: `سر راست پورتال ${i} از مرز چپ عبور کرد؛ رأس ${'L' + leftIndex} به‌عنوان نقطهٔ چرخش مسیر ثبت شد.`,
          operation: 'خروج مرز چپ از قیف: ثبت رأس چپ به‌عنوان نقطهٔ گوشهٔ مسیر و انتقال apex به آن.',
          changed: `رأس ثابت مسیر اضافه شد: (${left.x.toFixed(2)}, ${left.y.toFixed(2)}).`,
          why: 'در الگوریتم قیف وقتی پورتال جدید قیف را از یک طرف بشکند، رأس آن طرف قطعی می‌شود.',
        });
        apex = { ...left };
        apexIndex = leftIndex;
        left = { ...apex };
        right = { ...apex };
        leftIndex = apexIndex;
        rightIndex = apexIndex;
        i = apexIndex;
        i++;
        continue;
      }
    }
    // Update left vertex
    if (triarea2(apex, left, L) >= -1e-12) {
      if (vequal(apex, left) || vequal(apex, right) || triarea2(apex, right, L) < -1e-12) {
        if (!vequal(left, L)) {
          left = { ...L };
          leftIndex = i;
          if (action !== 'tighten-right') {
            action = 'tighten-left';
            message = `مرز چپ قیف به سر چپ پورتال ${i} تنگ شد.`;
            operation = `به‌روزرسانی مرز چپ: left = چپِ پورتال ${i}.`;
            changed = 'مرز چپ قیف جابه‌جا شد.';
            why = 'سر چپ پورتال جدید در سمت چپِ مرز چپ فعلی و هنوز داخل قیف است.';
          } else {
            message += ` همچنین مرز چپ به سر چپ پورتال ${i} تنگ شد.`;
          }
        }
      } else {
        path.push({ ...right });
        events.push({
          type: 'emit-right',
          portalIndex: i,
          apexIndex,
          leftIndex,
          rightIndex,
          apex,
          left,
          right,
          path: path.slice(),
          message: `سر چپ پورتال ${i} از مرز راست عبور کرد؛ رأس ${'R' + rightIndex} به‌عنوان نقطهٔ چرخش مسیر ثبت شد.`,
          operation: 'خروج مرز راست از قیف: ثبت رأس راست به‌عنوان نقطهٔ گوشهٔ مسیر و انتقال apex به آن.',
          changed: `رأس ثابت مسیر اضافه شد: (${right.x.toFixed(2)}, ${right.y.toFixed(2)}).`,
          why: 'در الگوریتم قیف وقتی پورتال جدید قیف را از سمت راست بشکند، رأس راست قطعی می‌شود.',
        });
        apex = { ...right };
        apexIndex = rightIndex;
        left = { ...apex };
        right = { ...apex };
        leftIndex = apexIndex;
        rightIndex = apexIndex;
        i = apexIndex;
        i++;
        continue;
      }
    }
    events.push({
      type: action,
      portalIndex: i,
      apexIndex,
      leftIndex,
      rightIndex,
      apex,
      left,
      right,
      path: path.slice(),
      message,
      operation,
      changed,
      why,
    });
    i++;
  }
  const end = portals[n - 1].left;
  if (!vequal(path[path.length - 1], end)) path.push({ ...end });
  events.push({
    type: 'finish',
    portalIndex: n - 1,
    apexIndex,
    leftIndex,
    rightIndex,
    apex,
    left,
    right,
    path: path.slice(),
    message: 'همهٔ پورتال‌ها پردازش شدند؛ نقطهٔ پایانی به مسیر اضافه شد.',
    operation: 'بستن مسیر با رأس پایانی Pk و پایان الگوریتم قیف.',
    changed: `مسیر نهایی قیف دارای ${path.length} رأس است.`,
    why: 'رأس‌های ثبت‌شده به‌همراه نقطهٔ پایانی، کوتاه‌ترین مسیر هندسی داخل راهرو را می‌سازند.',
  });
  return { path, events };
}

export interface FunnelResult {
  extraction: CorridorExtraction;
  algorithm: FunnelRunResult;
  finalPath: Point[];
  length: number;
  timeMs: number;
}

export function runFunnel(tri: RefinedTriangulation, pathPoints: Point[]): FunnelResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const extraction = extractCorridor(tri, pathPoints);
  const algorithm = runFunnelAlgorithm(extraction.portals);
  const finalPath = algorithm.path;
  let length = 0;
  for (let i = 0; i + 1 < finalPath.length; i++) length += distPt(finalPath[i], finalPath[i + 1]);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { extraction, algorithm, finalPath, length, timeMs: t1 - t0 };
}
