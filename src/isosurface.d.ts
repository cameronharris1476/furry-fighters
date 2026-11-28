declare module "isosurface" {
  export function surfaceNets(
    dims: [number, number, number],
    potential: (x: number, y: number, z: number) => number,
  ): { positions: number[][]; cells: number[][] };
}
