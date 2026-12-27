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
  HAM: { url: "/models/ham.glb", front: 1.54, rear: -2.157, radius: 0.41, inner: 0.6, paint: true },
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

const PARTS: Record<string, { color: string; rough: number; metal: number; body?: boolean }> = {
  material_1: { color: "#101215", rough: 0.92, metal: 0 }, // tyres
  material_0: { color: "#1b1f25", rough: 0.35, metal: 0.85 }, material_4: { color: "#1b1f25", rough: 0.35, metal: 0.85 }, // rims
  material_9: { color: "#00a19b", rough: 0.4, metal: 0.3 },
};

/** Black, silver and teal paint for the stand-in car, drawn by position on the body. */
function paint(source: THREE.Material) {
  const part = PARTS[source.name];
  if (part) return new THREE.MeshStandardMaterial({ color: part.color, roughness: part.rough, metalness: part.metal, side: THREE.DoubleSide });
  const m = new THREE.MeshPhysicalMaterial({ color: "#0b0d10", roughness: 0.34, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide, envMapIntensity: 1.3 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <color_fragment>", `#include <color_fragment>
      vec3 teal = vec3(0.0, 0.42, 0.37), silver = vec3(0.50, 0.54, 0.58);
      float e = 0.012, y = vAt.y, z = vAt.z, x = abs(vAt.x);
      float swoosh = 0.30 + 0.16 * smoothstep(1.6, -2.4, z) ;
      float band = smoothstep(swoosh - e, swoosh, y) * (1.0 - smoothstep(swoosh + 0.055, swoosh + 0.055 + e, y)) * step(z, 1.5) * step(0.16, x);
      float thin = smoothstep(swoosh + 0.085 - e, swoosh + 0.085, y) * (1.0 - smoothstep(swoosh + 0.1, swoosh + 0.1 + e, y)) * step(z, 1.5) * step(0.16, x);
      float nose = smoothstep(1.95, 2.0, z) * step(0.2, y);
      float fin = smoothstep(0.86, 0.87, y - 0.05 * z) * step(z, -0.2) * step(x, 0.3);
      float wing = step(z, -2.35) * step(0.62, y) * step(0.40, x);
      float front = step(2.05, z) * step(0.66, x);
      diffuseColor.rgb = mix(diffuseColor.rgb, silver, max(nose, thin * 0.9));
      diffuseColor.rgb = mix(diffuseColor.rgb, teal, clamp(band + fin + wing + front, 0.0, 1.0));`);
  };
  return m;
}

export function useCar(code: keyof typeof CARS) {
  const { scene } = useGLTF(CARS[code].url, false, true);
  return useMemo(() => build(scene, CARS[code]), [scene, code]);
}
useGLTF.preload(CARS.VER.url, false, true);
useGLTF.preload(CARS.HAM.url, false, true);
