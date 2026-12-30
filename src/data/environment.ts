import type { Environment, Point } from '../geometry/types';
import { dist } from '../geometry/predicates';
import { validateEnvironment } from '../geometry/polygon';

export const DEFAULT_WIDTH = 100;
export const DEFAULT_HEIGHT = 64;

export function defaultEnvironment(): Environment {
  return {
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    obstacles: [
      {
        id: 'A',
        vertices: [
          { x: 16, y: 18 },
          { x: 28, y: 18 },
          { x: 28, y: 26 },
          { x: 22, y: 26 },
          { x: 22, y: 40 },
          { x: 16, y: 40 },
        ],
      },
      {
        id: 'B',
        vertices: [
          { x: 38, y: 14 },
          { x: 48, y: 14 },
          { x: 48, y: 30 },
          { x: 38, y: 30 },
        ],
      },
      {
        id: 'C',
        vertices: [
          { x: 58, y: 36 },
          { x: 76, y: 36 },
          { x: 76, y: 52 },
          { x: 70, y: 52 },
          { x: 70, y: 42 },
          { x: 64, y: 44 },
          { x: 64, y: 52 },
          { x: 58, y: 52 },
        ],
      },
      {
        id: 'D',
        vertices: [
          { x: 58, y: 10 },
          { x: 70, y: 10 },
          { x: 64, y: 22 },
        ],
      },
      {
        id: 'E',
        vertices: [
          { x: 6, y: 44 },
          { x: 14, y: 44 },
          { x: 14, y: 52 },
          { x: 6, y: 52 },
        ],
      },
      {
        id: 'F',
        vertices: [
          { x: 80, y: 14 },
          { x: 91, y: 12 },
          { x: 94, y: 22 },
          { x: 86, y: 28 },
          { x: 78, y: 22 },
        ],
      },
      {
        id: 'G',
        vertices: [
          { x: 30, y: 44 },
          { x: 38, y: 42 },
          { x: 40, y: 50 },
          { x: 32, y: 52 },
        ],
      },
      {
        id: 'H',
        vertices: [
          { x: 48, y: 44 },
          { x: 54, y: 44 },
          { x: 54, y: 50 },
          { x: 48, y: 50 },
        ],
      },
    ],
    start: { x: 16, y: 40 },
    target: { x: 91, y: 12 },
  };
}

export function freeSpacePreset(): Environment {
  const env = defaultEnvironment();
  env.obstacles = env.obstacles.slice(0, 4).map((o, i) => ({
    id: o.id,
    vertices: o.vertices.map((p) => ({ ...p, x: p.x - 6, y: p.y })),
  }));
  env.start = { x: 10, y: 40 };
  env.target = { x: 85, y: 12 };
  return env;
}

export function densePreset(): Environment {
  const env = defaultEnvironment();
  env.obstacles.push(
    {
      id: 'I',
      vertices: [
        { x: 36, y: 34 },
        { x: 44, y: 34 },
        { x: 44, y: 38 },
        { x: 36, y: 38 },
      ],
    },
    {
      id: 'J',
      vertices: [
        { x: 30, y: 6 },
        { x: 38, y: 4 },
        { x: 42, y: 10 },
        { x: 34, y: 12 },
      ],
    },
  );
  return env;
}

export function snapToObstacleVertex(env: Environment, p: Point, maxDist = 2.5): Point {
  let best: Point = p;
  let bestD = maxDist;
  for (const o of env.obstacles) {
    for (const v of o.vertices) {
      const d = dist(v, p);
      if (d <= bestD) {
        bestD = d;
        best = { x: v.x, y: v.y };
      }
    }
  }
  return best;
}

export function environmentSummary(env: Environment): string {
  const v = env.obstacles.reduce((s, o) => s + o.vertices.length, 0);
  return `${env.obstacles.length} مانع • ${v} رأس`;
}

export function loadPreset(name: 'default' | 'few' | 'dense'): Environment {
  if (name === 'few') return freeSpacePreset();
  if (name === 'dense') return densePreset();
  return defaultEnvironment();
}

export function canUseEnvironment(env: Environment): boolean {
  return validateEnvironment(env).ok;
}
