import { describe, expect, it } from 'vitest';
import { defaultEnvironment } from '../data/environment';
import { METHODS, computeOptimal, runMethod, runComparison, type MethodId } from './registry';
import { DEFAULT_SETTINGS } from './prereq';
import { pathCollidesWithObstacles } from '../geometry/polygon';
import type { Point } from '../geometry/types';

const PATH_METHODS: MethodId[] = ['visibility', 'continuous', 'fptas', 'meshastar', 'cpd', 'online', 'ch', 'soch', 'full', 'greedy', 'funnel'];

describe('registry: every method executes for real on the same environment', () => {
  it('runs all methods, records phases, checks and metrics', () => {
    const env = defaultEnvironment();
    const opt = computeOptimal(env);
    console.log('optimal', opt);
    for (const m of METHODS) {
      const t0 = performance.now();
      const trace = runMethod(m.id, env, DEFAULT_SETTINGS, opt);
      const ms = performance.now() - t0;
      const phases = Array.from(new Set(trace.steps.map((s) => s.phase)));
      console.log(
        `[${m.id}] steps=${trace.steps.length} ms=${ms.toFixed(1)} phases=${phases.join(',')} checks=${Object.keys(trace.checks ?? {}).join('|')} metrics=${JSON.stringify({
          len: trace.metrics.pathLength,
          q: trace.metrics.qualityPct,
          v: trace.metrics.vertices,
          e: trace.metrics.edges,
          sc: trace.metrics.shortcuts,
        })}`,
      );
      expect(trace.steps.length).toBeGreaterThan(0);
      expect(trace.steps[trace.steps.length - 1].phase).toBe('limits');
      expect(trace.limitations.length).toBeGreaterThan(0);
      for (const phase of ['data', 'process', 'search', 'check', 'result', 'limits'] as const) {
        expect(phases, `${m.id} missing phase ${phase}`).toContain(phase);
      }
      if (PATH_METHODS.includes(m.id)) {
        expect(trace.metrics.pathLength).toBeDefined();
        expect(trace.metrics.pathLength!).toBeGreaterThanOrEqual(opt.length - 0.02);
        if (trace.metrics.qualityPct !== undefined) expect(trace.metrics.qualityPct).toBeGreaterThanOrEqual(99.5);
        // final scene must contain a shortest-path polyline that is collision free
        const last = trace.steps[trace.steps.length - 1];
        const paths = last.scene.paths ?? [];
        const best = paths
          .filter((p) => ['final', 'optimal', 'network', 'funnel', 'lower', 'full', 'greedy'].includes(p.style))
          .sort((a, b) => b.points.length - a.points.length)[0];
        expect(best, `${m.id} final path missing`).toBeDefined();
        expect(pathCollidesWithObstacles(best.points as Point[], env.obstacles), `${m.id} final path collides`).toBe(false);
      }
    }
  }, 180000);

  it('reacts to changes in environment (obstacles and endpoints)', () => {
    const base = defaultEnvironment();
    const baseOpt = computeOptimal(base);
    const moved = defaultEnvironment();
    moved.obstacles = moved.obstacles.map((o, i) =>
      i === 1 ? { ...o, vertices: o.vertices.map((v) => ({ x: v.x, y: v.y + 10 })) } : o,
    );
    const movedOpt = computeOptimal(moved);
    expect(movedOpt.length).not.toBeCloseTo(baseOpt.length, 3);
    const t1 = runMethod('visibility', base, DEFAULT_SETTINGS, baseOpt);
    const t2 = runMethod('visibility', moved, DEFAULT_SETTINGS, movedOpt);
    expect(t2.metrics.pathLength).not.toBeCloseTo(t1.metrics.pathLength!, 3);
    expect(t2.steps.length).not.toBe(0);
    const changedEnds = defaultEnvironment();
    changedEnds.start = { x: 54, y: 50 };
    changedEnds.target = { x: 84, y: 20 };
    const changedOpt = computeOptimal(changedEnds);
    expect(changedOpt.length).not.toBeCloseTo(baseOpt.length, 3);
    const t3 = runMethod('ch', changedEnds, DEFAULT_SETTINGS, changedOpt);
    expect(t3.metrics.pathLength).not.toBeCloseTo(baseOpt.length, 2);
  }, 120000);

  it('compares all methods on identical input', () => {
    const env = defaultEnvironment();
    const comp = runComparison(env, DEFAULT_SETTINGS);
    console.log('comparison total ms', comp.totalRunMs.toFixed(1), 'rows', comp.rows.length);
    for (const r of comp.rows) {
      console.log(`cmp ${r.methodId} len=${r.pathLength?.toFixed(3)} q=${r.qualityPct?.toFixed(2)} build=${r.buildTimeMs} prep=${r.prepTimeMs} query=${r.queryTimeMs}`);
      expect(r.pathLength).toBeDefined();
      expect(r.steps).toBeGreaterThan(0);
    }
    expect(comp.rows.length).toBe(11);
    const vis = comp.rows.find((r) => r.methodId === 'visibility')!;
    expect(vis.pathLength).toBeCloseTo(comp.optimal.length, 3);
  }, 180000);
});
