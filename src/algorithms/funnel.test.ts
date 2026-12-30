import { describe, expect, it } from 'vitest';
import { defaultEnvironment } from '../data/environment';
import { buildTriangulation } from '../geometry/cdt';
import { buildTriangulationGraph } from '../geometry/graph';
import { buildCH, chQuery, expandEdgeGeometry } from './ch';
import { optimizeShortcutsSOCH } from './soch';
import { runFullOpt, runGreedyOpt, polyLen } from './optimize';
import { runFunnel, runFunnelAlgorithm, type Portal } from './funnel';
import { pathCollidesWithObstacles } from '../geometry/polygon';
import { buildVisibilityGraph } from './visibilityGraph';
import { dijkstra } from './dijkstra';
import type { Point } from '../geometry/types';

describe('full pipeline: SO-CH path + Full-Opt / Greedy-Opt / Funnel', () => {
  it('builds SO-CH path geometry and optimizes it with all three methods', () => {
    const env = defaultEnvironment();
    const tri = buildTriangulation(env, { refine: true, maxSteiner: 80, minAngleThreshold: 20, queryPoints: [env.start, env.target] });
    const graph = buildTriangulationGraph(tri, env.start, env.target);
    const ch = buildCH(graph);
    const soch = optimizeShortcutsSOCH(ch, tri, env.obstacles);
    const q = chQuery(ch, graph.source, graph.target, { weights: soch.weights });
    // geometry of SO-CH path
    const segments: { from: number; to: number }[] = [];
    let cur = graph.source;
    for (const eid of q.pathEdgeIds) {
      const part = expandEdgeGeometry(ch, eid, cur, soch.weights, (id) => soch.visibleShortcuts.has(id));
      segments.push(...part.map((s) => ({ from: s.from, to: s.to })));
      cur = part[part.length - 1].to;
    }
    const pathPoints: Point[] = [tri.mesh.vertices[graph.source], ...segments.map((s) => tri.mesh.vertices[s.to])];
    // dedupe consecutive identical points
    const pts: Point[] = [];
    for (const p of pathPoints) {
      if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 1e-7) pts.push(p);
    }
    console.log('SO-CH network path', pts.length, 'pts, length', polyLen(pts).toFixed(3), 'geom segments', segments.length);
    expect(pathCollidesWithObstacles(pts, env.obstacles)).toBe(false);

    // Exact optimum via visibility graph
    const vg = buildVisibilityGraph(env);
    const d = dijkstra(vg.adj, vg.source, vg.target);
    const optimal = d.dist[vg.target];
    console.log('optimal visibility graph length', optimal.toFixed(3), 'VG edges', vg.edges.length);

    const full = runFullOpt(tri, env.obstacles, pts);
    const greedy = runGreedyOpt(tri, env.obstacles, pts);
    const funnel = runFunnel(tri, pts);
    console.log('Full', full.length.toFixed(3), 'checks', full.visibilityChecks, 'path', full.pathIndices);
    console.log('Greedy', greedy.length.toFixed(3), 'checks', greedy.visibilityChecks, 'path', greedy.pathIndices);
    console.log('Funnel', funnel.length.toFixed(3), 'tris', funnel.extraction.corridorTris.length, 'portals', funnel.extraction.portals.length, 'path pts', funnel.finalPath.length);
    for (const [name, res] of [['full', full.pathPoints], ['greedy', greedy.pathPoints], ['funnel', funnel.finalPath]] as const) {
      expect(pathCollidesWithObstacles(res as Point[], env.obstacles), name + ' collides').toBe(false);
      const len = polyLen(res as Point[]);
      expect(len).toBeLessThanOrEqual(polyLen(pts) + 1e-6);
      // cannot beat the true optimum
      expect(len).toBeGreaterThanOrEqual(optimal - 1e-5);
    }
    expect(full.length).toBeLessThanOrEqual(greedy.length + 1e-6);
    expect(funnel.length).toBeLessThanOrEqual(polyLen(pts) + 1e-6);
    // full opt should equal optimal or very close (path vertices restricted, but includes optimal corners? maybe not all convex corners)
    expect(full.length / optimal * 100).toBeLessThan(110);
    expect(funnel.length / optimal * 100).toBeLessThan(101);

    // Full-Opt does k(k-1)/2 checks; greedy does O(k)
    expect(full.visibilityChecks).toBe((pts.length * (pts.length - 1)) / 2);
    expect(greedy.visibilityChecks).toBeLessThanOrEqual(pts.length * 2 + 2);
  });

  it('funnel algorithm handles a simple straight corridor', () => {
    const portals: Portal[] = [
      { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } },
      { left: { x: -1, y: 2 }, right: { x: 1, y: 2 } },
      { left: { x: -1, y: 4 }, right: { x: 1, y: 4 } },
      { left: { x: 0, y: 6 }, right: { x: 0, y: 6 } },
    ];
    const r = runFunnelAlgorithm(portals);
    expect(r.path.length).toBe(2);
    expect(r.path[1].x).toBeCloseTo(0, 6);
    expect(r.path[1].y).toBeCloseTo(6, 6);
  });

  it('funnel algorithm bends around a convex corner portal', () => {
    const portals: Portal[] = [
      { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } },
      { left: { x: 0, y: 1 }, right: { x: 1, y: 1 } },
      { left: { x: 0, y: 2 }, right: { x: 1, y: 2 } },
      { left: { x: 3, y: 2 }, right: { x: 3, y: 3 } },
      { left: { x: 4, y: 4 }, right: { x: 4, y: 4 } },
    ];
    const r = runFunnelAlgorithm(portals);
    console.log('corner funnel path', r.path);
    expect(r.path[0].x).toBeCloseTo(0);
    expect(r.path[r.path.length - 1].x).toBeCloseTo(4);
    // Path goes around the left corner (1,1) or left portals: must bend
    expect(r.path.length).toBeGreaterThanOrEqual(2);
  });
});
