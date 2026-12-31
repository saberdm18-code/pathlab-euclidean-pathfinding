// AUTOMATICALLY GENERATED demo data for the educational CDT lesson.
// Produced offline with the project's constrained Delaunay builder on a small example
// environment; the lesson itself never imports the algorithm engine at runtime.
export interface DemoMesh {
  triangles: { p: number[][]; blocked: boolean }[];
  steiner: number[][];
  steinerCount: number;
  triangleCount: number;
  freeCount: number;
  minAngle: number;
}

export const DEMO_ENV = {"width":100,"height":64,"start":{"x":54,"y":50},"target":{"x":90,"y":20},"obstacles":[{"id":"A","vertices":[{"x":24,"y":22},{"x":44,"y":22},{"x":44,"y":44},{"x":24,"y":44}]},{"id":"B","vertices":[{"x":58,"y":12},{"x":76,"y":12},{"x":76,"y":34},{"x":58,"y":34}]}]};

export const COARSE_MESH: DemoMesh = {"triangles":[{"p":[[0,64],[0,0],[24,22]],"blocked":false},{"p":[[100,64],[0,64],[44,44]],"blocked":false},{"p":[[44,22],[44,44],[24,22]],"blocked":true},{"p":[[0,64],[24,22],[24,44]],"blocked":false},{"p":[[24,22],[44,44],[24,44]],"blocked":true},{"p":[[44,44],[0,64],[24,44]],"blocked":false},{"p":[[0,0],[100,0],[58,12]],"blocked":false},{"p":[[0,0],[58,12],[24,22]],"blocked":false},{"p":[[44,22],[24,22],[58,12]],"blocked":false},{"p":[[58,12],[100,0],[76,12]],"blocked":false},{"p":[[100,64],[44,44],[76,34]],"blocked":false},{"p":[[100,64],[76,34],[100,0]],"blocked":false},{"p":[[76,12],[100,0],[76,34]],"blocked":false},{"p":[[76,12],[76,34],[58,12]],"blocked":true},{"p":[[44,44],[44,22],[58,34]],"blocked":false},{"p":[[76,34],[44,44],[58,34]],"blocked":false},{"p":[[76,34],[58,34],[58,12]],"blocked":true},{"p":[[44,22],[58,12],[58,34]],"blocked":false}],"steiner":[],"steinerCount":0,"triangleCount":18,"freeCount":14,"minAngle":10.62};

export const REFINED_MESH: DemoMesh = {"triangles":[{"p":[[44,22],[44,44],[24,22]],"blocked":true},{"p":[[24,22],[44,44],[24,44]],"blocked":true},{"p":[[100,64],[76,34],[100,0]],"blocked":false},{"p":[[76,12],[100,0],[76,34]],"blocked":false},{"p":[[76,12],[76,34],[58,12]],"blocked":true},{"p":[[44,44],[44,22],[58,34]],"blocked":false},{"p":[[76,34],[58,34],[58,12]],"blocked":true},{"p":[[44,22],[58,12],[58,34]],"blocked":false},{"p":[[0,0],[50,0],[24,22]],"blocked":false},{"p":[[24,22],[50,0],[44,22]],"blocked":false},{"p":[[58,12],[44,22],[50,0]],"blocked":false},{"p":[[58,12],[50,0],[76,12]],"blocked":false},{"p":[[100,0],[76,12],[50,0]],"blocked":false},{"p":[[44,44],[50,64],[24,44]],"blocked":false},{"p":[[0,64],[24,44],[50,64]],"blocked":false},{"p":[[100,64],[50,64],[76,34]],"blocked":false},{"p":[[76,34],[50,64],[58,34]],"blocked":false},{"p":[[44,44],[58,34],[50,64]],"blocked":false},{"p":[[0,32],[0,0],[24,22]],"blocked":false},{"p":[[0,64],[0,32],[24,44]],"blocked":false},{"p":[[24,22],[24,44],[0,32]],"blocked":false}],"steiner":[[50,0],[50,64],[0,32]],"steinerCount":3,"triangleCount":21,"freeCount":17,"minAngle":24.78};
