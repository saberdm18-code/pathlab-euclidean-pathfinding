import type { Graph, GraphEdge, GraphVertex } from '../geometry/graph';
import { MinHeap } from './dijkstra';
import type { Point } from '../geometry/types';

export interface WitnessCheck {
  u: number;
  w: number;
  limit: number;
  witnessDist: number;
  found: boolean;
  settled: number;
}

export interface ContractEvent {
  v: number;
  rank: number;
  priority: number;
  degree: number;
  removedEdges: number[];
  addedShortcuts: number[];
  witnessChecks: WitnessCheck[];
}

export interface CHStructure {
  base: Graph;
  vertices: GraphVertex[];
  edges: GraphEdge[]; // originals first (ids preserved) + shortcuts
  originalEdgeCount: number;
  rank: number[]; // contraction rank per vertex; -1 = inactive / not contracted
  order: number[];
  activeVertices: boolean[];
  shortcuts: number[];
  events: ContractEvent[];
  initialPriorities: { v: number; priority: number; degree: number; shortcutsNeeded: number }[];
  prepTimeMs: number;
  witnessSettledTotal: number;
  witnessCallsTotal: number;
}

interface WorkEntry {
  to: number;
  edge: number;
}

function cloneBaseEdges(base: Graph): GraphEdge[] {
  return base.edges.map((e) => ({ ...e }));
}

function buildWorkAdj(vertices: GraphVertex[], edges: GraphEdge[]): Map<number, number>[] {
  const adj: Map<number, number>[] = vertices.map(() => new Map());
  for (const e of edges) {
    if (!vertices[e.u].active || !vertices[e.v].active) continue;
    adj[e.u].set(e.v, e.id);
    adj[e.v].set(e.u, e.id);
  }
  return adj;
}

/** Build a Contraction Hierarchy with the edge-difference ordering heuristic. */
export function buildCH(base: Graph, options: { recordWitness?: boolean } = {}): CHStructure {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const vertices = base.vertices.map((v) => ({ ...v }));
  const edges = cloneBaseEdges(base);
  const originalEdgeCount = base.edges.length;
  const n = vertices.length;
  const activeVertices = vertices.map((v) => v.active && base.adj[v.id].length > 0);
  const rank = new Array<number>(n).fill(-1);
  const order: number[] = [];
  const workAdj = buildWorkAdj(vertices, edges);
  const shortcuts: number[] = [];
  const events: ContractEvent[] = [];
  let witnessSettledTotal = 0;
  let witnessCallsTotal = 0;

  const witnessSearch = (source: number, target: number, limit: number, forbidden: number): { dist: number; settled: number } => {
    witnessCallsTotal++;
    const dist = new Map<number, number>();
    const settled = new Set<number>();
    const heap = new MinHeap();
    dist.set(source, 0);
    heap.push({ node: source, key: 0 });
    let settledCount = 0;
    while (heap.size) {
      const it = heap.pop()!;
      const u = it.node;
      if (settled.has(u)) continue;
      if (it.key > limit + 1e-9) break;
      settled.add(u);
      settledCount++;
      if (u === target) {
        witnessSettledTotal += settledCount;
        return { dist: it.key, settled: settledCount };
      }
      const m = workAdj[u];
      if (!m) continue;
      for (const [to, edgeId] of m) {
        if (to === forbidden || settled.has(to)) continue;
        const nd = it.key + edges[edgeId].w;
        if (nd > limit + 1e-9) continue;
        const prev = dist.get(to);
        if (prev === undefined || nd + 1e-12 < prev) {
          dist.set(to, nd);
          heap.push({ node: to, key: nd });
        }
      }
    }
    witnessSettledTotal += settledCount;
    return { dist: Infinity, settled: settledCount };
  };

  const simulateContraction = (v: number, record: boolean): {
    degree: number;
    shortcutCount: number;
    removedEdges: number[];
    addedShortcuts: GraphEdge[];
    checks: WitnessCheck[];
    activeNeighbors: number[];
  } => {
    const m = workAdj[v];
    const neighbors: number[] = [];
    const incidentEdges: number[] = [];
    if (m) {
      for (const [to, edgeId] of m) {
        if (!vertices[to].active || m.has(to) === false) continue;
        // only active (uncontracted) neighbors are present in workAdj by construction
        neighbors.push(to);
        incidentEdges.push(edgeId);
      }
    }
    // Pair neighbor edges by lookup
    const checks: WitnessCheck[] = [];
    const addedShortcuts: GraphEdge[] = [];
    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const u = neighbors[i];
        const w = neighbors[j];
        const e1 = workAdj[v].get(u)!;
        const e2 = workAdj[v].get(w)!;
        const limit = edges[e1].w + edges[e2].w;
        const wit = witnessSearch(u, w, limit, v);
        const found = wit.dist <= limit + 1e-9;
        if (record) {
          checks.push({ u, w, limit, witnessDist: wit.dist, found, settled: wit.settled });
        }
        if (!found) {
          const newId = edges.length;
          const sc: GraphEdge = {
            id: newId,
            u,
            v: w,
            w: limit,
            shortcut: true,
            skip: v,
            childA: e1,
            childB: e2,
          };
          if (record) {
            edges.push(sc);
            addedShortcuts.push(sc);
          } else {
            // account for id space in simulation: simulate count only
            addedShortcuts.push(sc);
          }
        }
      }
    }
    return {
      degree: neighbors.length,
      shortcutCount: addedShortcuts.length,
      removedEdges: incidentEdges,
      addedShortcuts,
      checks,
      activeNeighbors: neighbors,
    };
  };

  // Priority = edge difference = (#shortcuts needed) - (degree in active graph)
  const computePriority = (v: number): { priority: number; degree: number; shortcutsNeeded: number } => {
    const sim = simulateContraction(v, false);
    return { priority: sim.shortcutCount - sim.degree, degree: sim.degree, shortcutsNeeded: sim.shortcutCount };
  };

  const activeList = vertices.filter((v) => activeVertices[v.id]).map((v) => v.id);
  const version = new Array<number>(n).fill(0);
  const contracted = new Array<boolean>(n).fill(false);
  const heap = new MinHeap();
  const initialPriorities: CHStructure['initialPriorities'] = [];
  for (const v of activeList) {
    const p = computePriority(v);
    initialPriorities.push({ v, priority: p.priority, degree: p.degree, shortcutsNeeded: p.shortcutsNeeded });
    heap.push({ node: v, key: p.priority * 1000 + p.degree * 10 + v * 1e-3 });
  }

  let remaining = activeList.length;
  let guard = 0;
  while (remaining > 0 && guard < activeList.length * 20 + 100) {
    guard++;
    if (!heap.size) break;
    const it = heap.pop()!;
    const v = it.node;
    if (contracted[v] || !activeVertices[v]) continue;
    const cur = computePriority(v);
    // stale priority check (priority value, integer; degree tie-break)
    const expectedKey = cur.priority * 1000 + cur.degree * 10 + v * 1e-3;
    if (Math.abs(expectedKey - it.key) > 1e-6) {
      heap.push({ node: v, key: expectedKey });
      continue;
    }
    // Contract v for real
    const details = simulateContraction(v, true);
    const removedEdges = details.removedEdges;
    const addedIds: number[] = [];
    for (const sc of details.addedShortcuts) {
      // sc was already pushed to edges in simulateContraction(record=true)
      const id = sc.id;
      shortcuts.push(id);
      addedIds.push(id);
      // add to work adjacency of u and w
      // if an edge already exists in workAdj, keep the lighter one
      const existingU = workAdj[sc.u].get(sc.v);
      const existingW = workAdj[sc.v].get(sc.u);
      if (existingU !== undefined && edges[existingU].w <= sc.w + 1e-12) {
        // keep existing; sc still in final CH graph edges as a valid parallel edge
      } else {
        if (existingU !== undefined && existingW !== undefined) {
          // replace adjacency reference with the new lighter shortcut
        }
        workAdj[sc.u].set(sc.v, id);
        workAdj[sc.v].set(sc.u, id);
      }
    }
    // remove v from active adjacency
    for (const u of details.activeNeighbors) {
      workAdj[u].delete(v);
    }
    workAdj[v].clear();
    contracted[v] = true;
    rank[v] = order.length;
    order.push(v);
    events.push({
      v,
      rank: rank[v],
      priority: cur.priority,
      degree: details.degree,
      removedEdges,
      addedShortcuts: addedIds,
      witnessChecks: details.checks,
    });
    remaining--;
    // Recompute priorities for active neighbors; invalidate versions
    for (const u of details.activeNeighbors) {
      if (contracted[u]) continue;
      version[u]++;
      const p = computePriority(u);
      heap.push({ node: u, key: p.priority * 1000 + p.degree * 10 + u * 1e-3 });
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    base,
    vertices,
    edges,
    originalEdgeCount,
    rank,
    order,
    activeVertices,
    shortcuts,
    events,
    initialPriorities,
    prepTimeMs: t1 - t0,
    witnessSettledTotal,
    witnessCallsTotal,
  };
}

// ---------- CH query ----------

export interface CHQueryStepData {
  event: 'settle' | 'done';
  dir?: 'forward' | 'backward';
  vertex?: number;
  key?: number;
  forwardSettled: number[];
  backwardSettled: number[];
  forwardQueue: { v: number; d: number }[];
  backwardQueue: { v: number; d: number }[];
  checkedEdges: number[];
  distancesForward?: number[];
  distancesBackward?: number[];
  meeting: number | null;
  best: number;
  pathEdgeIds?: number[]; // CH path edges from s to t
  pathVertices?: number[]; // CH path vertices
  unpackedVertices?: number[];
  pathLength?: number;
}

export interface CHQueryResult {
  dist: number;
  steps: CHQueryStepData[];
  pathEdgeIds: number[];
  pathVerticesCH: number[];
  meeting: number | null;
  settledForward: number[];
  settledBackward: number[];
  operations: number;
  queryTimeMs: number;
  reached: boolean;
}

/**
 * Bidirectional CH query on the upward (forward) and downward (backward) search graphs.
 * For an undirected graph both searches move from a vertex to neighbours of higher rank.
 * `weights` overrides edge weights (used for SO-CH).
 */
export function chQuery(
  ch: CHStructure,
  source: number,
  target: number,
  options: { weights?: number[]; record?: boolean } = {},
): CHQueryResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = ch.vertices.length;
  const weights = options.weights ?? ch.edges.map((e) => e.w);
  const record = options.record !== false;
  const adj: WorkEntry[][] = ch.vertices.map(() => []);
  for (const e of ch.edges) {
    adj[e.u].push({ to: e.v, edge: e.id });
    adj[e.v].push({ to: e.u, edge: e.id });
  }
  const rank = ch.rank;
  const distF = new Array<number>(n).fill(Infinity);
  const distB = new Array<number>(n).fill(Infinity);
  const prevVF = new Array<number>(n).fill(-1);
  const prevEF = new Array<number>(n).fill(-1);
  const prevVB = new Array<number>(n).fill(-1);
  const prevEB = new Array<number>(n).fill(-1);
  const settledF = new Array<boolean>(n).fill(false);
  const settledB = new Array<boolean>(n).fill(false);
  const heapF = new MinHeap();
  const heapB = new MinHeap();
  distF[source] = 0;
  distB[target] = 0;
  heapF.push({ node: source, key: 0 });
  heapB.push({ node: target, key: 0 });
  let best = Infinity;
  let meeting: number | null = null;
  const steps: CHQueryStepData[] = [];
  let operations = 0;

  const queueArr = (heap: MinHeap, dist: number[]): { v: number; d: number }[] => {
    // collect best entries per node from heap array, sorted
    const items = heap.toArray();
    const seen = new Set<number>();
    const out: { v: number; d: number }[] = [];
    for (const it of items) {
      if (seen.has(it.node)) continue;
      seen.add(it.node);
      const d = dist[it.node];
      if (isFinite(d)) out.push({ v: it.node, d });
    }
    // also include discovered-not-settled entries popped? Not needed; queue display shows frontier stored in heap.
    return out;
  };

  if (source !== target) {
    while (heapF.size || heapB.size) {
      const topF = heapF.peek();
      const topB = heapB.peek();
      const minKey = Math.min(topF ? topF.key : Infinity, topB ? topB.key : Infinity);
      if (minKey > best + 1e-9) break;
      // Pick side with smaller key; tie -> forward
      let dir: 'forward' | 'backward';
      if (topF && (!topB || topF.key <= topB.key)) dir = 'forward';
      else dir = 'backward';
      const heap = dir === 'forward' ? heapF : heapB;
      const it = heap.pop()!;
      const u = it.node;
      const settled = dir === 'forward' ? settledF : settledB;
      const dist = dir === 'forward' ? distF : distB;
      if (settled[u]) continue;
      if (it.key > dist[u] + 1e-9) continue;
      if (it.key > best + 1e-9) break;
      settled[u] = true;
      operations++;
      const otherDist = dir === 'forward' ? distB : distF;
      if (isFinite(otherDist[u])) {
        const cand = dist[u] + otherDist[u];
        if (cand < best - 1e-9) {
          best = cand;
          meeting = u;
        }
      }
      const checkedEdges: number[] = [];
      const ru = rank[u];
      for (const { to, edge } of adj[u]) {
        if (ru < 0 || rank[to] < 0) continue;
        if (rank[to] <= ru) continue; // only upward edges
        const nd = dist[u] + weights[edge];
        operations++;
        checkedEdges.push(edge);
        const prevArr = dir === 'forward' ? prevVF : prevVB;
        const prevE = dir === 'forward' ? prevEF : prevEB;
        if (nd + 1e-12 < dist[to]) {
          dist[to] = nd;
          prevArr[to] = u;
          prevE[to] = edge;
          const other = dir === 'forward' ? distB : distF;
          if (isFinite(other[to])) {
            const cand = nd + other[to];
            if (cand < best - 1e-9) {
              best = cand;
              meeting = to;
            }
          }
          (dir === 'forward' ? heapF : heapB).push({ node: to, key: nd });
        }
      }
      if (record) {
        steps.push({
          event: 'settle',
          dir,
          vertex: u,
          key: dist[u],
          forwardSettled: settledF.map((b, i) => (b ? i : -1)).filter((i) => i >= 0),
          backwardSettled: settledB.map((b, i) => (b ? i : -1)).filter((i) => i >= 0),
          forwardQueue: queueArr(heapF, distF),
          backwardQueue: queueArr(heapB, distB),
          checkedEdges,
          distancesForward: distF.slice(),
          distancesBackward: distB.slice(),
          meeting,
          best,
        });
      }
    }
  }

  // Reconstruct CH path
  let pathEdgeIds: number[] = [];
  let pathVerticesCH: number[] = [];
  if (source === target) {
    pathVerticesCH = [source];
    best = 0;
    meeting = source;
  } else if (meeting !== null && isFinite(best)) {
    // forward part s -> meeting
    const fPart: number[] = [];
    const fEdges: number[] = [];
    let cur = meeting;
    let guard = 0;
    while (cur !== source && cur !== -1 && guard < n + 5) {
      fPart.push(cur);
      fEdges.push(prevEF[cur]);
      cur = prevVF[cur];
      guard++;
    }
    fPart.push(source);
    fPart.reverse();
    fEdges.reverse();
    // backward part meeting -> t (backward prev points from t towards meeting)
    const bPart: number[] = [];
    const bEdges: number[] = [];
    cur = meeting;
    guard = 0;
    while (cur !== target && cur !== -1 && guard < n + 5) {
      const pv = prevVB[cur];
      const pe = prevEB[cur];
      bPart.push(pv);
      bEdges.push(pe);
      cur = pv;
      guard++;
    }
    pathVerticesCH = [...fPart, ...bPart];
    pathEdgeIds = [...fEdges, ...bEdges];
  }
  const unpacked = pathEdgeIds.length ? unpackCHEdges(ch, source, target, pathEdgeIds, options.weights) : { vertices: [source], length: 0 };
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const result: CHQueryResult = {
    dist: best,
    steps,
    pathEdgeIds,
    pathVerticesCH,
    meeting,
    settledForward: settledF.map((b, i) => (b ? i : -1)).filter((i) => i >= 0),
    settledBackward: settledB.map((b, i) => (b ? i : -1)).filter((i) => i >= 0),
    operations,
    queryTimeMs: t1 - t0,
    reached: isFinite(best) && meeting !== null,
  };
  if (record) {
    steps.push({
      event: 'done',
      forwardSettled: result.settledForward,
      backwardSettled: result.settledBackward,
      forwardQueue: [],
      backwardQueue: [],
      checkedEdges: [],
      meeting,
      best,
      pathEdgeIds,
      pathVertices: pathVerticesCH,
      unpackedVertices: unpacked.vertices,
      pathLength: unpacked.length,
    });
  }
  return result;
}

/** Unpack CH edges recursively into the sequence of original graph edges/vertices. */
export function unpackCHEdges(
  ch: CHStructure,
  source: number,
  target: number,
  pathEdgeIds: number[],
  weights?: number[],
): { vertices: number[]; edgeIds: number[]; length: number } {
  const vertices: number[] = [source];
  const edgeIds: number[] = [];
  let cur = source;
  const expandEdge = (edgeId: number, from: number): { to: number; length: number } => {
    const e = ch.edges[edgeId];
    if (!e.shortcut || e.skip === undefined || e.childA === undefined || e.childB === undefined) {
      const to = e.u === from ? e.v : e.u;
      edgeIds.push(edgeId);
      vertices.push(to);
      return { to, length: weights ? weights[edgeId] : e.w };
    }
    const skip = e.skip;
    // childA connects e.u to skip; childB connects skip to e.v
    // Determine which child starts at `from`
    const childA = ch.edges[e.childA];
    const fromAtA = childA.u === from || childA.v === from;
    let len = 0;
    if (fromAtA) {
      const r1 = expandEdge(e.childA, from);
      len += r1.length;
      if (r1.to !== skip) {
        // orientation fallback: if childA doesn't lead to skip, expand childB from r1.to
      }
      const r2 = expandEdge(e.childB, r1.to);
      len += r2.length;
      return { to: r2.to, length: len };
    } else {
      const r1 = expandEdge(e.childB, from);
      len += r1.length;
      const r2 = expandEdge(e.childA, r1.to);
      len += r2.length;
      return { to: r2.to, length: len };
    }
  };
  let length = 0;
  for (const eid of pathEdgeIds) {
    const r = expandEdge(eid, cur);
    length += weights ? weights[eid] : ch.edges[eid].w;
    cur = r.to;
  }
  // Ensure target reached
  if (cur !== target) {
    // In case of parallel edges/orientation issues, still return what we have.
  }
  return { vertices, edgeIds, length };
}

/**
 * Recursive unpacking of one CH edge into elementary geometry segments.
 * A shortcut marked visible (SO-CH) is emitted as one direct Euclidean segment;
 * otherwise its children are expanded recursively.
 */
export interface ElementarySegment {
  from: number;
  to: number;
  length: number;
  edgeId: number;
  directShortcut: boolean;
}

export function expandEdgeGeometry(
  ch: CHStructure,
  edgeId: number,
  from: number,
  weights?: number[],
  isVisibleShortcut?: (edgeId: number) => boolean,
): ElementarySegment[] {
  const e = ch.edges[edgeId];
  const weight = weights ? weights[edgeId] : e.w;
  const visible = isVisibleShortcut ? isVisibleShortcut(edgeId) : false;
  if (!e.shortcut || e.skip === undefined || e.childA === undefined || e.childB === undefined || visible) {
    const to = e.u === from ? e.v : e.u;
    return [{ from, to, length: weight, edgeId, directShortcut: !!e.shortcut && visible }];
  }
  const skip = e.skip;
  const childA = ch.edges[e.childA];
  const fromAtA = childA.u === from || childA.v === from;
  const segs: ElementarySegment[] = [];
  if (fromAtA) {
    const s1 = expandEdgeGeometry(ch, e.childA, from, weights, isVisibleShortcut);
    segs.push(...s1);
    const mid = s1[s1.length - 1].to;
    segs.push(...expandEdgeGeometry(ch, e.childB, mid, weights, isVisibleShortcut));
  } else {
    const s1 = expandEdgeGeometry(ch, e.childB, from, weights, isVisibleShortcut);
    segs.push(...s1);
    const mid = s1[s1.length - 1].to;
    segs.push(...expandEdgeGeometry(ch, e.childA, mid, weights, isVisibleShortcut));
  }
  return segs;
}

export function geometryPathLength(points: Point[]): number {
  let s = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    s += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }
  return s;
}
