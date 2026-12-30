import { describe, expect, it } from 'vitest';
import { defaultEnvironment } from '../data/environment';
import { validateEnvironment } from './polygon';
import { buildTriangulation } from './cdt';
import { buildTriangulationGraph } from './graph';
import { checkVisibilityTriangulation } from './visibility';
import { pointsVisible } from './polygon';
import { dijkstra } from '../algorithms/dijkstra';

describe('default environment + triangulation graph + visibility', () => {
  it('validates default environment', () => {
    const v = validateEnvironment(defaultEnvironment());
    expect(v.ok).toBe(true);
  });

  it('builds refined mesh, graph, and finds a path', () => {
    const env = defaultEnvironment();
    const tri = buildTriangulation(env, { refine: true, maxSteiner: 80, minAngleThreshold: 20, record: true });
    console.log('mesh stats', {
      alive: tri.aliveTriangles.length,
      free: tri.freeTriangles.length,
      verts: tri.mesh.vertices.length,
      steiner: tri.steinerVertices.length,
      minAngle: tri.minAngle,
      events: tri.events.length,
    });
    const g = buildTriangulationGraph(tri, env.start, env.target);
    const activeV = g.vertices.filter((v) => v.active).length;
    console.log('graph stats', { activeV, edges: g.edges.length, s: g.source, t: g.target });
    expect(g.source).toBeGreaterThanOrEqual(0);
    expect(g.target).toBeGreaterThanOrEqual(0);
    const adj = g.adj.map((list) => list.map((e) => ({ to: e.to, w: g.edges[e.edge].w, edgeId: e.edge })));
    const res = dijkstra(adj, g.source, g.target);
    console.log('mesh dijkstra dist', res.dist[g.target], 'settled', res.settledCount, 'pathLen', res.path.length);
    expect(res.reached).toBe(true);
    expect(res.dist[g.target]).toBeGreaterThan(60);

    // visibility checks vs brute force for sample pairs
    const obstacleVerts = tri.mesh.vertices.filter((v) => v.kind === 'obstacle');
    let mismatch = 0;
    for (let i = 0; i < obstacleVerts.length; i += 3) {
      for (let j = i + 1; j < obstacleVerts.length; j += 5) {
        const a = obstacleVerts[i];
        const b = obstacleVerts[j];
        const r = checkVisibilityTriangulation(tri, a, b, env.obstacles);
        const brute = pointsVisible(a, b, env.obstacles);
        if (r.visible !== brute) {
          mismatch++;
          console.log('mismatch', i, j, r.visible, brute, r.traversedCount);
        }
      }
    }
    console.log('visibility mismatches', mismatch);
    expect(mismatch).toBe(0);
  });
});
