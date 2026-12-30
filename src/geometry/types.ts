export interface Point {
  x: number;
  y: number;
}

export interface Obstacle {
  id: string;
  vertices: Point[];
}

export interface Environment {
  width: number;
  height: number;
  obstacles: Obstacle[];
  start: Point;
  target: Point;
}

export function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

export function cloneEnvironment(env: Environment): Environment {
  return {
    width: env.width,
    height: env.height,
    obstacles: env.obstacles.map((o) => ({
      id: o.id,
      vertices: o.vertices.map(clonePoint),
    })),
    start: clonePoint(env.start),
    target: clonePoint(env.target),
  };
}
