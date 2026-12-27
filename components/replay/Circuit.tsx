"use client";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Lap } from "@/lib/types";
import { along, canvasTexture, clearOf, ribbon, toWorld, wall, type Path } from "./world";

const HALF = 7; // half the track width, metres

/** The circuit at night: asphalt, lines, kerbs, painted run-off, barriers, floodlights and the city behind. */
export function Circuit({ lap, path, pools }: { lap: Lap; path: Path; pools: boolean }) {
  const L = lap.meta.track_length_m;
  const g = useMemo(() => {
    const wide = [clearOf(path, 19, 9.5), clearOf(path, -19, 9.5)], rail = [clearOf(path, 21, 11), clearOf(path, -21, 11)], n = path.pts.length;
    // kerbs where the track bends, on both edges
    const bend = path.dir.map((d, i) => { const e = path.dir[(i + 6) % n]; return d.x * e.z - d.z * e.x; });
    const near = (i: number) => { let m = 0; for (let k = -6; k <= 6; k++) m = Math.max(m, Math.abs(bend[(i + k + n) % n])); return m > 0.085; };
    return {
      road: ribbon(path, HALF, -HALF, 0.02, 14),
      lines: [ribbon(path, HALF - 0.15, HALF - 0.4, 0.035, 10), ribbon(path, -HALF + 0.4, -HALF + 0.15, 0.035, 10)],
      kerbs: [ribbon(path, HALF + 1.15, HALF - 0.12, 0.045, 5, near), ribbon(path, -HALF + 0.12, -HALF - 1.15, 0.045, 5, near)],
      runoff: [ribbon(path, 19, HALF, 0.005, 24, wide[0]), ribbon(path, -HALF, -19, 0.005, 24, wide[1])],
      rails: [wall(path, 21, 0, 1.05, 8, rail[0]), wall(path, -21, 0, 1.05, 8, rail[1])],
      fences: [wall(path, 21.4, 1.05, 4.2, 4, rail[0]), wall(path, -21.4, 1.05, 4.2, 4, rail[1])],
      rail,
    };
  }, [path]);

  const tex = useMemo(() => ({
    road: canvasTexture(512, 512, (c) => {
      c.fillStyle = "#24272c"; c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 26000; i++) { const v = 24 + Math.random() * 34; c.fillStyle = `rgba(${v},${v + 1},${v + 4},.55)`; c.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6); }
      for (const x of [150, 205, 306, 362]) { const s = c.createLinearGradient(x - 30, 0, x + 30, 0); s.addColorStop(0, "rgba(6,7,9,0)"); s.addColorStop(0.5, "rgba(6,7,9,.5)"); s.addColorStop(1, "rgba(6,7,9,0)"); c.fillStyle = s; c.fillRect(x - 30, 0, 60, 512); }
    }),
    kerb: canvasTexture(256, 512, (c) => { c.fillStyle = "#d2262c"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#f2f4f7"; c.fillRect(0, 256, 256, 256); }),
    runoff: canvasTexture(256, 256, (c) => {
      c.fillStyle = "#17598c"; c.fillRect(0, 0, 256, 256);
      c.fillStyle = "#2f93c9"; for (let i = -1; i < 5; i++) { c.beginPath(); c.moveTo(0, i * 64); c.lineTo(256, i * 64 + 64); c.lineTo(256, i * 64 + 84); c.lineTo(0, i * 64 + 20); c.fill(); }
      for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(5,10,18,${Math.random() * 0.22})`; c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    }),
    rail: canvasTexture(1024, 128, (c) => {
      const s = c.createLinearGradient(0, 0, 0, 128); s.addColorStop(0, "#5a6472"); s.addColorStop(0.5, "#8a95a5"); s.addColorStop(1, "#3d4552"); c.fillStyle = s; c.fillRect(0, 0, 1024, 128);
      c.fillStyle = "rgba(10,14,20,.55)"; c.fillRect(0, 42, 1024, 5); c.fillRect(0, 84, 1024, 5); for (let x = 0; x < 1024; x += 256) c.fillRect(x, 0, 8, 128);
    }),
    fence: canvasTexture(128, 128, (c) => {
      c.clearRect(0, 0, 128, 128); c.strokeStyle = "rgba(170,185,205,.55)"; c.lineWidth = 1;
      for (let i = -128; i < 256; i += 10) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 128, 128); c.moveTo(i + 128, 0); c.lineTo(i, 128); c.stroke(); }
      c.fillStyle = "rgba(150,165,185,.9)"; c.fillRect(0, 0, 4, 128);
    }),
    windows: canvasTexture(128, 256, (c) => {
      c.fillStyle = "#070a10"; c.fillRect(0, 0, 128, 256);
      for (let y = 6; y < 250; y += 9) for (let x = 5; x < 122; x += 9) if (Math.random() < 0.42) { c.fillStyle = ["#ffd9a0", "#bcd7ff", "#fff1d6"][(Math.random() * 3) | 0]; c.globalAlpha = 0.25 + Math.random() * 0.7; c.fillRect(x, y, 5, 4); }
    }),
    crowd: canvasTexture(2048, 512, (c) => {
      c.fillStyle = "#10141c"; c.fillRect(0, 0, 2048, 512);
      const tone = ["#c96f2a", "#2a9d94", "#aab4c2", "#6f7c90", "#e4e8ee", "#873a3c"];
      for (let y = 8; y < 512; y += 17) for (let x = 0; x < 2048; x += 11) if (x % 340 > 26 && Math.random() < 0.88) {
        const j = x + Math.random() * 4, k = y + Math.random() * 3; c.globalAlpha = 0.45 + Math.random() * 0.5;
        c.fillStyle = tone[(Math.random() * tone.length) | 0]; c.fillRect(j, k + 5, 7, 8); c.fillStyle = "#c79a7a"; c.beginPath(); c.arc(j + 3.5, k + 2.5, 2.6, 0, 7); c.fill();
      }
    }),
  }), []);

  const lights = useMemo(() => {
    const out: { p: THREE.Vector3; n: THREE.Vector3 }[] = [], every = Math.round(46 / path.step);
    for (let i = 0, k = 0; i < path.pts.length; i += every, k++) {
      const side = k % 2 ? 1 : -1, ok = g.rail[side > 0 ? 0 : 1](i) ? side : -side;
      if (!g.rail[ok > 0 ? 0 : 1](i)) continue;
      out.push({ p: path.pts[i].clone().addScaledVector(path.side[i], ok * 23.5), n: path.side[i].clone().multiplyScalar(-ok) });
    }
    return out;
  }, [path, g]);

  const city = useMemo(() => {
    let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: 150 }, () => {
      const a = r() * Math.PI * 2, d = 1250 + r() * 900, h = 30 + r() ** 3 * 260;
      return { x: Math.cos(a) * d * 0.95, z: Math.sin(a) * d * 1.25, h, w: 26 + r() * 46, y: r() * 3 };
    });
  }, []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.05} receiveShadow><planeGeometry args={[9000, 9000]} /><meshStandardMaterial color="#0c1118" roughness={0.95} /></mesh>
      {g.runoff.map((x, i) => <mesh key={i} geometry={x} receiveShadow><meshStandardMaterial map={tex.runoff} roughness={0.75} side={THREE.DoubleSide} /></mesh>)}
      <mesh geometry={g.road} receiveShadow><meshStandardMaterial map={tex.road} roughness={0.62} metalness={0.08} side={THREE.DoubleSide} envMapIntensity={0.55} /></mesh>
      {g.lines.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial color="#e8edf3" roughness={0.6} emissive="#e8edf3" emissiveIntensity={0.12} side={THREE.DoubleSide} /></mesh>)}
      {g.kerbs.map((x, i) => <mesh key={i} geometry={x} receiveShadow><meshStandardMaterial map={tex.kerb} roughness={0.55} side={THREE.DoubleSide} /></mesh>)}
      {g.rails.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial map={tex.rail} roughness={0.45} metalness={0.6} side={THREE.DoubleSide} /></mesh>)}
      {g.fences.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial map={tex.fence} transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} /></mesh>)}
      <Floodlights items={lights} pools={pools} />
      <Boxes items={city} map={tex.windows} />
      <Gantry path={path} length={L} />
      <Stands path={path} length={L} map={tex.crowd} />
      {lap.corners.map((c) => <CornerBoard key={c.n} n={c.n} path={path} s={c.s} length={L} keep={g.rail} />)}
    </group>
  );
}

function Floodlights({ items, pools: lit }: { items: { p: THREE.Vector3; n: THREE.Vector3 }[]; pools: boolean }) {
  const poles = useRef<THREE.InstancedMesh>(null), heads = useRef<THREE.InstancedMesh>(null), pools = useRef<THREE.InstancedMesh>(null);
  const glow = useMemo(() => canvasTexture(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(214,228,255,.55)"); g.addColorStop(0.5, "rgba(190,210,255,.16)"); g.addColorStop(1, "rgba(190,210,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }, false), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach(({ p, n }, i) => {
      o.scale.set(1, 1, 1); o.position.set(p.x, 7.5, p.z); o.rotation.set(0, 0, 0); o.updateMatrix(); poles.current!.setMatrixAt(i, o.matrix);
      o.position.set(p.x + n.x * 1.2, 15, p.z + n.z * 1.2); o.rotation.set(0, Math.atan2(n.x, n.z), 0); o.rotateX(0.5); o.updateMatrix(); heads.current!.setMatrixAt(i, o.matrix);
      o.rotation.set(-Math.PI / 2, 0, 0); o.position.set(p.x + n.x * 22, 0.06, p.z + n.z * 22); o.updateMatrix(); pools.current!.setMatrixAt(i, o.matrix);
    });
    [poles, heads, pools].forEach((r) => { r.current!.instanceMatrix.needsUpdate = true; r.current!.computeBoundingSphere(); });
  }, [items]);
  return (
    <>
      <instancedMesh ref={poles} args={[undefined, undefined, items.length]}><cylinderGeometry args={[0.12, 0.2, 15, 8]} /><meshStandardMaterial color="#39424f" metalness={0.7} roughness={0.4} /></instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, items.length]}><boxGeometry args={[3.4, 0.9, 0.25]} /><meshStandardMaterial color="#dfe9ff" emissive="#dce8ff" emissiveIntensity={3.2} toneMapped={false} /></instancedMesh>
      <instancedMesh ref={pools} visible={lit} args={[undefined, undefined, items.length]} renderOrder={2}><planeGeometry args={[52, 52]} /><meshBasicMaterial map={glow} transparent opacity={0.38} blending={THREE.AdditiveBlending} depthWrite={false} /></instancedMesh>
    </>
  );
}

function Boxes({ items, map }: { items: { x: number; z: number; h: number; w: number; y: number }[]; map: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach((b, i) => { o.position.set(b.x, b.h / 2, b.z); o.scale.set(b.w, b.h, b.w); o.rotation.y = b.y; o.updateMatrix(); ref.current!.setMatrixAt(i, o.matrix); });
    ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[undefined, undefined, items.length]}><boxGeometry /><meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.9} roughness={0.9} /></instancedMesh>;
}

function Gantry({ path, length }: { path: Path; length: number }) {
  const { p, d } = useMemo(() => along(path, 0, length), [path, length]);
  const board = useMemo(() => canvasTexture(1024, 96, (c) => {
    c.fillStyle = "#0a0e14"; c.fillRect(0, 0, 1024, 96); c.fillStyle = "#eef2f7"; c.font = "800 62px Archivo, Helvetica, sans-serif"; c.textBaseline = "middle"; c.textAlign = "center"; c.fillText("LAP 58 OF 58", 512, 52);
    for (const x of [40, 90, 140, 884, 934, 984]) { c.fillStyle = "#f2c230"; c.beginPath(); c.arc(x, 48, 16, 0, 7); c.fill(); }
  }, false), []);
  const line = useMemo(() => canvasTexture(280, 24, (c) => { for (let x = 0; x < 28; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? "#eef2f7" : "#111418"; c.fillRect(x * 10, y * 12, 10, 12); } }, false), []);
  const turn = Math.atan2(d.x, d.z);
  return (
    <group position={p} rotation-y={turn}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.05}><planeGeometry args={[HALF * 2, 1.2]} /><meshStandardMaterial map={line} roughness={0.6} /></mesh>
      {[10.5, -10.5].map((x) => <mesh key={x} position={[x, 4, 0]}><boxGeometry args={[0.6, 8, 0.6]} /><meshStandardMaterial color="#2b333f" metalness={0.7} roughness={0.35} /></mesh>)}
      <mesh position={[0, 8.2, 0]}><boxGeometry args={[21.6, 0.5, 0.9]} /><meshStandardMaterial color="#2b333f" metalness={0.7} roughness={0.35} /></mesh>
      {[0.5, -0.5].map((z) => <mesh key={z} position={[0, 7, z]} rotation-y={z > 0 ? 0 : Math.PI}><planeGeometry args={[19.5, 1.83]} /><meshStandardMaterial map={board} emissiveMap={board} emissive="#ffffff" emissiveIntensity={0.9} /></mesh>)}
    </group>
  );
}

function Stands({ path, length, map }: { path: Path; length: number; map: THREE.Texture }) {
  const blocks = useMemo(() => [-250, -170, -90, 70, 150].map((s) => along(path, s, length)), [path, length]);
  return <>{blocks.map(({ p, d, n }, i) => (
    <group key={i} position={p.clone().addScaledVector(n, 42)} rotation-y={Math.atan2(-n.x, -n.z)}>
      <mesh position={[0, 6.5, 0]} rotation-x={-0.95}><planeGeometry args={[70, 20]} /><meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.28} roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 15.4, -4]} rotation-x={0.08}><boxGeometry args={[72, 0.4, 20]} /><meshStandardMaterial color="#1d2430" metalness={0.5} roughness={0.5} /></mesh>
      <mesh position={[0, 15.1, 5.6]}><boxGeometry args={[70, 0.16, 0.2]} /><meshStandardMaterial emissive="#cfe0ff" emissiveIntensity={2.4} toneMapped={false} /></mesh>
    </group>
  ))}</>;
}

function CornerBoard({ n, path, s, length, keep }: { n: number; path: Path; s: number; length: number; keep: ((i: number) => boolean)[] }) {
  const at = useMemo(() => {
    const a = along(path, s - 60, length), i = Math.floor((((s - 60) / length + 1) % 1) * path.pts.length), side = keep[0](i) ? 1 : keep[1](i) ? -1 : 0;
    return side ? { ...a, p: a.p.clone().addScaledVector(a.n, side * 17) } : null;
  }, [path, s, length, keep]);
  const map = useMemo(() => canvasTexture(128, 128, (c) => { c.fillStyle = "#eef2f7"; c.fillRect(0, 0, 128, 128); c.fillStyle = "#0a0d12"; c.font = "800 84px Archivo, Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(n), 64, 70); }, false), [n]);
  if (!at) return null;
  return (
    <group position={at.p} rotation-y={Math.atan2(-at.d.x, -at.d.z)}>
      <mesh position-y={0.9}><boxGeometry args={[0.08, 1.8, 0.08]} /><meshStandardMaterial color="#39424f" /></mesh>
      <mesh position={[0, 2.1, 0]}><planeGeometry args={[1.5, 1.5]} /><meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.35} side={THREE.DoubleSide} /></mesh>
    </group>
  );
}
