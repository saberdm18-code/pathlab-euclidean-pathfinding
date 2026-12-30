export interface SearchEdge {
  to: number;
  w: number;
  edgeId?: number;
}

export interface HeapItem {
  node: number;
  key: number;
}

/** Minimal binary min-heap with duplicate entries (lazy decrease-key). */
export class MinHeap {
  private a: HeapItem[] = [];
  get size(): number {
    return this.a.length;
  }
  peek(): HeapItem | null {
    return this.a.length ? this.a[0] : null;
  }
  push(item: HeapItem): void {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].key <= a[i].key) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): HeapItem | null {
    const a = this.a;
    if (!a.length) return null;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].key < a[m].key) m = l;
        if (r < a.length && a[r].key < a[m].key) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  toArray(): HeapItem[] {
    return [...this.a].sort((x, y) => x.key - y.key);
  }
}

export interface DijkstraResult {
  dist: number[];
  prevVertex: number[];
  prevEdge: number[];
  path: number[]; // vertex sequence
  settledOrder: number[];
  settledCount: number;
  relaxations: number;
  reached: boolean;
  operations: number;
}

export function dijkstra(
  adj: SearchEdge[][],
  source: number,
  target: number,
  options: { heuristic?: (v: number) => number; stopWhenTargetSettled?: boolean; forbiddenNode?: number } = {},
): DijkstraResult {
  const n = adj.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prevVertex = new Array<number>(n).fill(-1);
  const prevEdge = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const heap = new MinHeap();
  const h = options.heuristic ?? (() => 0);
  dist[source] = 0;
  heap.push({ node: source, key: h(source) });
  let relaxations = 0;
  let operations = 0;
  let reached = false;
  const forbidden = options.forbiddenNode ?? -1;
  while (heap.size) {
    const item = heap.pop()!;
    const u = item.node;
    if (settled[u]) continue;
    const du = dist[u];
    // lazy entries: skip stale
    if (item.key > du + h(u) + 1e-12) continue;
    settled[u] = true;
    settledOrder.push(u);
    operations++;
    if (u === target) {
      reached = true;
      if (options.stopWhenTargetSettled !== false) break;
    }
    for (const e of adj[u]) {
      if (e.to === forbidden || settled[e.to]) continue;
      relaxations++;
      const nd = du + e.w;
      if (nd + 1e-12 < dist[e.to]) {
        dist[e.to] = nd;
        prevVertex[e.to] = u;
        prevEdge[e.to] = e.edgeId ?? -1;
        heap.push({ node: e.to, key: nd + h(e.to) });
      }
    }
  }
  const path: number[] = [];
  if (isFinite(dist[target])) {
    let cur = target;
    let guard = 0;
    while (cur !== -1 && guard < n + 5) {
      path.push(cur);
      if (cur === source) break;
      cur = prevVertex[cur];
      guard++;
    }
    path.reverse();
  }
  return {
    dist,
    prevVertex,
    prevEdge,
    path,
    settledOrder,
    settledCount: settledOrder.length,
    relaxations,
    reached: reached && path.length > 0 && path[0] === source && path[path.length - 1] === target,
    operations: operations + relaxations,
  };
}

/** A* with a consistent (Euclidean) heuristic on undirected graphs. */
export function astar(
  adj: SearchEdge[][],
  source: number,
  target: number,
  heuristic: (v: number) => number,
): DijkstraResult {
  // For a consistent heuristic, A* settlement equals Dijkstra with the same distances.
  // We re-implement to keep settlement order explicit and count operations.
  const n = adj.length;
  const g = new Array<number>(n).fill(Infinity);
  const prevVertex = new Array<number>(n).fill(-1);
  const prevEdge = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  const settledOrder: number[] = [];
  const heap = new MinHeap();
  g[source] = 0;
  heap.push({ node: source, key: heuristic(source) });
  let relaxations = 0;
  let reached = false;
  while (heap.size) {
    const item = heap.pop()!;
    const u = item.node;
    if (settled[u]) continue;
    if (item.key > g[u] + heuristic(u) + 1e-9) continue;
    settled[u] = true;
    settledOrder.push(u);
    if (u === target) {
      reached = true;
      break;
    }
    for (const e of adj[u]) {
      if (settled[e.to]) continue;
      relaxations++;
      const nd = g[u] + e.w;
      if (nd + 1e-12 < g[e.to]) {
        g[e.to] = nd;
        prevVertex[e.to] = u;
        prevEdge[e.to] = e.edgeId ?? -1;
        heap.push({ node: e.to, key: nd + heuristic(e.to) });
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
      cur = prevVertex[cur];
      guard++;
    }
    path.reverse();
  }
  return {
    dist: g,
    prevVertex,
    prevEdge,
    path,
    settledOrder,
    settledCount: settledOrder.length,
    relaxations,
    reached,
    operations: settledOrder.length + relaxations,
  };
}
