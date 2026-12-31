import { useEffect, useState, type ReactNode } from 'react';
import type { Point } from '../geometry/types';

/** Shared palette (same values as the main PathLab simulator). */
export const C = {
  green: '#173F35',
  greenMid: '#1e7a55',
  gold: '#D5A85B',
  goldDark: '#b8862b',
  goldSoft: '#f6ecd8',
  red: '#b03a2e',
  violet: '#7d3c98',
  orange: '#b3541e',
  ink: '#173F35',
  muted: '#5d7169',
  paper: '#fffdf8',
  line: '#d9d2c2',
  cream: '#F7F5EF',
} as const;

export const WORLD_H = 64;

/** World (y-up) -> SVG (y-down). */
export function sy(p: Point): number {
  return WORLD_H - p.y;
}

export function ptsStr(points: Point[]): string {
  return points.map((p) => `${p.x.toFixed(2)},${sy(p).toFixed(2)}`).join(' ');
}

export function centroid(points: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / Math.max(1, points.length), y: y / Math.max(1, points.length) };
}

export function fa(n: number): string {
  return n.toLocaleString('fa-IR');
}

/* ------------------------------------------------------------------ */
/* Step state with optional simple auto-play                           */
/* ------------------------------------------------------------------ */

export interface LessonState {
  idx: number;
  total: number;
  playing: boolean;
  next: () => void;
  prev: () => void;
  reset: () => void;
  play: () => void;
  pause: () => void;
  go: (i: number) => void;
}

export function useLesson(total: number, stepMs = 2200): LessonState {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (idx >= total - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setIdx((i) => Math.min(total - 1, i + 1)), stepMs);
    return () => clearTimeout(t);
  }, [playing, idx, total, stepMs]);

  return {
    idx,
    total,
    playing,
    next: () => {
      setPlaying(false);
      setIdx((i) => Math.min(total - 1, i + 1));
    },
    prev: () => {
      setPlaying(false);
      setIdx((i) => Math.max(0, i - 1));
    },
    reset: () => {
      setPlaying(false);
      setIdx(0);
    },
    play: () => {
      if (idx >= total - 1) setIdx(0);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    go: (i: number) => {
      setPlaying(false);
      setIdx(Math.max(0, Math.min(total - 1, i)));
    },
  };
}

/* ------------------------------------------------------------------ */
/* UI building blocks                                                  */
/* ------------------------------------------------------------------ */

export function LessonControls({ lesson }: { lesson: LessonState }) {
  const atStart = lesson.idx <= 0;
  const atEnd = lesson.idx >= lesson.total - 1;
  return (
    <div className="edu-controls" role="group" aria-label="کنترل گام‌های آموزش">
      <div className="edu-controls-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={lesson.reset} disabled={atStart && !lesson.playing}>
          ⏮ بازنشانی
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={lesson.prev} disabled={atStart}>
          ◀ گام قبلی
        </button>
        {lesson.playing ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={lesson.pause}>
            ⏸ توقف
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={lesson.play} disabled={atEnd}>
            ▶ پخش
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={lesson.next} disabled={atEnd}>
          گام بعدی ▶
        </button>
        <span className="edu-step-count">
          گام <b>{fa(lesson.idx + 1)}</b> از <b>{fa(lesson.total)}</b>
        </span>
      </div>
      <div className="edu-progress" aria-hidden="true">
        <div
          className="edu-progress-fill"
          style={{ width: `${lesson.total > 1 ? (lesson.idx / (lesson.total - 1)) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

export function LessonNotes({ what, why, learn }: { what: string; why: string; learn: string }) {
  return (
    <div className="edu-notes">
      <div className="edu-note">
        <span className="edu-note-label">چه اتفاقی می‌افتد؟</span>
        <p>{what}</p>
      </div>
      <div className="edu-note">
        <span className="edu-note-label">چرا؟</span>
        <p>{why}</p>
      </div>
      <div className="edu-note edu-note-learn">
        <span className="edu-note-label">چه چیزی یاد می‌گیریم؟</span>
        <p>{learn}</p>
      </div>
    </div>
  );
}

export function EduSvg({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="edu-canvas">
      <svg className="edu-svg" viewBox="0 0 100 64" role="img" aria-label={label}>
        <defs>
          <pattern id="eduGridP" width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="rgba(23,63,53,0.06)" strokeWidth="0.08" />
          </pattern>
          <marker id="eduArrowGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={C.greenMid} />
          </marker>
          <marker id="eduArrowViolet" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={C.violet} />
          </marker>
          <marker id="eduArrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={C.goldDark} />
          </marker>
          <marker id="eduArrowDark" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#5d7169" />
          </marker>
        </defs>
        <rect x="0" y="0" width="100" height="64" fill="#FCFBF7" />
        <rect x="0" y="0" width="100" height="64" fill="url(#eduGridP)" />
        {children}
      </svg>
    </div>
  );
}

export interface EduObstacleShape {
  id?: string;
  vertices: Point[];
}

export function Obstacles({ obstacles, labels = true }: { obstacles: EduObstacleShape[]; labels?: boolean }) {
  return (
    <g>
      {obstacles.map((o, i) => {
        const c = centroid(o.vertices);
        return (
          <g key={`${o.id}-${i}`}>
            <polygon
              points={ptsStr(o.vertices)}
              fill="rgba(176,58,46,0.16)"
              stroke={C.red}
              strokeWidth={0.42}
              strokeLinejoin="round"
            />
            {labels && o.id ? (
              <text
                x={c.x}
                y={sy(c) + 0.9}
                fontSize={2.8}
                fontWeight={800}
                fill="#8e2b20"
                textAnchor="middle"
                style={{ direction: 'ltr', userSelect: 'none' }}
              >
                {o.id}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

export function Dot({
  p,
  color,
  r = 1.1,
  label,
  labelColor,
  labelDy = 0,
  ring,
}: {
  p: Point;
  color: string;
  r?: number;
  label?: string;
  labelColor?: string;
  labelDy?: number;
  ring?: string;
}) {
  return (
    <g>
      {ring ? <circle cx={p.x} cy={sy(p)} r={r + 0.9} fill="none" stroke={ring} strokeWidth={0.35} /> : null}
      <circle cx={p.x} cy={sy(p)} r={r} fill={color} stroke="#F7F5EF" strokeWidth={0.22} />
      {label ? (
        <text
          x={p.x}
          y={sy(p) - r - 0.9 + labelDy}
          fontSize={2.6}
          fontWeight={800}
          fill={labelColor ?? C.ink}
          textAnchor="middle"
          stroke="#F7F5EF"
          strokeWidth={0.4}
          paintOrder="stroke"
          style={{ direction: 'ltr', userSelect: 'none' }}
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}

/** Point label with a highlighted background (used for weights and short captions). */
export function SvgNote({
  p,
  text,
  color = C.ink,
  size = 2.4,
  dir = 'rtl',
}: {
  p: Point;
  text: string;
  color?: string;
  size?: number;
  dir?: 'rtl' | 'ltr';
}) {
  return (
    <text
      x={p.x}
      y={sy(p)}
      fontSize={size}
      fontWeight={700}
      fill={color}
      textAnchor="middle"
      stroke="#FCFBF7"
      strokeWidth={0.55}
      paintOrder="stroke"
      style={{ direction: dir, userSelect: 'none' }}
    >
      {text}
    </text>
  );
}
