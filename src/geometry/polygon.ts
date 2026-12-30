import type { Environment, Obstacle, Point } from './types';
import {
  GEOM_EPS,
  dist,
  ensureCCW,
  lerp,
  orient,
  pointInPolygonLocation,
  pointInPolygonStrict,
  pointInTriangleStrict,
  polygonSignedArea,
  segmentEntersPolygonInterior,
  segmentTriangleInteriorInterval,
  segmentsIntersectInclusive,
  segmentsProperlyIntersect,
  sub,
  dot,
  EPS,
} from './predicates';

export function segmentBlockedByObstacles(a: Point, b: Point, obstacles: Obstacle[]): boolean {
  for (const o of obstacles) {
    if (segmentEntersPolygonInterior(a, b, o.vertices)) return true;
  }
  return false;
}

/** Brute-force visibility test (used for validation and small fallbacks). */
export function pointsVisible(a: Point, b: Point, obstacles: Obstacle[]): boolean {
  if (dist(a, b) < 1e-9) return true;
  return !segmentBlockedByObstacles(a, b, obstacles);
}

/** Proper segment-segment intersection excluding shared endpoints. */
export function properSegmentCrossAnyEdge(
  a: Point,
  b: Point,
  poly: Point[],
  skipVertexIndex?: number,
): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (i === skipVertexIndex || j === skipVertexIndex) continue;
    if (segmentsProperlyIntersect(a, b, poly[i], poly[j])) return true;
  }
  return false;
}

export function isPolygonSimple(poly: Point[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  if (Math.abs(polygonSignedArea(poly)) < 1e-6) return false;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsIntersectInclusive(a, b, c, d, 1e-6)) {
        // collinear adjacent-like touching is not simple
        return false;
      }
    }
  }
  // Collinear consecutive edges are allowed, but a vertex lying on another non-adjacent edge is not.
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    for (let j = 0; j < n; j++) {
      if (j === i || (j + 1) % n === i || j === (i + n - 1) % n) continue;
      const a = poly[j];
      const b = poly[(j + 1) % n];
      if (Math.abs(orient(a, b, p)) < 1e-7) {
        const minx = Math.min(a.x, b.x) - 1e-7;
        const maxx = Math.max(a.x, b.x) + 1e-7;
        const miny = Math.min(a.y, b.y) - 1e-7;
        const maxy = Math.max(a.y, b.y) + 1e-7;
        if (p.x >= minx && p.x <= maxx && p.y >= miny && p.y <= maxy) return false;
      }
    }
  }
  return true;
}

export function polygonsDisjoint(a: Obstacle, b: Obstacle): boolean {
  const pa = a.vertices;
  const pb = b.vertices;
  for (let i = 0; i < pa.length; i++) {
    const a1 = pa[i];
    const a2 = pa[(i + 1) % pa.length];
    for (let j = 0; j < pb.length; j++) {
      const b1 = pb[j];
      const b2 = pb[(j + 1) % pb.length];
      if (segmentsIntersectInclusive(a1, a2, b1, b2, 1e-6)) return false;
    }
  }
  // One polygon strictly inside another counts as overlap.
  if (pointInPolygonLocation(pa[0], pb) !== 'outside') return false;
  if (pointInPolygonLocation(pb[0], pa) !== 'outside') return false;
  return true;
}

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

export function validateEnvironment(env: Environment): ValidationResult {
  const W = env.width;
  const H = env.height;
  const margin = 0.5;
  for (const o of env.obstacles) {
    if (o.vertices.length < 3) return { ok: false, error: 'هر مانع باید حداقل سه رأس داشته باشد.' };
    for (const p of o.vertices) {
      if (p.x < margin || p.x > W - margin || p.y < margin || p.y > H - margin) {
        return { ok: false, error: 'رأس‌های مانع باید داخل کادر محیط بمانند.' };
      }
    }
    if (!isPolygonSimple(o.vertices)) {
      return { ok: false, error: 'چندضلعی مانع باید ساده و بدون خودتقاطع باشد.' };
    }
  }
  for (let i = 0; i < env.obstacles.length; i++) {
    for (let j = i + 1; j < env.obstacles.length; j++) {
      if (!polygonsDisjoint(env.obstacles[i], env.obstacles[j])) {
        return { ok: false, error: 'موانع نباید یکدیگر را قطع کنند یا در هم بیفتند.' };
      }
    }
  }
  for (const [name, p] of [
    ['مبدأ', env.start],
    ['مقصد', env.target],
  ] as const) {
    if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) {
      return { ok: false, error: `${name} باید داخل کادر محیط باشد.` };
    }
    for (const o of env.obstacles) {
      if (pointInPolygonStrict(p, o.vertices)) {
        return { ok: false, error: `${name} نباید داخل مانع باشد.` };
      }
    }
  }
  return { ok: true };
}

/** Convex corner check for lower-bound polygon simplification (paper Section 5.2). */
export function isConvexCornerWithClearEar(poly: Point[], index: number): boolean {
  const n = poly.length;
  if (n <= 3) return false;
  const a = poly[(index + n - 1) % n];
  const b = poly[index];
  const c = poly[(index + 1) % n];
  const area = polygonSignedArea(poly);
  const turn = orient(a, b, c);
  // For CCW polygon a convex corner turns left (turn > 0), for CW it turns right.
  if (area > 0 ? turn <= 1e-7 : turn >= -1e-7) return false;
  // The ear triangle (a,b,c) must not be intersected by any other polygon edge.
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    if (i === index || (i + 1) % n === index || (i + 2) % n === index) continue;
    // ignore the edges incident to a, b, c themselves
    if (
      (i === (index + n - 1) % n) || (i === (index + 1) % n)
    ) continue;
    // clip edge pq against triangle interior; any positive interval means intersection
    const interval = segmentTriangleInteriorInterval(p, q, a, b, c);
    if (interval) return false;
    // Also test edges' endpoints strictly inside the ear and edge crossings of the ear boundary.
    if (pointInTriangleStrict(p, a, b, c) || pointInTriangleStrict(q, a, b, c)) return false;
    if (
      segmentsProperlyIntersect(p, q, a, b) ||
      segmentsProperlyIntersect(p, q, b, c) ||
      segmentsProperlyIntersect(p, q, c, a)
    ) {
      return false;
    }
  }
  return true;
}

export function removedAreaAt(poly: Point[], index: number): number {
  const n = poly.length;
  const a = poly[(index + n - 1) % n];
  const b = poly[index];
  const c = poly[(index + 1) % n];
  return Math.abs(orient(a, b, c)) / 2;
}

export function polylineLength(points: Point[]): number {
  let s = 0;
  for (let i = 0; i + 1 < points.length; i++) s += dist(points[i], points[i + 1]);
  return s;
}

/** True if any segment of the polyline enters an obstacle interior. */
export function pathCollidesWithObstacles(points: Point[], obstacles: Obstacle[]): boolean {
  if (points.length < 2) return false;
  for (let i = 0; i + 1 < points.length; i++) {
    if (segmentBlockedByObstacles(points[i], points[i + 1], obstacles)) return true;
  }
  return false;
}

export function findFirstCollision(points: Point[], obstacles: Obstacle[]): number {
  for (let i = 0; i + 1 < points.length; i++) {
    if (segmentBlockedByObstacles(points[i], points[i + 1], obstacles)) return i;
  }
  return -1;
}

export function nearestObstacleVertex(env: Environment, p: Point, maxDist = 2.5): { point: Point; obstacleIndex: number; vertexIndex: number } | null {
  let best: { point: Point; obstacleIndex: number; vertexIndex: number; d: number } | null = null;
  for (let oi = 0; oi < env.obstacles.length; oi++) {
    const o = env.obstacles[oi];
    for (let vi = 0; vi < o.vertices.length; vi++) {
      const v = o.vertices[vi];
      const d = dist(v, p);
      if (d <= maxDist && (best === null || d < best.d)) {
        best = { point: v, obstacleIndex: oi, vertexIndex: vi, d };
      }
    }
  }
  return best === null ? null : { point: best.point, obstacleIndex: best.obstacleIndex, vertexIndex: best.vertexIndex };
}

export function pointSegmentDistanceSigned(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < EPS) return dist(p, a);
  let t = dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, lerp(a, b, t));
}

export { ensureCCW, GEOM_EPS };
