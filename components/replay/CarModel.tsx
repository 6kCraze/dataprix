"use client";
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";

/**
 * Where each model's wheels are, in metres, once it is scaled to 5.6 m long, centred and stood on the ground.
 * To swap a car, replace public/models/<code>.glb and update its line here.
 */
const CARS = {
  VER: { url: "/models/ver.glb", front: 1.6, rear: -2.05, radius: 0.37, inner: 0.62, paint: false },
HAM: { url: "/models/ham.glb", front: 1.59, rear: -2.05, radius: 0.335, inner: 0.58, paint: true },
} as const;
const LENGTH = 5.6;

export interface CarParts { root: THREE.Group; wheels: { spin: THREE.Group; front: boolean; radius: number }[]; brake: THREE.Mesh }

/** Cut the wheels out of whatever meshes the model has, so they can turn. */
function build(scene: THREE.Object3D, spec: (typeof CARS)[keyof typeof CARS]): CarParts {
  const source = scene.clone(true);
  source.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(source), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = LENGTH / size.z;
  const fit = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  const root = new THREE.Group();
  const hubs = [spec.front, spec.rear].flatMap((z) => [1, -1].map((side) => ({ z, side, spin: new THREE.Group(), front: z === spec.front })));
  hubs.forEach((h) => { h.spin.position.set(0, spec.radius * 0.95, h.z); root.add(h.spin); });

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
    const body: number[] = [], cut: number[][] = hubs.map(() => []);
    for (let i = 0; i < index.length; i += 3) {
      const tri = [index[i], index[i + 1], index[i + 2]];
      const inWheel = hubs.findIndex((h) => tri.every((v) => {
        const dy = p.getY(v) - spec.radius * 0.95, dz = p.getZ(v) - h.z;
        return p.getX(v) * h.side > spec.inner && dy * dy + dz * dz < (spec.radius * 1.06) ** 2;
      }));
      (inWheel < 0 ? body : cut[inWheel]).push(...tri);
    }
    const material = spec.paint ? paint(o.material as THREE.Material) : polish(o.material as THREE.MeshStandardMaterial);
    const add = (tris: number[], parent: THREE.Object3D, shift?: THREE.Vector3) => {
      if (!tris.length) return;
      const part = g.clone(); part.setIndex(tris);
      if (shift) part.translate(-shift.x, -shift.y, -shift.z);
      const mesh = new THREE.Mesh(part, material); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
    };
    add(body, root);
    hubs.forEach((h, i) => add(cut[i], h.spin, h.spin.position));
  });
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.03), new THREE.MeshStandardMaterial({ color: "#300", emissive: "#ff1e1e", emissiveIntensity: 0 }));
  brake.position.set(0, 0.4, -LENGTH / 2 + 0.1);
  root.add(brake);
  return { root, wheels: hubs.map((h) => ({ spin: h.spin, front: h.front, radius: spec.radius })), brake };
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
