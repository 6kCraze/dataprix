"use client";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Lap } from "@/lib/types";
import { mood } from "./mood";
import { Hotel, Pits, Stands } from "./Venue";
import { along, canvasTexture, clearOf, ribbon, wall, type Path } from "./world";

const HALF = 7; // half the track width, metres

const STANDS = [-262, -184, -106, -28, 50, 128, 206], STANDS_FAR = [1330, 3560]; // spots checked to be clear of every other part of the track

/** The circuit: asphalt, lines, kerbs, painted run-off, barriers, floodlights and the city behind. */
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
      rails: [wall(path, 21, 0, 1.05, 18, rail[0]), wall(path, -21, 0, 1.05, -18, rail[1])],
      fences: [wall(path, 21.4, 1.05, 4.2, 4, rail[0]), wall(path, -21.4, 1.05, 4.2, 4, rail[1])],
      rail,
    };
  }, [path]);

  const tex = useMemo(() => ({
    road: canvasTexture(1024, 1024, (c) => {
      c.fillStyle = "#2b2e33"; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 90000; i++) { const v = 22 + Math.random() * 60; c.fillStyle = `rgba(${v},${v + 1},${v + 4},.5)`; const z = 1 + Math.random() * 1.8; c.fillRect(Math.random() * 1024, Math.random() * 1024, z, z); }
      for (const [x, w, a] of [[300, 74, 0.5], [402, 74, 0.5], [622, 80, 0.55], [728, 80, 0.55], [512, 420, 0.22]]) { const s = c.createLinearGradient(x - w, 0, x + w, 0); s.addColorStop(0, "rgba(7,8,10,0)"); s.addColorStop(0.5, `rgba(7,8,10,${a})`); s.addColorStop(1, "rgba(7,8,10,0)"); c.fillStyle = s; c.fillRect(x - w, 0, w * 2, 1024); }
      c.strokeStyle = "rgba(10,11,13,.5)"; c.lineWidth = 2; c.beginPath(); c.moveTo(512, 0); c.lineTo(512, 1024); c.stroke();
    }),
    rough: canvasTexture(512, 512, (c) => { c.fillStyle = "#b0b0b0"; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 40000; i++) { const v = 90 + Math.random() * 165; c.fillStyle = `rgba(${v},${v},${v},.5)`; c.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6); } for (const x of [150, 200, 312, 364]) { const s = c.createLinearGradient(x - 40, 0, x + 40, 0); s.addColorStop(0, "rgba(70,70,70,0)"); s.addColorStop(0.5, "rgba(70,70,70,.75)"); s.addColorStop(1, "rgba(70,70,70,0)"); c.fillStyle = s; c.fillRect(x - 40, 0, 80, 512); } }),
    skid: canvasTexture(256, 1024, (c) => { c.clearRect(0, 0, 256, 1024); for (let i = 0; i < 9; i++) { const x = 30 + Math.random() * 180, y = Math.random() * 300, l = 380 + Math.random() * 520, w = 4 + Math.random() * 5; for (const o of [0, 26]) { const g = c.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, "rgba(4,4,5,0)"); g.addColorStop(0.3, "rgba(4,4,5,.62)"); g.addColorStop(1, "rgba(4,4,5,0)"); c.fillStyle = g; c.fillRect(x + o, y, w, l); } } }, false),
    kerb: canvasTexture(256, 512, (c) => { c.fillStyle = "#d2262c"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#f2f4f7"; c.fillRect(0, 256, 256, 256); }),
    runoff: canvasTexture(256, 256, (c) => {
      c.fillStyle = "#17598c"; c.fillRect(0, 0, 256, 256);
      c.fillStyle = "#2f93c9"; for (let i = -1; i < 5; i++) { c.beginPath(); c.moveTo(0, i * 64); c.lineTo(256, i * 64 + 64); c.lineTo(256, i * 64 + 84); c.lineTo(0, i * 64 + 20); c.fill(); }
      for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(5,10,18,${Math.random() * 0.22})`; c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    }),
    rail: canvasTexture(2048, 128, (c) => {
      const words = ["YAS MARINA CIRCUIT", "DATAPRIX", "ABU DHABI", "137 RACES"], back = ["#0d5f9e", "#eef1f4", "#0f8a82", "#eef1f4"];
      for (let i = 0; i < 4; i++) { c.fillStyle = back[i]; c.fillRect(i * 512, 0, 512, 128); c.fillStyle = i % 2 ? "#10151c" : "#ffffff"; c.font = "900 92px 'Sofia Sans Extra Condensed', Archivo, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(words[i], i * 512 + 256, 68); }
      c.fillStyle = "rgba(10,14,20,.28)"; c.fillRect(0, 0, 2048, 5); c.fillRect(0, 120, 2048, 8); for (let x = 0; x < 2048; x += 512) c.fillRect(x, 0, 5, 128);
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

  const ground = useRef<THREE.MeshStandardMaterial>(null), day = useMemo(() => [new THREE.Color("#54483f"), new THREE.Color("#0c1118")], []);
  useFrame(() => { ground.current?.color.copy(day[0]).lerp(day[1], mood.night); });

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.05} receiveShadow><planeGeometry args={[9000, 9000]} /><meshStandardMaterial ref={ground} color="#0c1118" roughness={0.95} /></mesh>
      {g.runoff.map((x, i) => <mesh key={i} geometry={x} receiveShadow><meshStandardMaterial map={tex.runoff} roughness={0.75} side={THREE.DoubleSide} /></mesh>)}
      <mesh geometry={g.road} receiveShadow><meshPhysicalMaterial map={tex.road} roughnessMap={tex.rough} roughness={1} metalness={0} specularIntensity={0.32} side={THREE.DoubleSide} envMapIntensity={0.7} /></mesh>
      {g.lines.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial color="#e8edf3" roughness={0.6} emissive="#e8edf3" emissiveIntensity={0.12} side={THREE.DoubleSide} /></mesh>)}
      {g.kerbs.map((x, i) => <mesh key={i} geometry={x} receiveShadow><meshStandardMaterial map={tex.kerb} roughness={0.55} side={THREE.DoubleSide} /></mesh>)}
      {g.rails.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial map={tex.rail} roughness={0.55} metalness={0.05} side={THREE.DoubleSide} /></mesh>)}
      {g.fences.map((x, i) => <mesh key={i} geometry={x}><meshStandardMaterial map={tex.fence} transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} /></mesh>)}
      <Floodlights items={lights} pools={pools} />
      <Boxes items={city} map={tex.windows} />
      <Gantry path={path} length={L} />
      <GridSlots path={path} length={L} />
      {SKIDS.map(([s, o, l]) => <Decal key={s} path={path} length={L} s={s} offset={o} long={l} map={tex.skid} />)}
      <group visible={pools}>
        <Stands path={path} length={L} blocks={STANDS} /><Stands path={path} length={L} blocks={STANDS_FAR} />
      <Pits path={path} length={L} from={-138} to={210} />
      <Hotel path={path} length={L} s={HOTEL} />
      <LightPanels path={path} length={L} />
      </group>
      {lap.corners.map((c) => <CornerBoard key={c.n} n={c.n} path={path} s={c.s} length={L} keep={g.rail} />)}
    </group>
  );
}

function Floodlights({ items, pools: lit }: { items: { p: THREE.Vector3; n: THREE.Vector3 }[]; pools: boolean }) {
  const poles = useRef<THREE.InstancedMesh>(null), heads = useRef<THREE.InstancedMesh>(null), pools = useRef<THREE.InstancedMesh>(null), wash = useRef<THREE.MeshBasicMaterial>(null), lamp = useRef<THREE.MeshStandardMaterial>(null), H = 19;
  const glow = useMemo(() => canvasTexture(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(214,228,255,.55)"); g.addColorStop(0.5, "rgba(190,210,255,.16)"); g.addColorStop(1, "rgba(190,210,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }, false), []);
  const glare = useMemo(() => new Float32Array(items.flatMap(({ p, n }) => [p.x + n.x * 1.6, H + 0.2, p.z + n.z * 1.6])), [items]);
  const flare = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { night: { value: 0 } }, vertexShader: `varying float far; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); far = -p.z; gl_PointSize = clamp(5200.0 / far, 10.0, 150.0); gl_Position = projectionMatrix * p; }`, fragmentShader: `uniform float night; varying float far; void main() { vec2 q = gl_PointCoord - 0.5; float d = length(q), core = exp(-d * 15.0), streak = exp(-abs(q.y) * 70.0) * exp(-abs(q.x) * 7.0) * 0.6; gl_FragColor = vec4(vec3(0.78, 0.88, 1.15) * (core * 0.8 + streak) * (0.35 + night * 0.75) * smoothstep(0.5, 0.3, d) * smoothstep(1500.0, 200.0, far), 1.0); }` }), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach(({ p, n }, i) => {
      o.scale.set(1, 1, 1); o.position.set(p.x, H / 2, p.z); o.rotation.set(0, 0, 0); o.updateMatrix(); poles.current!.setMatrixAt(i, o.matrix);
      for (let k = 0; k < 6; k++) { const row = k < 3 ? 0 : 1, x = ((k % 3) - 1) * 1.35; o.position.set(p.x + n.x * 1.2 - n.z * x, H - 0.4 + row * 1.05, p.z + n.z * 1.2 + n.x * x); o.rotation.set(0, Math.atan2(n.x, n.z), 0); o.rotateX(0.62); o.updateMatrix(); heads.current!.setMatrixAt(i * 6 + k, o.matrix); }
      o.rotation.set(-Math.PI / 2, 0, 0); o.position.set(p.x + n.x * 22, 0.06, p.z + n.z * 22); o.updateMatrix(); pools.current!.setMatrixAt(i, o.matrix);
    });
    [poles, heads, pools].forEach((r) => { r.current!.instanceMatrix.needsUpdate = true; r.current!.computeBoundingSphere(); });
  }, [items]);
  useFrame(() => { flare.uniforms.night.value = mood.night; if (wash.current) wash.current.opacity = 0.1 + mood.night * 0.3; if (lamp.current) lamp.current.emissiveIntensity = 2.2 + mood.night * 2.4; });
  return (
    <>
      <instancedMesh ref={poles} args={[undefined, undefined, items.length]}><cylinderGeometry args={[0.13, 0.26, H, 10]} /><meshStandardMaterial color="#7e8894" metalness={0.7} roughness={0.4} /></instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, items.length * 6]}><boxGeometry args={[1.15, 0.8, 0.22]} /><meshStandardMaterial ref={lamp} color="#dfe9ff" emissive="#dce8ff" emissiveIntensity={3.2} toneMapped={false} /></instancedMesh>
      <instancedMesh ref={pools} visible={lit} args={[undefined, undefined, items.length]} renderOrder={2}><planeGeometry args={[56, 56]} /><meshBasicMaterial ref={wash} map={glow} transparent opacity={0.38} blending={THREE.AdditiveBlending} depthWrite={false} /></instancedMesh>
      <points visible={lit} material={flare} frustumCulled={false}><bufferGeometry><bufferAttribute attach="attributes-position" args={[glare, 3]} /></bufferGeometry></points>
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

const SKIDS: [number, number, number][] = [[372, 0.6, 62], [1392, 0.9, 74], [2640, -0.8, 66], [3662, 0.4, 60], [-60, 0, 90]];
export const HOTEL = 4650;

function Decal({ path, length, s, offset, long, map }: { path: Path; length: number; s: number; offset: number; long: number; map: THREE.Texture }) {
  const { p, d, n } = useMemo(() => along(path, s, length), [path, length, s]);
  return <mesh position={p.clone().addScaledVector(n, offset).setY(0.03)} quaternion={new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.atan2(d.x, d.z), 0, "YXZ"))} renderOrder={1}><planeGeometry args={[9, long]} /><meshBasicMaterial map={map} transparent opacity={0.8} depthWrite={false} polygonOffset polygonOffsetFactor={-2} /></mesh>;
}

/** Painted starting boxes, two by two, eight metres apart. */
function GridSlots({ path, length }: { path: Path; length: number }) {
  const ref = useRef<THREE.InstancedMesh>(null), items = useMemo(() => Array.from({ length: 20 }, (_, i) => ({ s: -8 - i * 8, side: i % 2 ? 1 : -1 })), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(); let k = 0;
    for (const { s, side } of items) { const a = along(path, s, length), turn = Math.atan2(a.d.x, a.d.z); for (const [x, z, w, l] of [[0, 0, 2.6, 0.18], [-1.3, -0.7, 0.14, 1.5], [1.3, -0.7, 0.14, 1.5]]) { o.position.copy(a.p).addScaledVector(a.n, side * 3.3 + x).addScaledVector(a.d, z).setY(0.042); o.rotation.set(0, turn, 0); o.scale.set(w, 1, l); o.updateMatrix(); ref.current!.setMatrixAt(k++, o.matrix); } }
    ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere();
  }, [items, path, length]);
  return <instancedMesh ref={ref} args={[undefined, undefined, 60]} receiveShadow><boxGeometry args={[1, 0.004, 1]} /><meshStandardMaterial color="#eef1f4" roughness={0.6} /></instancedMesh>;
}

/** Trackside light panels. They flash yellow while the safety car is out. */
export const signal = { yellow: 0 };
function LightPanels({ path, length }: { path: Path; length: number }) {
  const mats = useRef<THREE.MeshBasicMaterial[]>([]), spots = useMemo(() => [-96, -38, 60, 300, 1340, 2560, 3600].map((s) => along(path, s, length)), [path, length]);
  const dots = useMemo(() => canvasTexture(256, 160, (c) => { c.fillStyle = "#07090c"; c.fillRect(0, 0, 256, 160); c.fillStyle = "#fff"; for (let y = 0; y < 14; y++) for (let x = 0; x < 23; x++) { c.beginPath(); c.arc(10 + x * 10.8, 10 + y * 10.8, 3.6, 0, 7); c.fill(); } }, false), []);
  const word = useMemo(() => canvasTexture(256, 160, (c) => { c.fillStyle = "#07090c"; c.fillRect(0, 0, 256, 160); c.fillStyle = "#fff"; c.font = "900 170px 'Sofia Sans Extra Condensed', Archivo, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SC", 128, 92); }, false), []);
  useFrame((st) => { const beat = Math.sin(st.clock.elapsedTime * 7) > 0; mats.current.forEach((m, i) => { const on = signal.yellow > 0.02, showing = i % 2 ? !beat : beat; m.color.set(on ? "#ffd400" : "#1fd17a").multiplyScalar(on ? (showing ? 2.4 : 0.12) : 0.85); m.map = on && i % 2 ? word : dots; }); });
  return <>{spots.map(({ p, d, n }, i) => (
    <group key={i} position={p.clone().addScaledVector(n, i % 2 ? 11.6 : -11.6)} rotation-y={Math.atan2(-d.x, -d.z) + (i % 2 ? -0.22 : 0.22)}>
      <mesh position-y={1.3}><boxGeometry args={[0.16, 2.6, 0.16]} /><meshStandardMaterial color="#59626e" metalness={0.6} roughness={0.4} /></mesh>
      {[0, Math.PI].map((r) => <group key={r} rotation-y={r}><mesh position={[0, 3.2, 0.08]}><boxGeometry args={[2.1, 1.4, 0.16]} /><meshStandardMaterial color="#12161c" roughness={0.5} /></mesh><mesh position={[0, 3.2, 0.17]}><planeGeometry args={[1.95, 1.24]} /><meshBasicMaterial ref={(m) => { if (m && !mats.current.includes(m)) mats.current.push(m); }} map={dots} toneMapped={false} /></mesh></group>)}
    </group>))}</>;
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
