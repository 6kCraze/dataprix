"use client";
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";

/**
 * Where each model's wheels are, in metres, once it is scaled to 5.6 m long, centred and stood on the ground.
 * To swap a car, replace public/models/<code>.glb and update its line here.
 */
const CARS = {
  VER: { url: "/models/ver.glb", front: 1.6, rear: -2.05, radius: 0.37, inner: 0.62, paint: false, band: "#c8202a" },
  HAM: { url: "/models/ham.glb", front: 1.59, rear: -2.05, radius: 0.335, inner: 0.58, paint: true, band: "#d9dde2" },
} as const;
const LENGTH = 5.6;

export interface CarParts { root: THREE.Group; body: THREE.Group; wheels: { spin: THREE.Group; blur: THREE.Mesh; front: boolean; radius: number }[]; discs: THREE.MeshBasicMaterial; brake: THREE.Mesh }

/** Cut the wheels out of whatever meshes the model has, so they can turn. */
function build(scene: THREE.Object3D, spec: (typeof CARS)[keyof typeof CARS]): CarParts {
  const source = scene.clone(true);
  source.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(source), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = LENGTH / size.z;
  const fit = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); // the body leans on its own, the wheels stay down
  const hubs = [spec.front, spec.rear].flatMap((z) => [1, -1].map((side) => ({ z, side, spin: new THREE.Group(), front: z === spec.front })));
  hubs.forEach((h) => root.add(h.spin));

  // find each tyre: its outer face is the widest part of the car near the hub, and gives the true centre and size
  const seen = hubs.map(() => ({ x: 0, pts: [] as [number, number, number][] })), v3 = new THREE.Vector3();
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const a = o.geometry.getAttribute("position"), m = fit.clone().multiply(o.matrixWorld);
    for (let i = 0; i < a.count; i++) { v3.fromBufferAttribute(a, i).applyMatrix4(m); hubs.forEach((h, n) => { if (v3.x * h.side > spec.inner && v3.y < 0.8 && Math.abs(v3.z - h.z) < 0.42) { seen[n].x = Math.max(seen[n].x, v3.x * h.side); seen[n].pts.push([v3.x * h.side, v3.y, v3.z]); } }); }
  });
  const tyre = seen.map((s) => { const q = s.pts.filter((p) => p[0] > s.x - 0.13), y = q.map((p) => p[1]), z = q.map((p) => p[2]), lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b), 9), hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -9); return { x: s.x, y: (lo(y) + hi(y)) / 2, z: (lo(z) + hi(z)) / 2, r: Math.max(hi(y) - lo(y), hi(z) - lo(z)) / 2 }; });
  hubs.forEach((h, i) => h.spin.position.set(0, tyre[i].y, tyre[i].z));
  if (process.env.NODE_ENV !== "production") console.info("tyres", JSON.stringify(tyre.map((q) => Object.values(q).map((n) => +n.toFixed(3)))));
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = (o.geometry as THREE.BufferGeometry).clone();
    // quantised attributes must become plain floats before they can be moved
    for (const name of ["position", "normal"] as const) {
      const a = g.getAttribute(name); if (!a) continue;
      const out = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
      g.setAttribute(name, new THREE.BufferAttribute(out, 3));
    }
    g.deleteAttribute("tangent"); g.deleteAttribute("color");
    g.applyMatrix4(fit.clone().multiply(o.matrixWorld));
    const p = g.getAttribute("position"), index = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i);
    const rest: number[] = [], cut: number[][] = hubs.map(() => []);
    for (let i = 0; i < index.length; i += 3) {
      const tri = [index[i], index[i + 1], index[i + 2]];
      const inWheel = hubs.findIndex((h, n) => tri.every((v) => {
        const dy = p.getY(v) - tyre[n].y, dz = p.getZ(v) - tyre[n].z;
        return p.getX(v) * h.side > spec.inner && dy * dy + dz * dz < (tyre[n].r + 0.012) ** 2;
      }));
      (inWheel < 0 ? rest : cut[inWheel]).push(...tri);
    }
    const material = spec.paint ? paint(o.material as THREE.Material) : polish(o.material as THREE.MeshStandardMaterial);
    const add = (tris: number[], parent: THREE.Object3D, shift?: THREE.Vector3) => {
      if (!tris.length) return;
      const part = g.clone(); part.setIndex(tris);
      if (shift) part.translate(-shift.x, -shift.y, -shift.z);
      const mesh = new THREE.Mesh(part, material); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
    };
    add(rest, body);
    hubs.forEach((h, i) => add(cut[i], h.spin, h.spin.position));
  });
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.03), new THREE.MeshStandardMaterial({ color: "#300", emissive: "#ff1e1e", emissiveIntensity: 0 }));
  brake.position.set(0, 0.4, -LENGTH / 2 + 0.1);
  body.add(brake);
  // at speed the lettering on a tyre smears into a ring, and hard braking makes the discs glow through the wheels
  const discs = new THREE.MeshBasicMaterial({ color: "#000", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const smear = blurTexture(spec.band);
  const wheels = hubs.map((h, i) => {
    const turn = h.side > 0 ? Math.PI / 2 : -Math.PI / 2;
    const blur = new THREE.Mesh(new THREE.RingGeometry(tyre[i].r * 0.5, tyre[i].r * 0.97, 48), new THREE.MeshStandardMaterial({ map: smear, transparent: true, opacity: 0, roughness: 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
    blur.position.set(h.side * (tyre[i].x + 0.004), tyre[i].y, tyre[i].z); blur.rotation.y = turn; root.add(blur);
    const disc = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.165, 40), discs); disc.position.set(h.side * (tyre[i].x - 0.09), tyre[i].y, tyre[i].z); disc.rotation.y = turn; root.add(disc);
    return { spin: h.spin, blur, front: h.front, radius: tyre[i].r };
  });
  return { root, body, wheels, discs, brake };
}

/** A tyre wall smeared by rotation: dark rubber with one soft coloured ring. */
function blurTexture(band: string) {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!, s = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  s.addColorStop(0, "rgba(18,19,21,0)"); s.addColorStop(0.12, "#17181b"); s.addColorStop(0.5, "#191a1d"); s.addColorStop(0.62, band); s.addColorStop(0.74, band); s.addColorStop(0.84, "#191a1d"); s.addColorStop(1, "#101113");
  g.fillStyle = s; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function polish(m: THREE.MeshStandardMaterial) {
  const c = m.clone();
  c.envMapIntensity = 1.25;
  if (c.normalScale) c.normalScale.multiplyScalar(0.8);
  return c;
}

/** The number 44, projected onto the nose. */
function numberTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 160;
  const g = c.getContext("2d")!; g.fillStyle = "#000"; g.fillRect(0, 0, 256, 160);
  g.fillStyle = "#fff"; g.font = "italic 900 150px Archivo, Helvetica, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("44", 122, 88);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

/**
 * Hamilton's colours. The body textures hold bare carbon in red and where paint goes in green
 * (scripts/paint_hamilton.py); the pattern is drawn by position on the car, in metres.
 */
function paint(source: THREE.Material) {
  const from = source as THREE.MeshStandardMaterial;
  if (/rim/.test(from.name)) return new THREE.MeshStandardMaterial({ color: "#1a1e24", roughness: 0.32, metalness: 0.9 });
  if (/tread|tyrewall/.test(from.name)) { const m = from.clone(); m.roughness = 0.88; m.metalness = 0; m.color.setScalar(1.25); return m; }
  if (!/_h_png|35m_png/.test(from.name)) { const m = from.clone(); m.roughness = 0.5; m.metalness = 0.3; m.envMapIntensity = 1.2; return m; }
  const m = new THREE.MeshPhysicalMaterial({ map: from.map, roughness: 0.36, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.35, side: THREE.DoubleSide });
  const digits = numberTexture();
  m.onBeforeCompile = (s) => {
    s.uniforms.digits = { value: digits };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position; vUp = normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vUp; uniform sampler2D digits;\nfloat between(float a, float b, float v) { float e = max(fwidth(v), 0.0015); return smoothstep(a - e, a + e, v) * (1.0 - smoothstep(b - e, b + e, v)); }")
      .replace("#include <map_fragment>", `
      vec4 key = texture2D(map, vMapUv);
      float x = vAt.x, y = vAt.y, z = vAt.z, ax = abs(x);
      vec3 teal = vec3(0.0, 0.40, 0.355), silver = vec3(0.46, 0.50, 0.54), black = vec3(0.007, 0.008, 0.010);
      // one line sweeps up the side from the front suspension to the rear wing, with a thin silver one above it
      float sweep = 0.34 + 0.20 * smoothstep(0.6, -2.0, z);
      float side = step(0.1, ax) * between(-2.3, 1.05, z);
      float line = between(sweep, sweep + 0.05, y) * side, thin = between(sweep + 0.068, sweep + 0.08, y) * side;
      float wing = max(step(2.12, z), step(z, -2.34) * step(0.5, y));
      float nose = between(1.86, 1.885, z) + between(1.905, 1.912, z);
      float spine = between(-0.018, 0.018, x) * step(z, -0.25) * step(0.6, y);
      vec3 coat = mix(black, silver, clamp(thin + nose, 0.0, 1.0));
      coat = mix(coat, teal, clamp(line + wing + spine, 0.0, 1.0));
      // silver flecks thicken towards the back of the engine cover
      vec2 cell = floor(vec2(z, y + x) * 34.0); float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
      vec2 in_ = fract(vec2(z, y + x) * 34.0) - 0.5; float fleck = step(length(in_), 0.30 * r) * step(1.0 - smoothstep(-0.5, -2.1, z) * 0.55, r) * step(sweep + 0.1, y) * (1.0 - wing);
      coat = mix(coat, silver, fleck * 0.8 * (1.0 - smoothstep(0.004, 0.012, fwidth(z) + fwidth(y))));
      float n = 0.0;
      vec2 top = vec2(-x / 0.24 + 0.5, (z - 1.52) / 0.15 + 0.5);
      if (vUp.y > 0.5 && z > 1.3 && abs(top.x - 0.5) < 0.5 && abs(top.y - 0.5) < 0.5) n = max(n, texture2D(digits, vec2(1.0 - top.x, 1.0 - top.y)).r);
      coat = mix(coat, vec3(0.82, 0.86, 0.9), n);
      diffuseColor.rgb *= mix(vec3(key.r) * 1.1, coat, key.g);`);
  };
  return m;
}

export function useCar(code: keyof typeof CARS) {
  const { scene } = useGLTF(CARS[code].url, false, true);
  return useMemo(() => build(scene, CARS[code]), [scene, code]);
}
useGLTF.preload(CARS.VER.url, false, true);
useGLTF.preload(CARS.HAM.url, false, true);
