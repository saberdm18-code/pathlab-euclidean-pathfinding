import type { Point } from '../geometry/types';

/**
 * Small, self-contained geometry helpers for the educational section.
 * These are intentionally separate from the main PathLab algorithm engine.
 */

export interface Poly {
  id?: string;
  vertices: Point[];
}

export function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function polylineLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const cross = (a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (cross) inside = !inside;
  }
  return inside;
}

function side(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsProperlyIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const eps = 1e-9;
  const o1 = side(a, b, c);
  const o2 = side(a, b, d);
  const o3 = side(c, d, a);
  const o4 = side(c, d, b);
  return ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps));
}

/** True when the open segment a-b does not cross any obstacle edge and its middle is in free space. */
export function visibleSegment(a: Point, b: Point, obstacles: Poly[]): boolean {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  for (const o of obstacles) {
    if (pointInPolygon(mid, o.vertices)) return false;
  }
  for (const o of obstacles) {
    const n = o.vertices.length;
    for (let k = 0; k < n; k++) {
      const c = o.vertices[k];
      const d = o.vertices[(k + 1) % n];
      if (samePoint(c, a) || samePoint(c, b) || samePoint(d, a) || samePoint(d, b)) continue;
      if (segmentsProperlyIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

/** Simple visibility graph over the given nodes (indices). */
export function visibilityGraph(nodes: Point[], obstacles: Poly[]): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (obstacles.some((o) => pointInPolygon(nodes[i], o.vertices))) continue;
    for (let j = i + 1; j < nodes.length; j++) {
      if (obstacles.some((o) => pointInPolygon(nodes[j], o.vertices))) continue;
      if (visibleSegment(nodes[i], nodes[j], obstacles)) edges.push([i, j]);
    }
  }
  return edges;
}

export interface WeightedEdge {
  u: number;
  v: number;
  w: number;
}

/** Undirected Dijkstra (small graphs). */
export function dijkstra(n: number, edges: WeightedEdge[], source: number, target: number) {
  const d = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const used = new Array<boolean>(n).fill(false);
  const adj: { v: number; w: number }[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    adj[e.u].push({ v: e.v, w: e.w });
    adj[e.v].push({ v: e.u, w: e.w });
  }
  d[source] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (!used[i] && (u < 0 || d[i] < d[u])) u = i;
    }
    if (u < 0 || !isFinite(d[u])) break;
    used[u] = true;
    if (u === target) break;
    for (const e of adj[u]) {
      const nd = d[u] + e.w;
      if (nd < d[e.v] - 1e-12) {
        d[e.v] = nd;
        prev[e.v] = u;
      }
    }
  }
  const path: number[] = [];
  if (isFinite(d[target])) {
    let c = target;
    for (let guard = 0; guard <= n && c !== -1; guard++) {
      path.push(c);
      if (c === source) break;
      c = prev[c];
    }
    path.reverse();
  }
  return { dist: d[target], path };
}

export function rect(x0: number, y0: number, x1: number, y1: number): Point[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/* ------------------------------------------------------------------ */
/* Coarse grid demonstrations (wavefront and approximate graph path)   */
/* ------------------------------------------------------------------ */

export interface WaveGrid {
  cols: number;
  rows: number;
  cell: number;
  /** BFS distance in cells, -1 for blocked or unreachable. */
  dist: number[];
  blocked: boolean[];
  maxDist: number;
  startCell: [number, number];
}

function cellBlocked(width: number, height: number, cell: number, obstacles: Poly[]) {
  const cols = Math.round(width / cell);
  const rows = Math.round(height / cell);
  const blocked = new Array<boolean>(cols * rows).fill(false);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const c = { x: (i + 0.5) * cell, y: (j + 0.5) * cell };
      if (obstacles.some((o) => pointInPolygon(c, o.vertices))) blocked[j * cols + i] = true;
    }
  }
  return { cols, rows, blocked };
}

/**
 * Wavefront on a coarse 4-neighbour grid (conceptual demo only).
 * It is a discrete BFS, not the exact continuous Dijkstra of the paper.
 */
export function waveGrid(width: number, height: number, cell: number, obstacles: Poly[], start: Point): WaveGrid {
  const { cols, rows, blocked } = cellBlocked(width, height, cell, obstacles);
  const dist = new Array<number>(cols * rows).fill(-1);
  const idx = (i: number, j: number) => j * cols + i;
  const si = Math.min(cols - 1, Math.max(0, Math.floor(start.x / cell)));
  const sj = Math.min(rows - 1, Math.max(0, Math.floor(start.y / cell)));
  const queue: number[] = [];
  if (!blocked[idx(si, sj)]) {
    dist[idx(si, sj)] = 0;
    queue.push(idx(si, sj));
  }
  let head = 0;
  let maxDist = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < queue.length) {
    const cur = queue[head++];
    const ci = cur % cols;
    const cj = Math.floor(cur / cols);
    const d = dist[cur];
    if (d > maxDist) maxDist = d;
    for (const [di, dj] of dirs) {
      const ni = ci + di;
      const nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const k = idx(ni, nj);
      if (blocked[k] || dist[k] >= 0) continue;
      dist[k] = d + 1;
      queue.push(k);
    }
  }
  return { cols, rows, cell, dist, blocked, maxDist, startCell: [si, sj] };
}

export function freeCellCenters(width: number, height: number, cell: number, obstacles: Poly[]): Point[] {
  const { cols, rows, blocked } = cellBlocked(width, height, cell, obstacles);
  const out: Point[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!blocked[j * cols + i]) out.push({ x: (i + 0.5) * cell, y: (j + 0.5) * cell });
    }
  }
  return out;
}

export interface GridPathResult {
  points: Point[];
  centers: Point[];
  length: number;
  visited: number;
}

/**
 * 8-neighbour grid Dijkstra, used as a simple "approximate graph" demo.
 * Diagonals may not cut through blocked cells.
 */
export function gridShortestPath(
  width: number,
  height: number,
  cell: number,
  obstacles: Poly[],
  start: Point,
  target: Point,
): GridPathResult | null {
  const { cols, rows, blocked } = cellBlocked(width, height, cell, obstacles);
  const idx = (i: number, j: number) => j * cols + i;
  const sc: [number, number] = [
    Math.min(cols - 1, Math.max(0, Math.floor(start.x / cell))),
    Math.min(rows - 1, Math.max(0, Math.floor(start.y / cell))),
  ];
  const tc: [number, number] = [
    Math.min(cols - 1, Math.max(0, Math.floor(target.x / cell))),
    Math.min(rows - 1, Math.max(0, Math.floor(target.y / cell))),
  ];
  const sIdx = idx(sc[0], sc[1]);
  const tIdx = idx(tc[0], tc[1]);
  if (blocked[sIdx] || blocked[tIdx]) return null;
  const n = cols * rows;
  const d = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const used = new Array<boolean>(n).fill(false);
  d[sIdx] = 0;
  let visited = 0;
  const SQ2 = Math.SQRT2;
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (!used[i] && (u < 0 || d[i] < d[u])) u = i;
    }
    if (u < 0 || !isFinite(d[u])) break;
    used[u] = true;
    visited++;
    if (u === tIdx) break;
    const ci = u % cols;
    const cj = Math.floor(u / cols);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const k = idx(ni, nj);
        if (blocked[k]) continue;
        if (di !== 0 && dj !== 0) {
          if (blocked[idx(ci + di, cj)] || blocked[idx(ci, cj + dj)]) continue;
        }
        const step = di !== 0 && dj !== 0 ? SQ2 : 1;
        const nd = d[u] + step;
        if (nd < d[k] - 1e-12) {
          d[k] = nd;
          prev[k] = u;
        }
      }
    }
  }
  if (!isFinite(d[tIdx])) return null;
  const cellsPath: { i: number; j: number }[] = [];
  let c = tIdx;
  for (let guard = 0; guard <= n && c !== -1; guard++) {
    cellsPath.push({ i: c % cols, j: Math.floor(c / cols) });
    if (c === sIdx) break;
    c = prev[c];
  }
  cellsPath.reverse();
  const centers: Point[] = cellsPath.map((c) => ({ x: (c.i + 0.5) * cell, y: (c.j + 0.5) * cell }));
  const points: Point[] = [start, ...centers, target];
  return { points, centers, length: polylineLength(points), visited };
}

/* ------------------------------------------------------------------ */
/* Funnel algorithm (Mononen's "simple stupid funnel"), y-up world     */
/* ------------------------------------------------------------------ */

export interface Portal {
  /** Left = upper side of the travel direction in a y-up coordinate system. */
  left: Point;
  right: Point;
}

export interface FunnelSnapshot {
  portalIndex: number;
  apex: Point;
  /** Current upper (left) boundary point of the funnel. */
  upper: Point;
  /** Current lower (right) boundary point of the funnel. */
  lower: Point;
  path: Point[];
  /** True when the apex was moved while processing this portal. */
  crossed: boolean;
}

export interface FunnelResult {
  path: Point[];
  snapshots: FunnelSnapshot[];
}

function triArea(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
}

/**
 * In a y-up world, the "left" side of travel is the upper side.
 * Mononen's formulation assumes the opposite screen orientation, so the
 * portal sides are swapped internally and swapped back for snapshots.
 */
export function funnelYUp(portals: Portal[]): FunnelResult {
  const n = portals.length;
  const mp = portals.map((p) => ({ left: p.right, right: p.left }));
  const path: Point[] = [];
  const snapshots: FunnelSnapshot[] = [];
  let apex = mp[0].left;
  let left = mp[0].left;
  let right = mp[0].right;
  let apexIdx = 0;
  let leftIdx = 0;
  let rightIdx = 0;
  path.push(apex);

  for (let i = 1; i < n; i++) {
    let crossed = false;
    const L = mp[i].left;
    const R = mp[i].right;
    // Update the lower (Mononen "right") side.
    if (triArea(apex, right, R) <= 0) {
      if (same(apex, right) || triArea(apex, left, R) > 0) {
        right = R;
        rightIdx = i;
      } else {
        path.push(left);
        apex = left;
        apexIdx = leftIdx;
        left = apex;
        right = apex;
        leftIdx = apexIdx;
        rightIdx = apexIdx;
        i = apexIdx;
        continue;
      }
    }
    // Update the upper (Mononen "left") side.
    if (triArea(apex, left, L) >= 0) {
      if (same(apex, left) || triArea(apex, right, L) < 0) {
        left = L;
        leftIdx = i;
      } else {
        path.push(right);
        apex = right;
        apexIdx = rightIdx;
        left = apex;
        right = apex;
        leftIdx = apexIdx;
        rightIdx = apexIdx;
        i = apexIdx;
        continue;
      }
    }
    // A crossing may also have happened on an earlier portal of this iteration.
    if (path.length > 0 && !same(path[path.length - 1], apex)) {
      crossed = true;
    }
    snapshots.push({
      portalIndex: i,
      apex: { ...apex },
      upper: { ...right },
      lower: { ...left },
      path: path.map((p) => ({ ...p })),
      crossed,
    });
  }
  const end = portals[n - 1].left;
  if (!same(path[path.length - 1], end)) path.push({ ...end });
  return { path, snapshots };
}
