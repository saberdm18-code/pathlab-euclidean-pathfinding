import type { Point } from './types';

export const EPS = 1e-9;
export const GEOM_EPS = 1e-7;

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}
export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}
export function scale(a: Point, s: number): Point {
  return { x: a.x * s, y: a.y * s };
}
export function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}
export function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
}
export function dist2(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
export function dist(a: Point, b: Point): number {
  return Math.sqrt(dist2(a, b));
}
/** Signed orientation: > 0 when a,b,c is a counter-clockwise turn (y-up coordinates). */
export function orient(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
export function orientVec(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
}
export function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
export function samePoint(a: Point, b: Point, eps = 1e-7): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < EPS) return dist(p, a);
  let t = dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, lerp(a, b, t));
}
/** Distance from p to segment ab and the closest point. */
export function projectOnSegment(p: Point, a: Point, b: Point): { point: Point; t: number; dist: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < EPS) return { point: a, t: 0, dist: dist(p, a) };
  let t = dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  const q = lerp(a, b, t);
  return { point: q, t, dist: dist(p, q) };
}

/**
 * Circumcircle test for a CCW triangle (a,b,c).
 * Returns a positive value when d is strictly inside the circumcircle.
 */
export function inCircle(a: Point, b: Point, c: Point, d: Point): number {
  const ax = a.x - d.x;
  const ay = a.y - d.y;
  const bx = b.x - d.x;
  const by = b.y - d.y;
  const cx = c.x - d.x;
  const cy = c.y - d.y;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  return (
    ax * (by * c2 - b2 * cy) -
    ay * (bx * c2 - b2 * cx) +
    a2 * (bx * cy - by * cx)
  );
}

export function circumcenter(a: Point, b: Point, c: Point): Point {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) {
    return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
  }
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x: ux, y: uy };
}

export function triangleAngles(a: Point, b: Point, c: Point): [number, number, number] {
  const ab = dist(a, b);
  const bc = dist(b, c);
  const ca = dist(c, a);
  const angle = (opp: number, s1: number, s2: number) => {
    const denom = 2 * s1 * s2;
    if (denom < EPS) return 0;
    const cosv = Math.max(-1, Math.min(1, (s1 * s1 + s2 * s2 - opp * opp) / denom));
    return (Math.acos(cosv) * 180) / Math.PI;
  };
  // angle at a is opposite bc, at b opposite ca, at c opposite ab
  return [angle(bc, ab, ca), angle(ca, ab, bc), angle(ab, bc, ca)];
}

export function minAngleDeg(a: Point, b: Point, c: Point): number {
  return Math.min(...triangleAngles(a, b, c));
}

export function polygonSignedArea(poly: Point[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function ensureCCW(poly: Point[]): Point[] {
  return polygonSignedArea(poly) < 0 ? [...poly].reverse() : poly.map((p) => ({ ...p }));
}

/** Proper segment intersection (interior-interior crossing). */
export function segmentsProperlyIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (
    ((o1 > GEOM_EPS && o2 < -GEOM_EPS) || (o1 < -GEOM_EPS && o2 > GEOM_EPS)) &&
    ((o3 > GEOM_EPS && o4 < -GEOM_EPS) || (o3 < -GEOM_EPS && o4 > GEOM_EPS))
  );
}

/** Segment intersection including touching endpoints and collinear overlaps. */
export function segmentsIntersectInclusive(a: Point, b: Point, c: Point, d: Point, eps = 1e-7): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
      ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) return true;
  const onSeg = (p: Point, q: Point, r: Point) => {
    if (Math.abs(orient(p, q, r)) > eps) return false;
    return (
      r.x >= Math.min(p.x, q.x) - eps && r.x <= Math.max(p.x, q.x) + eps &&
      r.y >= Math.min(p.y, q.y) - eps && r.y <= Math.max(p.y, q.y) + eps
    );
  };
  return (
    onSeg(a, b, c) || onSeg(a, b, d) || onSeg(c, d, a) || onSeg(c, d, b)
  );
}

export function polygonCentroid(poly: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

export function triangleCentroid(a: Point, b: Point, c: Point): Point {
  return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
}

/** Parameter interval (t0,t1) where open segment a->b lies strictly inside the CCW triangle (v0,v1,v2). */
export function segmentTriangleInteriorInterval(
  a: Point,
  b: Point,
  v0: Point,
  v1: Point,
  v2: Point,
  eps = 1e-9,
): [number, number] | null {
  // Clip segment against the three closed half-planes of the CCW triangle.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const verts: Point[] = [v0, v1, v2];
  for (let i = 0; i < 3; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % 3];
    // interior is left of p->q: cross(q-p, x-p) > 0
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const num = ex * (a.y - p.y) - ey * (a.x - p.x); // cross(e, a-p)
    const den = ex * dy - ey * dx; // cross(e, d)
    // need num + t*den > 0
    if (Math.abs(den) < 1e-14) {
      if (num <= eps) return null; // parallel and outside/on edge
    } else if (den > 0) {
      const t = -num / den;
      if (t > t0) t0 = t;
    } else {
      const t = -num / den;
      if (t < t1) t1 = t;
    }
  }
  // Strict interior requires shrinking away from boundaries. A positive open interval
  // is enough for our traversal. We shrink slightly so boundary-only touches are excluded.
  const span = t1 - t0;
  if (span <= 1e-10) return null;
  return [t0, t1];
}

/** True if the open segment ab enters the strict interior of CCW/CW simple polygon. */
export function segmentEntersPolygonInterior(a: Point, b: Point, poly: Point[], eps = 1e-8): boolean {
  const n = poly.length;
  const ts: number[] = [0, 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < eps * eps) return false;
  for (let i = 0; i < n; i++) {
    const c = poly[i];
    const d = poly[(i + 1) % n];
    const o1 = orient(a, b, c);
    const o2 = orient(a, b, d);
    if ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) {
      // proper intersection param along ab
      const sx = d.x - c.x;
      const sy = d.y - c.y;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) > 1e-14) {
        const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denom;
        if (t > 0 && t < 1) ts.push(t);
      }
    } else {
      // endpoint touching / collinear: add parameters of edge endpoints projected on ab
      for (const p of [c, d]) {
        if (Math.abs(orient(a, b, p)) <= 1e-7) {
          const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
          if (t > 0 && t < 1) ts.push(t);
        }
      }
    }
  }
  ts.sort((x, y) => x - y);
  const uniq: number[] = [];
  for (const t of ts) {
    if (uniq.length === 0 || Math.abs(t - uniq[uniq.length - 1]) > 1e-7) uniq.push(t);
  }
  for (let i = 0; i + 1 < uniq.length; i++) {
    if (uniq[i + 1] - uniq[i] < 1e-9) continue;
    const t = (uniq[i] + uniq[i + 1]) / 2;
    const p = lerp(a, b, t);
    if (pointInPolygonLocation(p, poly) === 'inside') return true;
  }
  return false;
}

export type PointPolyLocation = 'inside' | 'outside' | 'boundary';

export function pointInPolygonLocation(p: Point, poly: Point[], eps = 1e-8): PointPolyLocation {
  const n = poly.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[i];
    const b = poly[j];
    // boundary check
    if (
      Math.abs(orient(a, b, p)) <= eps &&
      p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps &&
      p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps
    ) {
      return 'boundary';
    }
    const intersect =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (intersect) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function pointInPolygonStrict(p: Point, poly: Point[], eps = 1e-8): boolean {
  return pointInPolygonLocation(p, poly, eps) === 'inside';
}

export function pointInTriangleStrict(p: Point, a: Point, b: Point, c: Point, eps = 1e-9): boolean {
  const o1 = orient(a, b, p);
  const o2 = orient(b, c, p);
  const o3 = orient(c, a, p);
  if (orient(a, b, c) >= 0) return o1 > eps && o2 > eps && o3 > eps;
  return o1 < -eps && o2 < -eps && o3 < -eps;
}
