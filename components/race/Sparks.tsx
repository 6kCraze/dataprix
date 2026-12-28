"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

export interface SparkFeed { emit: { p: THREE.Vector3; d: THREE.Vector3; v: number; n: number }[]; dt: number }
const MAX = 420;

/** Titanium blocks under the floor throwing sparks where the cars bottom out. They run on race time, so slow motion slows them too. */
export function Sparks({ feed }: { feed: RefObject<SparkFeed> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const pool = useMemo(() => ({ next: 0, p: new Float32Array(MAX * 3), v: new Float32Array(MAX * 3), life: new Float32Array(MAX), max: new Float32Array(MAX) }), []), tmp = useMemo(() => ({ o: new THREE.Object3D(), v: new THREE.Vector3(), z: new THREE.Vector3(0, 0, 1), c: new THREE.Color() }), []);
  useFrame(() => {
    const m = mesh.current; if (!m) return; const { emit, dt } = feed.current;
    for (const e of emit) for (let k = 0; k < e.n; k++) {
      const i = (pool.next = (pool.next + 1) % MAX), a = i * 3, keep = e.v * (0.35 + Math.random() * 0.45), out = (Math.random() - 0.5) * 7;
      pool.p.set([e.p.x, e.p.y, e.p.z], a); pool.v.set([e.d.x * keep + e.d.z * out, 0.6 + Math.random() ** 2 * 6.5, e.d.z * keep - e.d.x * out], a); pool.life[i] = pool.max[i] = 0.18 + Math.random() * 0.5;
    }
    emit.length = 0;
    for (let i = 0; i < MAX; i++) {
      const a = i * 3; if (pool.life[i] > 0) { pool.life[i] -= dt; pool.v[a + 1] -= 9.8 * dt; for (let q = 0; q < 3; q++) pool.p[a + q] += pool.v[a + q] * dt; if (pool.p[a + 1] < 0.02) { pool.p[a + 1] = 0.02; pool.v[a + 1] *= -0.45; } }
      const f = Math.max(0, pool.life[i] / (pool.max[i] || 1)); tmp.v.set(pool.v[a], pool.v[a + 1], pool.v[a + 2]); const sp = tmp.v.length();
      tmp.o.position.set(pool.p[a], pool.p[a + 1], pool.p[a + 2]); if (sp > 0.01) tmp.o.quaternion.setFromUnitVectors(tmp.z, tmp.v.divideScalar(sp)); tmp.o.scale.set(f > 0 ? 0.009 + f * 0.009 : 0, f > 0 ? 0.009 + f * 0.009 : 0, f > 0 ? 0.08 + sp * 0.008 : 0); tmp.o.updateMatrix(); m.setMatrixAt(i, tmp.o.matrix); m.setColorAt(i, tmp.c.setRGB(5.5 * f + 0.4, 2.3 * f * f, 0.5 * f ** 4));
    }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, MAX]} frustumCulled={false}><boxGeometry /><meshBasicMaterial toneMapped={false} blending={THREE.AdditiveBlending} transparent depthWrite={false} /></instancedMesh>;
}
