import type { Environment, Point } from '../geometry/types';
import { pointsVisible } from '../geometry/polygon';
import { dist } from '../geometry/predicates';
import type { SearchEdge } from './dijkstra';

export interface VGVertex {
  x: number;
  y: number;
  role: 'obstacle' | 'query';
  obstacle?: number;
}

export interface VGEdge {
  u: number;
  v: number;
  w: number;
}

export interface VisibilityGraphData {
  vertices: VGVertex[];
  source: number;
  target: number;
  edges: VGEdge[];
  adj: SearchEdge[][];
  buildTimeMs: number;
}

export function buildVisibilityVertices(env: Environment): { vertices: VGVertex[]; source: number; target: number } {
  const vertices: VGVertex[] = [];
  const findOrAdd = (p: Point, role: 'obstacle' | 'query', obstacle?: number): number => {
    for (let i = 0; i < vertices.length; i++) {
      if (Math.abs(vertices[i].x - p.x) < 1e-6 && Math.abs(vertices[i].y - p.y) < 1e-6) return i;
    }
    vertices.push({ x: p.x, y: p.y, role, obstacle });
    return vertices.length - 1;
  };
  env.obstacles.forEach((o, oi) => {
    for (const v of o.vertices) findOrAdd(v, 'obstacle', oi);
  });
  const source = findOrAdd(env.start, 'query');
  const target = findOrAdd(env.target, 'query');
  return { vertices, source, target };
}

/** Exact visibility graph: all obstacle vertices (+ free query points), edges between mutually visible pairs. */
export function buildVisibilityGraph(env: Environment): VisibilityGraphData {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { vertices, source, target } = buildVisibilityVertices(env);
  const n = vertices.length;
  const edges: VGEdge[] = [];
  const adj: SearchEdge[][] = vertices.map(() => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = vertices[i];
      const b = vertices[j];
      if (pointsVisible(a, b, env.obstacles)) {
        const w = dist(a, b);
        const id = edges.length;
        edges.push({ u: i, v: j, w });
        adj[i].push({ to: j, w, edgeId: id });
        adj[j].push({ to: i, w, edgeId: id });
      }
    }
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { vertices, source, target, edges, adj, buildTimeMs: t1 - t0 };
}

export interface LazyVisibilityResult {
  dist: number;
  path: number[];
  settledOrder: number[];
  visibilityChecks: number;
  edgeCount: number;
  operations: number;
}

/**
 * Online / lazy visibility search: A* from s to t where visibility edges from an
 * expanded vertex are computed on demand (no full visibility-graph preprocessing).
 * This is an educational online variant (not the exact method of Hechenberger et al.).
 */
export function lazyVisibilitySearch(
  env: Environment,
  vertices: VGVertex[],
  source: number,
  target: number,
  options: { onCheck?: (i: number, j: number, visible: boolean) => void } = {},
): LazyVisibilityResult {
  const n = vertices.length;
  const g = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const expandedEdges = new Set<string>();
  const adj: SearchEdge[][] = vertices.map(() => []);
  const heap: { node: number; key: number }[] = [];
  const push = (node: number, key: number) => {
    heap.push({ node, key });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].key <= heap[i].key) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].key < heap[m].key) m = l;
        if (r < heap.length && heap[r].key < heap[m].key) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (i: number) => dist(vertices[i], vertices[target]);
  g[source] = 0;
  push(source, h(source));
  const settledOrder: number[] = [];
  let visibilityChecks = 0;
  let edgeCount = 0;
  let operations = 0;
  while (heap.length) {
    const it = pop();
    const u = it.node;
    if (settled[u]) continue;
    if (it.key > g[u] + h(u) + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    operations++;
    if (u === target) break;
    // Discover visibility edges from u on demand
    for (let v = 0; v < n; v++) {
      if (v === u || settled[v]) continue;
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (expandedEdges.has(key)) continue;
      expandedEdges.add(key);
      operations++;
      visibilityChecks++;
      const visible = pointsVisible(vertices[u], vertices[v], env.obstacles);
      options.onCheck?.(u, v, visible);
      if (!visible) continue;
      const w = dist(vertices[u], vertices[v]);
      edgeCount++;
      adj[u].push({ to: v, w });
      adj[v].push({ to: u, w });
      if (settled[v]) continue;
      const nd = g[u] + w;
      if (nd + 1e-12 < g[v]) {
        g[v] = nd;
        prev[v] = u;
        push(v, nd + h(v));
      }
    }
  }
  const path: number[] = [];
  if (isFinite(g[target])) {
    let cur = target;
    let guard = 0;
    while (cur !== -1 && guard < n + 5) {
      path.push(cur);
      if (cur === source) break;
      cur = prev[cur];
      guard++;
    }
    path.reverse();
  }
  return { dist: g[target], path, settledOrder, visibilityChecks, edgeCount, operations };
}
