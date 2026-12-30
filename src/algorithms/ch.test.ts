import { describe, expect, it } from 'vitest';
import { defaultEnvironment } from '../data/environment';
import { buildTriangulation } from '../geometry/cdt';
import { buildTriangulationGraph } from '../geometry/graph';
import { dijkstra } from './dijkstra';
import { buildCH, chQuery, expandEdgeGeometry } from './ch';
import { optimizeShortcutsSOCH } from './soch';
import { pathCollidesWithObstacles } from '../geometry/polygon';

function setup() {
  const env = defaultEnvironment();
  const tri = buildTriangulation(env, { refine: true, maxSteiner: 80, minAngleThreshold: 20 });
  const graph = buildTriangulationGraph(tri, env.start, env.target);
  const ch = buildCH(graph);
  return { env, tri, graph, ch };
}

describe('CH and SO-CH', () => {
  it('CH queries match Dijkstra on the mesh graph', () => {
    const { env, graph, ch } = setup();
    const adj = graph.adj.map((list) => list.map((e) => ({ to: e.to, w: graph.edges[e.edge].w, edgeId: e.edge })));
    const activeVs = graph.vertices.filter((v) => v.active).map((v) => v.id);
    let queryCount = 0;
    for (let i = 0; i < activeVs.length; i += 2) {
      for (let j = i + 1; j < activeVs.length; j += 5) {
        const s = activeVs[i];
        const t = activeVs[j];
        const d = dijkstra(adj, s, t);
        const q = chQuery(ch, s, t, { record: false });
        queryCount++;
        expect(q.dist).toBeCloseTo(d.dist[t], 6);
        // unpacked geometry length matches
        const segs: ReturnType<typeof expandEdgeGeometry> = [];
        let cur = s;
        for (const eid of q.pathEdgeIds) {
          const part = expandEdgeGeometry(ch, eid, cur);
          segs.push(...part);
          cur = part[part.length - 1].to;
        }
        expect(cur).toBe(t);
        const len = segs.reduce((acc, x) => acc + x.length, 0);
        expect(len).toBeCloseTo(d.dist[t], 5);
      }
    }
    console.log('CH verified on queries:', queryCount, 'shortcuts:', ch.shortcuts.length, 'prep ms:', ch.prepTimeMs.toFixed(2));
    expect(queryCount).toBeGreaterThan(20);
  });

  it('SO-CH weights are valid geometric path lengths and queries stay correct and collision-free', () => {
    const { env, tri, graph, ch } = setup();
    const soch = optimizeShortcutsSOCH(ch, tri, env.obstacles);
    console.log('SO-CH events', soch.events.length, 'updated', soch.updatedCount, 'visible', soch.visibleCount, 'ms', soch.optimizationTimeMs.toFixed(2));
    // Every shortcut weight equals the geometry length of its expanded elementary segments
    const chDist = chQuery(ch, graph.source, graph.target, { record: false });
    const sochQ = chQuery(ch, graph.source, graph.target, { weights: soch.weights, record: true });
    expect(sochQ.dist).toBeLessThanOrEqual(chDist.dist + 1e-6);
    // geometry segments from SO-CH path
    const segments: { from: number; to: number; length: number }[] = [];
    let cur = graph.source;
    for (const eid of sochQ.pathEdgeIds) {
      const part = expandEdgeGeometry(ch, eid, cur, soch.weights, (id) => soch.visibleShortcuts.has(id));
      segments.push(...part.map((s) => ({ from: s.from, to: s.to, length: s.length })));
      cur = part[part.length - 1].to;
    }
    expect(cur).toBe(graph.target);
    const geomLen = segments.reduce((acc, s) => acc + Math.hypot(ch.vertices[s.to].x - ch.vertices[s.from].x, ch.vertices[s.to].y - ch.vertices[s.from].y), 0);
    expect(geomLen).toBeCloseTo(sochQ.dist, 5);
    const points = segments.map((s, i) => (i === 0 ? ch.vertices[s.from] : ch.vertices[s.to]));
    // Build full polyline points
    const poly = [ch.vertices[graph.source], ...segments.map((s) => ch.vertices[s.to])];
    expect(pathCollidesWithObstacles(poly, env.obstacles)).toBe(false);
    console.log('CH dist', chDist.dist.toFixed(3), 'SO-CH dist', sochQ.dist.toFixed(3), 'queries:', sochQ.steps.length, 'T', graph.target);
    // SO-CH dist must be <= CH dist
    expect(sochQ.dist).toBeLessThanOrEqual(chDist.dist + 1e-6);
    // Verify all shortcut weights are consistent with geometry recursively
    for (const ev of soch.events) {
      const segs = expandEdgeGeometry(ch, ev.edgeId, ev.u, soch.weights, (id) => soch.visibleShortcuts.has(id));
      const len = segs.reduce((acc, s) => acc + Math.hypot(ch.vertices[s.to].x - ch.vertices[s.from].x, ch.vertices[s.to].y - ch.vertices[s.from].y), 0);
      const w = soch.weights[ev.edgeId];
      // For non-visible shortcuts, weight = child weights sum; geometry via children visible shortcuts
      expect(len).toBeCloseTo(w, 5);
    }
  });
});
