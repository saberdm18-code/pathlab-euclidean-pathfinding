import { describe, expect, it } from 'vitest';
import { buildTriangulation } from './cdt';
import type { Environment } from './types';
import {
  pointInPolygonStrict,
  pointInTriangleStrict,
  polygonSignedArea,
  segmentEntersPolygonInterior,
} from './predicates';

const env: Environment = {
  width: 100,
  height: 64,
  obstacles: [
    {
      id: 'A',
      vertices: [
        { x: 18, y: 20 },
        { x: 30, y: 20 },
        { x: 30, y: 28 },
        { x: 24, y: 28 },
        { x: 24, y: 42 },
        { x: 18, y: 42 },
      ],
    },
    {
      id: 'B',
      vertices: [
        { x: 42, y: 16 },
        { x: 52, y: 16 },
        { x: 52, y: 34 },
        { x: 42, y: 34 },
      ],
    },
    {
      id: 'D',
      vertices: [
        { x: 60, y: 12 },
        { x: 72, y: 12 },
        { x: 66, y: 24 },
      ],
    },
  ],
  start: { x: 18, y: 42 },
  target: { x: 72, y: 12 },
};

function triArea(pts: { x: number; y: number }[]): number {
  return Math.abs(polygonSignedArea(pts));
}

describe('CDT', () => {
  it('builds a valid constrained triangulation covering the free space', () => {
    const tri = buildTriangulation(env, { refine: true, maxSteiner: 80, record: true });
    const alive = tri.aliveTriangles;
    expect(alive.length).toBeGreaterThan(10);
    // All triangles CCW and non-degenerate
    let freeArea = 0;
    for (const tid of alive) {
      const t = tri.mesh.triangles[tid];
      const a = tri.mesh.vertices[t.v[0]];
      const b = tri.mesh.vertices[t.v[1]];
      const c = tri.mesh.vertices[t.v[2]];
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      expect(area).toBeGreaterThan(1e-6);
      if (!t.blocked) freeArea += area / 2;
      // adjacency symmetry
      for (let i = 0; i < 3; i++) {
        const nb = t.adj[i];
        if (nb >= 0) {
          expect(tri.mesh.triangles[nb].alive).toBe(true);
          const nt = tri.mesh.triangles[nb];
          const u = t.v[i];
          const v = t.v[(i + 1) % 3];
          const hasEdge = [0, 1, 2].some((k) => {
            const x = nt.v[k];
            const y = nt.v[(k + 1) % 3];
            return (x === u && y === v) || (x === v && y === u);
          });
          expect(hasEdge).toBe(true);
        }
      }
    }
    const obstacleArea = env.obstacles.reduce(
      (s, o) => s + Math.abs(polygonSignedArea(o.vertices)),
      0,
    );
    const expectedFree = env.width * env.height - obstacleArea;
    expect(freeArea).toBeCloseTo(expectedFree, 1);

    // All obstacle edges are present as triangulation edges
    for (const o of env.obstacles) {
      for (let i = 0; i < o.vertices.length; i++) {
        const a = o.vertices[i];
        const b = o.vertices[(i + 1) % o.vertices.length];
        const ai = tri.mesh.vertices.findIndex((v) => Math.abs(v.x - a.x) < 1e-6 && Math.abs(v.y - a.y) < 1e-6);
        const bi = tri.mesh.vertices.findIndex((v) => Math.abs(v.x - b.x) < 1e-6 && Math.abs(v.y - b.y) < 1e-6);
        expect(ai).toBeGreaterThanOrEqual(0);
        expect(bi).toBeGreaterThanOrEqual(0);
        const found = alive.some((tid) => {
          const t = tri.mesh.triangles[tid];
          for (let k = 0; k < 3; k++) {
            const x = t.v[k];
            const y = t.v[(k + 1) % 3];
            if ((x === ai && y === bi) || (x === bi && y === ai)) return true;
          }
          return false;
        });
        expect(found).toBe(true);
      }
    }

    // No triangle centroid crosses obstacle boundary & blocked triangles are inside obstacles
    for (const tid of alive) {
      const t = tri.mesh.triangles[tid];
      const a = tri.mesh.vertices[t.v[0]];
      const b = tri.mesh.vertices[t.v[1]];
      const c = tri.mesh.vertices[t.v[2]];
      const inside = env.obstacles.some((o) =>
        pointInPolygonStrict({ x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 }, o.vertices),
      );
      expect(t.blocked).toBe(inside);
    }
    // Events recorded
    expect(tri.events.length).toBeGreaterThan(5);
    expect(tri.events[tri.events.length - 1].type).toBe('finalize');
  });

  it('refinement inserts Steiner points and keeps constraints', () => {
    const base = buildTriangulation(env, { refine: false });
    const refined = buildTriangulation(env, { refine: true, maxSteiner: 60 });
    expect(refined.steinerVertices.length).toBeGreaterThan(0);
    expect(refined.aliveTriangles.length).toBeGreaterThan(base.aliveTriangles.length);
    // Steiner points must not be inside obstacles
    for (const vid of refined.steinerVertices) {
      const v = refined.mesh.vertices[vid];
      for (const o of env.obstacles) {
        expect(pointInPolygonStrict(v, o.vertices)).toBe(false);
      }
    }
  });

  it('handles free query points', () => {
    const tri = buildTriangulation(env, {
      refine: true,
      maxSteiner: 40,
      queryPoints: [{ x: 5, y: 60 }, { x: 95, y: 5 }],
    });
    const qs = tri.mesh.vertices.filter((v) => v.kind === 'query');
    expect(qs.length).toBe(2);
    expect(tri.freeTriangles.length).toBeGreaterThan(0);
  });
});
