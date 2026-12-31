import type { Point } from '../geometry/types';

/** Small example graph used by the CH and SO-CH lessons (same graph in both). */

export interface ChVertex extends Point {
  id: string;
}

export const CH_VERTS: ChVertex[] = [
  { id: 'A', x: 12, y: 52 },
  { id: 'B', x: 38, y: 58 },
  { id: 'C', x: 62, y: 48 },
  { id: 'D', x: 88, y: 52 },
  { id: 'G', x: 12, y: 16 },
  { id: 'E', x: 38, y: 9 },
  { id: 'F', x: 62, y: 19 },
  { id: 'H', x: 88, y: 16 },
];

export const CH_V = { A: 0, B: 1, C: 2, D: 3, G: 4, E: 5, F: 6, H: 7 } as const;

/** Contraction rank: E=1, F=2, G=3, H=4, B=5, C=6, A=7, D=8. */
export const CH_RANK = [7, 5, 6, 8, 3, 1, 2, 4];

export function chDist(a: number, b: number): number {
  return Math.hypot(CH_VERTS[a].x - CH_VERTS[b].x, CH_VERTS[a].y - CH_VERTS[b].y);
}

export interface ChOrigEdge {
  a: number;
  b: number;
  w: number;
}

export interface ChShortcut {
  a: number;
  b: number;
  w: number;
  via: string;
  level: number;
  labelAt: Point;
}

function e(a: number, b: number): ChOrigEdge {
  return { a, b, w: chDist(a, b) };
}

export const CH_EDGES: ChOrigEdge[] = [
  e(CH_V.A, CH_V.B),
  e(CH_V.B, CH_V.C),
  e(CH_V.C, CH_V.D),
  e(CH_V.G, CH_V.E),
  e(CH_V.E, CH_V.F),
  e(CH_V.F, CH_V.H),
  e(CH_V.A, CH_V.G),
  e(CH_V.D, CH_V.H),
];

const wGE = chDist(CH_V.G, CH_V.E);
const wEF = chDist(CH_V.E, CH_V.F);
const wFH = chDist(CH_V.F, CH_V.H);
const wAB = chDist(CH_V.A, CH_V.B);
const wBC = chDist(CH_V.B, CH_V.C);
const wCD = chDist(CH_V.C, CH_V.D);

const wGF = wGE + wEF;
const wGH = wGF + wFH;
const wAC = wAB + wBC;
const wAD = wAC + wCD;

export const CH_SHORTCUTS: ChShortcut[] = [
  { a: CH_V.G, b: CH_V.F, w: wGF, via: 'E', level: 1, labelAt: { x: 46, y: 21.5 } },
  { a: CH_V.G, b: CH_V.H, w: wGH, via: 'F', level: 2, labelAt: { x: 48, y: 25 } },
  { a: CH_V.A, b: CH_V.C, w: wAC, via: 'B', level: 5, labelAt: { x: 48, y: 44.4 } },
  { a: CH_V.A, b: CH_V.D, w: wAD, via: 'C', level: 6, labelAt: { x: 70, y: 46.6 } },
];

/** Query used in the CH lesson: S = G, T = C. */
export const CH_QUERY = {
  start: CH_V.G,
  target: CH_V.C,
  forward: [
    { from: CH_V.G, to: CH_V.A, dist: { G: 0, A: chDist(CH_V.G, CH_V.A) } },
    { from: CH_V.G, to: CH_V.H, dist: { H: wGH } },
    { from: CH_V.A, to: CH_V.D, dist: { D: chDist(CH_V.G, CH_V.A) + wAD } },
    { from: CH_V.H, to: CH_V.D, dist: {} },
  ],
  backward: [
    { from: CH_V.C, to: CH_V.A, dist: { C: 0, A: wAC } },
    { from: CH_V.C, to: CH_V.D, dist: { D: wCD } },
  ],
  meet: CH_V.A,
  total: chDist(CH_V.G, CH_V.A) + wAC,
};
