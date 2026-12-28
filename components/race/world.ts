import * as THREE from "three";
import type { Lap } from "@/lib/types";

/** Track coordinates (metres, y up the page) to the 3D world (y is height). */
export const CENTER = { x: 181, y: 321 };
export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x - CENTER.x, h, -(y - CENTER.y));

export interface Path { pts: THREE.Vector3[]; side: THREE.Vector3[]; dir: THREE.Vector3[]; len: number; step: number }

/** The track line resampled evenly, with its direction and left-hand side at every point. */
export function buildPath(lap: Lap, count = 2000): Path {
  const raw = lap.track.x.slice(0, -1).map((x, i) => toWorld(x, lap.track.y[i]));
  const curve = new THREE.CatmullRomCurve3(raw, true, "centripetal");
  curve.arcLengthDivisions = 4000;
  const pts = curve.getSpacedPoints(count).slice(0, count);
  const at = (i: number) => pts[(i + count) % count];
  const dir = pts.map((_, i) => at(i + 2).clone().sub(at(i - 2)).normalize());
  const side = dir.map((d) => new THREE.Vector3(d.z, 0, -d.x));
  return { pts, dir, side, len: curve.getLength(), step: curve.getLength() / count };
}

/** Position and direction at a distance along the lap (0 is the start line). */
export function along(path: Path, s: number, trackLength: number) {
  const n = path.pts.length, u = (((s / trackLength) % 1) + 1) % 1 * n, i = Math.floor(u), f = u - i, j = (i + 1) % n;
  return {
    p: path.pts[i].clone().lerp(path.pts[j], f), d: path.dir[i].clone().lerp(path.dir[j], f).normalize(), n: path.side[i].clone().lerp(path.side[j], f).normalize(),
  };
}

/** A flat strip that follows the track between two sideways offsets. `keep` can drop parts of it. */
export function ribbon(path: Path, a: number, b: number, h: number, vScale: number, keep: (i: number) => boolean = () => true) {
  const n = path.pts.length, pos: number[] = [], uv: number[] = [], idx: number[] = [], normal: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = path.pts[i % n], s = path.side[i % n], v = (i * path.step) / vScale;
    for (const [o, u] of [[a, 0], [b, 1]]) { pos.push(p.x + s.x * o, h, p.z + s.z * o); uv.push(u, v); normal.push(0, 1, 0); }
    if (i < n && keep(i)) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  return geometry(pos, uv, idx, normal);
}

/** An upright strip (barrier, fence) at a sideways offset. */
export function wall(path: Path, o: number, h0: number, h1: number, uScale: number, keep: (i: number) => boolean) {
  const n = path.pts.length, pos: number[] = [], uv: number[] = [], idx: number[] = [], normal: number[] = [], z = o > 0 ? -1 : 1;
  for (let i = 0; i <= n; i++) {
    const p = path.pts[i % n], s = path.side[i % n], u = (i * path.step) / uScale;
    for (const [h, v] of [[h0, 0], [h1, 1]]) { pos.push(p.x + s.x * o, h, p.z + s.z * o); uv.push(u, v); normal.push(s.x * z, 0, s.z * z); }
    if (i < n && keep(i) && keep((i + 1) % n)) { const k = i * 2; o > 0 ? idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) : idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  return geometry(pos, uv, idx, normal);
}

function geometry(pos: number[], uv: number[], idx: number[], normal: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(idx);
  return g;
}

/** False where something this far to the side would stand on another part of the track. */
export function clearOf(path: Path, offset: number, room: number) {
  const n = path.pts.length, far = Math.ceil(70 / path.step);
  const ok = path.pts.map((p, i) => {
    const x = p.x + path.side[i].x * offset, z = p.z + path.side[i].z * offset;
    for (let j = 0; j < n; j += 2) {
      const apart = Math.min(Math.abs(i - j), n - Math.abs(i - j));
      const q = path.pts[j], d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < (apart > far ? room * room : (Math.abs(offset) - 3) ** 2)) return false;
    }
    return true;
  });
  return (i: number) => ok[i];
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
