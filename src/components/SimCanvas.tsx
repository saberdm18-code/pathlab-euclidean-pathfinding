import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Environment, Point } from '../geometry/types';
import type { EdgeStyle, PointStyle, Scene, SceneEdge, ScenePath, ScenePoint } from '../algorithms/types';
import { canUseEnvironment, snapToObstacleVertex } from '../data/environment';

const W = 100;
const H = 64;

type DragTarget =
  | { kind: 'start' }
  | { kind: 'target' }
  | { kind: 'vertex'; oi: number; vi: number };

interface Props {
  env: Environment;
  scene: Scene | null;
  editable?: boolean;
  onEnvChange?: (env: Environment) => void;
}

/* ---------- style maps ---------- */

const EDGE_STYLE: Record<EdgeStyle, { color: string; width: number; dash?: string; opacity?: number }> = {
  base: { color: '#173F35', width: 0.12, opacity: 0.55 },
  allowed: { color: '#173F35', width: 0.13, opacity: 0.75 },
  disallowed: { color: '#b03a2e', width: 0.3, dash: '1.2 0.8' },
  active: { color: '#173F35', width: 0.3 },
  removed: { color: '#b03a2e', width: 0.3, dash: '0.8 0.6', opacity: 0.8 },
  new: { color: '#D5A85B', width: 0.5 },
  shortcut: { color: '#b8862b', width: 0.2, dash: '1.1 0.7' },
  updated: { color: '#1e7a55', width: 0.3 },
  forward: { color: '#1e7a55', width: 0.55 },
  backward: { color: '#7d3c98', width: 0.55 },
  path: { color: '#b8862b', width: 0.85 },
  optimal: { color: '#173F35', width: 0.9 },
  'check-visible': { color: '#1e7a55', width: 0.28, dash: '0.9 0.6' },
  'check-blocked': { color: '#b03a2e', width: 0.34, dash: '0.9 0.6' },
  'funnel-left': { color: '#1e7a55', width: 0.5 },
  'funnel-right': { color: '#b03a2e', width: 0.5 },
  portal: { color: '#b8862b', width: 0.25 },
  constraint: { color: '#173F35', width: 0.3 },
  faded: { color: '#173F35', width: 0.09, opacity: 0.5 },
  queue: { color: '#D5A85B', width: 0.3, dash: '0.7 0.7' },
  current: { color: '#c58a2e', width: 0.65 },
  corridor: { color: '#b8862b', width: 0.2 },
  visibility: { color: '#173F35', width: 0.08, opacity: 0.55 },
  'visibility-new': { color: '#c58a2e', width: 0.28 },
  lower: { color: '#173F35', width: 0.35 },
  'mesh-edge': { color: '#173F35', width: 0.1, opacity: 0.4 },
};

const POINT_STYLE: Record<PointStyle, { fill: string; r: number; stroke?: string }> = {
  plain: { fill: '#173F35', r: 0.45 },
  obstacle: { fill: '#173F35', r: 0.42 },
  query: { fill: '#173F35', r: 0.5 },
  current: { fill: '#c58a2e', r: 0.85, stroke: '#173F35' },
  settled: { fill: '#1e7a55', r: 0.6 },
  visited: { fill: '#1e7a55', r: 0.5 },
  contracted: { fill: '#173F3555', r: 0.4 },
  new: { fill: '#D5A85B', r: 0.65 },
  shortcut: { fill: '#b8862b', r: 0.55 },
  'funnel-apex': { fill: '#173F35', r: 0.95, stroke: '#F7F5EF' },
  'funnel-left': { fill: '#1e7a55', r: 0.8, stroke: '#F7F5EF' },
  'funnel-right': { fill: '#b03a2e', r: 0.8, stroke: '#F7F5EF' },
  'portal-left': { fill: '#1e7a55', r: 0.45 },
  'portal-right': { fill: '#b03a2e', r: 0.45 },
  start: { fill: '#1e7a55', r: 0.95, stroke: '#F7F5EF' },
  target: { fill: '#b3541e', r: 0.95, stroke: '#F7F5EF' },
  steiner: { fill: '#D5A85B', r: 0.4 },
  meeting: { fill: '#7d3c98', r: 0.95, stroke: '#F7F5EF' },
  settledF: { fill: '#1e7a55', r: 0.58 },
  settledB: { fill: '#7d3c98', r: 0.58 },
  check: { fill: '#D5A85B', r: 0.7, stroke: '#173F35' },
  'query-start': { fill: '#1e7a55', r: 0.85, stroke: '#F7F5EF' },
  'query-target': { fill: '#b3541e', r: 0.85, stroke: '#F7F5EF' },
};

const PATH_STYLE: Record<ScenePath['style'], { color: string; width: number; dash?: string; opacity?: number }> = {
  final: { color: '#b8862b', width: 0.95 },
  network: { color: '#173F35', width: 0.35, dash: '1.3 0.9', opacity: 0.75 },
  optimal: { color: '#173F35', width: 0.95 },
  check: { color: '#b03a2e', width: 0.7, dash: '1 0.6' },
  intermediate: { color: '#c58a2e', width: 0.65 },
  funnel: { color: '#c58a2e', width: 0.8 },
  'funnel-chain': { color: '#b8862b', width: 0.4, dash: '0.8 0.5' },
  lower: { color: '#1e7a55', width: 0.85 },
  greedy: { color: '#c58a2e', width: 0.9 },
  full: { color: '#1e7a55', width: 0.9 },
};

/* ---------- coordinate helpers (world y-up -> svg y-down) ---------- */

const sx = (p: Point) => p.x;
const sy = (p: Point) => H - p.y;
const ptsStr = (pts: Point[]) => pts.map((p) => `${sx(p).toFixed(2)},${sy(p).toFixed(2)}`).join(' ');

function centroid(poly: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / Math.max(1, poly.length), y: y / Math.max(1, poly.length) };
}

/* ---------- sub renderers ---------- */

function renderEdge(e: SceneEdge, a: Point, b: Point, key: string | number) {
  const st = EDGE_STYLE[e.style] ?? EDGE_STYLE.faded;
  return (
    <line
      key={key}
      x1={sx(a)}
      y1={sy(a)}
      x2={sx(b)}
      y2={sy(b)}
      stroke={st.color}
      strokeWidth={e.width ?? st.width}
      strokeDasharray={e.dashed ? '1 0.7' : st.dash}
      opacity={st.opacity ?? 1}
      strokeLinecap="round"
    />
  );
}

function renderPath(p: ScenePath, key: string | number) {
  if (p.points.length < 2) return null;
  const st = PATH_STYLE[p.style] ?? PATH_STYLE.network;
  return (
    <polyline
      key={key}
      points={ptsStr(p.points)}
      fill="none"
      stroke={st.color}
      strokeWidth={p.width ?? st.width}
      strokeDasharray={p.dashed ? '1.3 0.9' : st.dash}
      opacity={st.opacity ?? 1}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function renderPoint(p: ScenePoint, key: string | number) {
  const st = POINT_STYLE[p.style] ?? POINT_STYLE.plain;
  const r = p.r ?? st.r;
  return (
    <g key={key}>
      <circle cx={sx(p)} cy={sy(p)} r={r} fill={st.fill} stroke={st.stroke ?? '#F7F5EF'} strokeWidth={0.16} opacity={0.96} />
      {p.label ? (
        <text
          x={sx(p)}
          y={sy(p) - r - 0.55}
          fontSize={1.85}
          fontWeight={700}
          fill="#173F35"
          textAnchor="middle"
          stroke="#F7F5EF"
          strokeWidth={0.35}
          paintOrder="stroke"
          style={{ direction: 'ltr', userSelect: 'none' }}
        >
          {p.label}
        </text>
      ) : null}
    </g>
  );
}

function renderOverlay(scene: Scene) {
  const verts = ((scene as any).vertices as Point[] | undefined) ?? [];
  return (
    <g>
      {scene.edges?.map((e, i) => {
        const a = verts[e.u];
        const b = verts[e.v];
        if (!a || !b) return null;
        return renderEdge(e, a, b, `oe-${i}`);
      })}
      {scene.segments?.map((s, i) => {
        const st = EDGE_STYLE[s.style] ?? EDGE_STYLE.faded;
        return (
          <line
            key={`os-${i}`}
            x1={sx(s.a)}
            y1={sy(s.a)}
            x2={sx(s.b)}
            y2={sy(s.b)}
            stroke={st.color}
            strokeWidth={s.width ?? st.width}
            strokeDasharray={s.dashed ? '1 0.7' : st.dash}
            opacity={st.opacity ?? 1}
            strokeLinecap="round"
          />
        );
      })}
      {scene.paths?.map((p, i) => renderPath(p, `op-${i}`))}
      {scene.points?.map((p, i) => renderPoint(p, `opt-${i}`))}
      {scene.labels?.map((l, i) => (
        <text
          key={`ol-${i}`}
          x={sx(l)}
          y={sy(l)}
          fontSize={l.size ?? 1.7}
          fill={l.color ?? '#173F35'}
          textAnchor="middle"
          stroke="#F7F5EF"
          strokeWidth={0.3}
          paintOrder="stroke"
          style={{ userSelect: 'none' }}
        >
          {l.text}
        </text>
      ))}
    </g>
  );
}

function renderBase(scene: Scene) {
  if (scene.kind === 'cdt') {
    const { mesh, snap } = scene;
    const alive = new Set(snap.aliveTris);
    const hi = new Set(snap.highlightTris ?? []);
    const tv = mesh.vertices;
    return (
      <g>
        {mesh.triangles.map((t, i) => {
          if (!alive.has(i)) return null;
          const a = tv[t.v[0]];
          const b = tv[t.v[1]];
          const c = tv[t.v[2]];
          return (
            <polygon
              key={`tri-${i}`}
              points={`${sx(a)},${sy(a)} ${sx(b)},${sy(b)} ${sx(c)},${sy(c)}`}
              fill={hi.has(i) ? 'rgba(213,168,91,0.55)' : 'rgba(23,63,53,0.07)'}
              stroke="rgba(23,63,53,0.25)"
              strokeWidth={0.07}
            />
          );
        })}
        {snap.constraints.map(([u, v], i) => {
          const a = tv[u];
          const b = tv[v];
          if (!a || !b) return null;
          return <line key={`c-${i}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#173F35" strokeWidth={0.32} strokeLinecap="round" />;
        })}
        {snap.vertexCount <= 130
          ? tv.slice(0, snap.vertexCount).map((p, i) => (
              <circle key={`cv-${i}`} cx={sx(p)} cy={sy(p)} r={0.22} fill="#173F35" opacity={0.55} />
            ))
          : null}
      </g>
    );
  }

  if (scene.kind === 'visibility') {
    const verts = scene.vertices;
    const isGrid = verts.length > 120;
    const settledSet = new Set(scene.settled ?? []);
    return (
      <g>
        {scene.visibleEdges.map(([u, v], i) => {
          const a = verts[u];
          const b = verts[v];
          if (!a || !b) return null;
          return (
            <line
              key={`ve-${i}`}
              x1={sx(a)}
              y1={sy(a)}
              x2={sx(b)}
              y2={sy(b)}
              stroke="#173F35"
              strokeWidth={isGrid ? 0.035 : 0.075}
              opacity={isGrid ? 0.28 : 0.5}
            />
          );
        })}
        {scene.exploredEdges?.map(([u, v], i) => {
          const a = verts[u];
          const b = verts[v];
          if (!a || !b) return null;
          return <line key={`ex-${i}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#1e7a55" strokeWidth={isGrid ? 0.16 : 0.24} opacity={0.55} strokeLinecap="round" />;
        })}
        {scene.newEdges?.map(([u, v], i) => {
          const a = verts[u];
          const b = verts[v];
          if (!a || !b) return null;
          return <line key={`ne-${i}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#D5A85B" strokeWidth={isGrid ? 0.3 : 0.32} strokeLinecap="round" opacity={0.9} />;
        })}
        {scene.pathPoints && scene.pathPoints.length > 1 ? renderPath({ points: scene.pathPoints, style: 'optimal', width: 0.95 }, 'vp') : null}
        {scene.settled?.map((v, i) => {
          const p = verts[v];
          if (!p) return null;
          return <circle key={`vs-${i}`} cx={sx(p)} cy={sy(p)} r={isGrid ? 0.33 : 0.5} fill="#1e7a55" stroke="#F7F5EF" strokeWidth={0.1} />;
        })}
        {scene.currentSource !== null && scene.currentSource !== undefined && verts[scene.currentSource] ? (
          <circle cx={sx(verts[scene.currentSource])} cy={sy(verts[scene.currentSource])} r={0.9} fill="none" stroke="#c58a2e" strokeWidth={0.35} />
        ) : null}
        {scene.currentVertex !== null && scene.currentVertex !== undefined && verts[scene.currentVertex] ? (
          <circle cx={sx(verts[scene.currentVertex])} cy={sy(verts[scene.currentVertex])} r={1.0} fill="#c58a2e" stroke="#173F35" strokeWidth={0.2} />
        ) : null}
        {scene.settled && settledSet.size === 0 && !isGrid
          ? verts.map((p, i) => <circle key={`vv-${i}`} cx={sx(p)} cy={sy(p)} r={0.3} fill="#173F35" opacity={0.55} />)
          : null}
      </g>
    );
  }

  if (scene.kind === 'mesh' || scene.kind === 'meshGraph') {
    const free = new Set(scene.freeTris);
    const hi = new Set(scene.highlightTris ?? []);
    const tv = scene.mesh.vertices;
    const showMesh = scene.showMesh !== false;
    return (
      <g>
        {showMesh
          ? scene.mesh.triangles.map((t, i) => {
              const a = tv[t.v[0]];
              const b = tv[t.v[1]];
              const c = tv[t.v[2]];
              const isFree = scene.kind === 'mesh' ? free.has(i) || !('freeTris' in scene) : free.has(i);
              return (
                <polygon
                  key={`mt-${i}`}
                  points={`${sx(a)},${sy(a)} ${sx(b)},${sy(b)} ${sx(c)},${sy(c)}`}
                  fill={hi.has(i) ? 'rgba(213,168,91,0.52)' : isFree ? 'rgba(30,122,85,0.06)' : 'rgba(23,63,53,0.02)'}
                  stroke={hi.has(i) ? '#b8862b' : 'rgba(23,63,53,0.16)'}
                  strokeWidth={hi.has(i) ? 0.16 : 0.055}
                />
              );
            })
          : null}
      </g>
    );
  }

  if (scene.kind === 'opt') {
    const free = new Set(scene.freeTris);
    const hi = new Set(scene.highlightTris ?? []);
    const tv = scene.mesh.vertices;
    const pp = scene.pathPoints;
    return (
      <g>
        {scene.mesh.triangles.map((t, i) => {
          const a = tv[t.v[0]];
          const b = tv[t.v[1]];
          const c = tv[t.v[2]];
          return (
            <polygon
              key={`ot-${i}`}
              points={`${sx(a)},${sy(a)} ${sx(b)},${sy(b)} ${sx(c)},${sy(c)}`}
              fill={hi.has(i) ? 'rgba(213,168,91,0.5)' : free.has(i) ? 'rgba(30,122,85,0.05)' : 'rgba(23,63,53,0.015)'}
              stroke={hi.has(i) ? '#b8862b' : 'rgba(23,63,53,0.13)'}
              strokeWidth={hi.has(i) ? 0.15 : 0.05}
            />
          );
        })}
        {scene.visGraphEdges?.map(([i, j], k) => {
          const a = pp[i];
          const b = pp[j];
          if (!a || !b) return null;
          return <line key={`vg-${k}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#1e7a55" strokeWidth={0.3} opacity={0.75} />;
        })}
        {scene.greedyEdges?.map(([i, j], k) => {
          const a = pp[i];
          const b = pp[j];
          if (!a || !b) return null;
          return <line key={`ge-${k}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#c58a2e" strokeWidth={0.75} opacity={0.9} strokeLinecap="round" />;
        })}
        {scene.checkedVis.map((c, k) => {
          const a = pp[c.i];
          const b = pp[c.j];
          if (!a || !b) return null;
          return (
            <line
              key={`cv-${k}`}
              x1={sx(a)}
              y1={sy(a)}
              x2={sx(b)}
              y2={sy(b)}
              stroke={c.visible ? '#1e7a55' : '#b03a2e'}
              strokeWidth={0.14}
              strokeDasharray="0.7 0.5"
              opacity={0.4}
            />
          );
        })}
        {scene.currentCheck
          ? (() => {
              const a = pp[scene.currentCheck!.i];
              const b = pp[scene.currentCheck!.j];
              if (!a || !b) return null;
              return (
                <line
                  x1={sx(a)}
                  y1={sy(a)}
                  x2={sx(b)}
                  y2={sy(b)}
                  stroke={scene.currentCheck!.visible ? '#1e7a55' : '#b03a2e'}
                  strokeWidth={0.5}
                  strokeDasharray="1 0.5"
                />
              );
            })()
          : null}
        {scene.resultPathIdx && scene.resultPathIdx.length > 1
          ? renderPath({ points: scene.resultPathIdx.map((i) => pp[i]).filter(Boolean), style: 'full', width: 0.85 }, 'orp')
          : null}
        {scene.dijkstraSettled?.map((i, k) => {
          const p = pp[i];
          if (!p) return null;
          return <circle key={`ds-${k}`} cx={sx(p)} cy={sy(p)} r={0.55} fill="#1e7a55" opacity={0.65} stroke="#F7F5EF" strokeWidth={0.1} />;
        })}
        {scene.dijkstraCurrent !== null && scene.dijkstraCurrent !== undefined && pp[scene.dijkstraCurrent] ? (
          <circle cx={sx(pp[scene.dijkstraCurrent])} cy={sy(pp[scene.dijkstraCurrent])} r={0.95} fill="#c58a2e" stroke="#173F35" strokeWidth={0.2} />
        ) : null}
        {pp.map((p, i) => (
          <g key={`pp-${i}`}>
            <circle cx={sx(p)} cy={sy(p)} r={0.55} fill="#173F35" stroke="#F7F5EF" strokeWidth={0.15} />
            <text
              x={sx(p)}
              y={sy(p) - 0.95}
              fontSize={1.75}
              fontWeight={700}
              fill="#173F35"
              textAnchor="middle"
              stroke="#F7F5EF"
              strokeWidth={0.32}
              paintOrder="stroke"
              style={{ direction: 'ltr', userSelect: 'none' }}
            >
              {scene.pathLabels[i] ?? `P${i + 1}`}
            </text>
          </g>
        ))}
      </g>
    );
  }

  if (scene.kind === 'funnel') {
    const free = new Set(scene.freeTris);
    const corr = new Set(scene.corridorTris);
    const tv = scene.mesh.vertices;
    return (
      <g>
        {scene.mesh.triangles.map((t, i) => {
          const a = tv[t.v[0]];
          const b = tv[t.v[1]];
          const c = tv[t.v[2]];
          const inCorr = corr.has(i);
          return (
            <polygon
              key={`ft-${i}`}
              points={`${sx(a)},${sy(a)} ${sx(b)},${sy(b)} ${sx(c)},${sy(c)}`}
              fill={inCorr ? 'rgba(213,168,91,0.34)' : free.has(i) ? 'rgba(30,122,85,0.045)' : 'rgba(23,63,53,0.015)'}
              stroke={inCorr ? 'rgba(184,134,43,0.65)' : 'rgba(23,63,53,0.13)'}
              strokeWidth={inCorr ? 0.13 : 0.05}
            />
          );
        })}
        {scene.corridorBoundary && scene.corridorBoundary.length > 2 ? (
          <polygon points={ptsStr(scene.corridorBoundary)} fill="none" stroke="#b8862b" strokeWidth={0.3} strokeDasharray="1 0.6" />
        ) : null}
        {scene.leftChain && scene.leftChain.length > 1 ? (
          <polyline points={ptsStr(scene.leftChain)} fill="none" stroke="#1e7a55" strokeWidth={0.48} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        ) : null}
        {scene.rightChain && scene.rightChain.length > 1 ? (
          <polyline points={ptsStr(scene.rightChain)} fill="none" stroke="#b03a2e" strokeWidth={0.48} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        ) : null}
        {scene.portals.map((po, i) => {
          const isCur = scene.currentPortal === i;
          return (
            <g key={`po-${i}`}>
              <line
                x1={sx(po.left)}
                y1={sy(po.left)}
                x2={sx(po.right)}
                y2={sy(po.right)}
                stroke={isCur ? '#c58a2e' : '#173F35'}
                strokeWidth={isCur ? 0.5 : 0.14}
                opacity={isCur ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              <circle cx={sx(po.left)} cy={sy(po.left)} r={isCur ? 0.48 : 0.28} fill="#1e7a55" opacity={isCur ? 1 : 0.7} />
              <circle cx={sx(po.right)} cy={sy(po.right)} r={isCur ? 0.48 : 0.28} fill="#b03a2e" opacity={isCur ? 1 : 0.7} />
            </g>
          );
        })}
        {scene.networkPath && scene.networkPath.length > 1
          ? renderPath({ points: scene.networkPath, style: 'network', width: 0.3, dashed: true }, 'fnp')
          : null}
        {scene.funnelPath && scene.funnelPath.length > 1
          ? renderPath({ points: scene.funnelPath, style: 'funnel', width: 0.75 }, 'ffp')
          : null}
        {scene.finalPath && scene.finalPath.length > 1
          ? renderPath({ points: scene.finalPath, style: 'final', width: 0.95 }, 'ffin')
          : null}
      </g>
    );
  }

  if (scene.kind === 'lower') {
    const verts = (scene.vertices ?? []) as { x: number; y: number; role: string }[];
    return (
      <g>
        {scene.polygons.map((poly, i) => (
          <polygon
            key={`lp-${i}`}
            points={ptsStr(poly.points)}
            fill={poly.style === 'orig' ? 'rgba(23,63,53,0.08)' : 'rgba(213,168,91,0.28)'}
            stroke={poly.style === 'orig' ? 'rgba(23,63,53,0.55)' : '#b8862b'}
            strokeWidth={poly.style === 'orig' ? 0.22 : 0.32}
            strokeDasharray={poly.style === 'orig' ? '1.1 0.6' : undefined}
          />
        ))}
        {scene.visibleEdges?.map(([u, v], i) => {
          const a = verts[u];
          const b = verts[v];
          if (!a || !b) return null;
          return <line key={`lve-${i}`} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke="#173F35" strokeWidth={0.08} opacity={0.4} />;
        })}
        {verts.map((p, i) => (
          <circle key={`lv-${i}`} cx={sx(p)} cy={sy(p)} r={0.42} fill={p.role === 'query' ? '#b3541e' : '#173F35'} stroke="#F7F5EF" strokeWidth={0.13} />
        ))}
        {scene.lowerPath && scene.lowerPath.length > 1
          ? renderPath({ points: scene.lowerPath, style: 'lower', width: 0.85 }, 'llp')
          : null}
        {scene.highlight ? (
          <circle cx={sx(scene.highlight)} cy={sy(scene.highlight)} r={1.1} fill="none" stroke="#b03a2e" strokeWidth={0.35} />
        ) : null}
      </g>
    );
  }

  // chPre / chQuery / soch / graph / none -> overlays only
  return null;
}

/* ---------- main component ---------- */

export default function SimCanvas({ env, scene, editable, onEnvChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragTarget | null>(null);

  const toWorld = (clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * W;
    const y = H - ((clientY - r.top) / r.height) * H;
    return { x: Math.max(0.2, Math.min(W - 0.2, x)), y: Math.max(0.2, Math.min(H - 0.2, y)) };
  };

  const startDrag = (e: ReactPointerEvent, target: DragTarget) => {
    if (!editable || !onEnvChange) return;
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = target;
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const target = dragRef.current;
    if (!target || !onEnvChange || !editable) return;
    let p = toWorld(e.clientX, e.clientY);
    const next: Environment = {
      width: env.width,
      height: env.height,
      start: { ...env.start },
      target: { ...env.target },
      obstacles: env.obstacles.map((o) => ({ id: o.id, vertices: o.vertices.map((v) => ({ ...v })) })),
    };
    if (target.kind === 'start') {
      p = snapToObstacleVertex(env, p, 2.3);
      p = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
      next.start = p;
    } else if (target.kind === 'target') {
      p = snapToObstacleVertex(env, p, 2.3);
      p = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
      next.target = p;
    } else {
      // obstacle vertex: snap to a *different* obstacle vertex if near
      let best = p;
      let bestD = 2.0;
      env.obstacles.forEach((o, oi) => {
        o.vertices.forEach((v, vi) => {
          if (oi === target.oi && vi === target.vi) return;
          const d = Math.hypot(v.x - p.x, v.y - p.y);
          if (d <= bestD) {
            bestD = d;
            best = { x: v.x, y: v.y };
          }
        });
      });
      p = { x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10 };
      next.obstacles[target.oi].vertices[target.vi] = p;
    }
    if (canUseEnvironment(next)) onEnvChange(next);
  };

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        svgRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  const v = env.obstacles.reduce((s, o) => s + o.vertices.length, 0);

  return (
    <div className="canvas-wrap">
      <svg
        ref={svgRef}
        className="sim-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="img"
        aria-label="محیط شبیه‌سازی"
      >
        <defs>
          <pattern id="gridp" width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="rgba(23,63,53,0.055)" strokeWidth="0.08" />
          </pattern>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="#FCFBF7" />
        <rect x={0} y={0} width={W} height={H} fill="url(#gridp)" />

        {scene ? renderBase(scene) : null}

        {/* Environment obstacles on top of mesh/base */}
        <g>
          {env.obstacles.map((o, oi) => {
            const c = centroid(o.vertices);
            return (
              <g key={`obs-${oi}`}>
                <polygon
                  points={ptsStr(o.vertices)}
                  fill="rgba(23,63,53,0.16)"
                  stroke="#173F35"
                  strokeWidth={0.34}
                  strokeLinejoin="round"
                />
                <text
                  x={sx(c)}
                  y={sy(c) + 0.65}
                  fontSize={2.2}
                  fontWeight={800}
                  fill="#173F35"
                  textAnchor="middle"
                  style={{ direction: 'ltr', userSelect: 'none', pointerEvents: 'none' }}
                >
                  {o.id}
                </text>
              </g>
            );
          })}
        </g>

        {/* Scene overlays and paths on top */}
        {scene ? renderOverlay(scene) : null}

        {/* Start & target markers */}
        <g>
          <circle cx={sx(env.start)} cy={sy(env.start)} r={0.95} fill="#1e7a55" stroke="#F7F5EF" strokeWidth={0.22} />
          <text x={sx(env.start)} y={sy(env.start) - 1.35} fontSize={2.2} fontWeight={800} fill="#1e7a55" textAnchor="middle" stroke="#F7F5EF" strokeWidth={0.35} paintOrder="stroke" style={{ direction: 'ltr', userSelect: 'none' }}>
            s
          </text>
          <circle cx={sx(env.target)} cy={sy(env.target)} r={0.95} fill="#b3541e" stroke="#F7F5EF" strokeWidth={0.22} />
          <text x={sx(env.target)} y={sy(env.target) - 1.35} fontSize={2.2} fontWeight={800} fill="#b3541e" textAnchor="middle" stroke="#F7F5EF" strokeWidth={0.35} paintOrder="stroke" style={{ direction: 'ltr', userSelect: 'none' }}>
            t
          </text>
        </g>

        {/* Editable handles */}
        {editable && onEnvChange ? (
          <g>
            {env.obstacles.map((o, oi) =>
              o.vertices.map((p, vi) => (
                <circle
                  key={`h-${oi}-${vi}`}
                  cx={sx(p)}
                  cy={sy(p)}
                  r={0.85}
                  fill="rgba(213,168,91,0.28)"
                  stroke="rgba(184,134,43,0.85)"
                  strokeWidth={0.16}
                  style={{ cursor: 'grab', touchAction: 'none' }}
                  onPointerDown={(e) => startDrag(e, { kind: 'vertex', oi, vi })}
                />
              )),
            )}
            <circle
              cx={sx(env.start)}
              cy={sy(env.start)}
              r={1.5}
              fill="rgba(30,122,85,0.12)"
              stroke="rgba(30,122,85,0.7)"
              strokeWidth={0.2}
              style={{ cursor: 'grab', touchAction: 'none' }}
              onPointerDown={(e) => startDrag(e, { kind: 'start' })}
            />
            <circle
              cx={sx(env.target)}
              cy={sy(env.target)}
              r={1.5}
              fill="rgba(179,84,30,0.12)"
              stroke="rgba(179,84,30,0.7)"
              strokeWidth={0.2}
              style={{ cursor: 'grab', touchAction: 'none' }}
              onPointerDown={(e) => startDrag(e, { kind: 'target' })}
            />
          </g>
        ) : null}
      </svg>
      <div className="canvas-legend">
        <span><i className="lg lg-start" /> مبدأ s</span>
        <span><i className="lg lg-target" /> مقصد t</span>
        <span><i className="lg lg-obst" /> مانع ({env.obstacles.length} مانع، {v} رأس)</span>
        {editable ? <span className="hint">رأس‌های موانع و s/t را با کشیدن تغییر دهید؛ نزدیک رأس مانع، نقطه‌گیری خودکار انجام می‌شود.</span> : null}
      </div>
    </div>
  );
}
