"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mood, SKY, SUN } from "./mood";
import { along, canvasTexture, type Path } from "./world";

const DOME = `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;

/** The sky, and matching reflections for the cars, both driven by the same light setting. */
export function Sky() {
  const mat = useShader({ sun: { value: SUN } }, DOME, `varying vec3 vDir; uniform float night; uniform vec3 sun; ${SKY}
    void main() { vec3 d = normalize(vDir); vec3 c = sky(d, night, sun); vec2 g = floor(vec2(atan(d.x, d.z) * 620.0, d.y * 760.0)); float s = step(0.9991, hash(g)) * smoothstep(0.08, 0.35, d.y) * smoothstep(0.55, 1.0, night); gl_FragColor = vec4(c + s * vec3(0.5, 0.6, 0.8) * hash(g + 3.0), 1.0); }`, { side: THREE.BackSide, depthWrite: false });
  const { gl, scene } = useThree();
  const maps = useRef<THREE.WebGLRenderTarget[]>([]);
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), room = new THREE.Scene(), u = { night: { value: 0 }, sun: { value: SUN } };
    room.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `varying vec3 vDir; uniform float night; uniform vec3 sun; ${SKY} void main() { vec3 d = normalize(vDir); vec3 c = sky(d, night, sun); if (d.y < 0.0) c = mix(vec3(0.05, 0.045, 0.045), vec3(0.010, 0.013, 0.018), night); gl_FragColor = vec4(c, 1.0); }` })));
    // long light strips stand in for the floodlight rows: they draw the bright lines that run along the bodywork
    const strips = [[0, 9, 0, 3, 30, "y"], [9, 5, 0, 26, 1.2, "x"], [-9, 5, 0, 26, 1.2, "x"], [0, 2.4, 13, 22, 1.6, "z"], [0, 2.4, -13, 22, 1.4, "z"]].map(([x, y, z, w, h, axis]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w as number, h as number), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })); m.position.set(x as number, y as number, z as number); m.lookAt(0, axis === "y" ? 0 : 1, 0); room.add(m); return m;
    });
    maps.current = [0, 0.25, 0.5, 0.75, 1].map((n) => { u.night.value = n; strips.forEach((s, i) => (s.material as THREE.MeshBasicMaterial).color.set(["#e6efff", "#dbe7ff", "#dbe7ff", "#ffc48a", "#9cc4ff"][i]).multiplyScalar([1.2 + n * 2.2, 0.9 + n * 1.7, 0.9 + n * 1.7, 0.5 + n * 0.6, 0.3 + n * 0.6][i])); return pm.fromScene(room, 0.015); });
    pm.dispose();
    return () => { scene.environment = null; maps.current.forEach((m) => m.dispose()); };
  }, [gl, scene]);
  useFrame(() => { const m = maps.current[Math.round(mood.night * 4)]; if (m && scene.environment !== m.texture) scene.environment = m.texture; });
  return <mesh frustumCulled={false} renderOrder={-10} material={mat}><sphereGeometry args={[10, 48, 32]} /></mesh>;
}

/** A shader material that knows the time and the light. */
function useShader(extra: Record<string, THREE.IUniform>, vertex: string, fragment: string, options: THREE.ShaderMaterialParameters = {}) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const m = useMemo(() => new THREE.ShaderMaterial({ uniforms: { time: { value: 0 }, night: { value: 0 }, ...extra }, vertexShader: vertex, fragmentShader: fragment, ...options }), [vertex, fragment]);
  useFrame((s) => { m.uniforms.time.value = s.clock.elapsedTime; m.uniforms.night.value = mood.night; });
  return m;
}

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z); return g; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => at(new THREE.BoxGeometry(w, h, d), x, y, z, rx);

/** Grandstands with steps, roof frames and people in the seats. */
export function Stands({ path, length, blocks }: { path: Path; length: number; blocks: number[] }) {
  const W = 72, ROWS = 17, people = useRef<THREE.InstancedMesh>(null), heads = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => blocks.map((s) => { const a = along(path, s, length); return new THREE.Matrix4().makeRotationY(Math.atan2(-a.n.x, -a.n.z)).setPosition(a.p.clone().addScaledVector(a.n, 27)); }), [path, length, blocks]);
  const g = useMemo(() => {
    const concrete: THREE.BufferGeometry[] = [box(W, 3.2, 0.5, 0, 1.6, 0)], steel: THREE.BufferGeometry[] = [];
    for (let r = 0; r < ROWS; r++) concrete.push(box(W, 0.6, 1.02, 0, 3.0 + r * 0.6, -0.5 - r));
    concrete.push(box(W, 13, 0.6, 0, 6.5, -ROWS - 0.6));
    for (let x = -W / 2; x <= W / 2 + 0.1; x += 12) {
      steel.push(box(0.45, 21, 0.45, x, 10.5, -ROWS - 1.2), at(new THREE.BoxGeometry(0.3, 0.55, 23), x, 20.4, -ROWS + 9.6, 0.09), at(new THREE.CylinderGeometry(0.09, 0.09, 13), x, 17.4, -ROWS + 3.8, 1.1));
    }
    for (const z of [-ROWS, -ROWS + 7, -ROWS + 14, -ROWS + 20.6]) steel.push(box(W, 0.25, 0.25, 0, 20.1 - (z + ROWS) * 0.09 + 1.1, z));
    return { concrete: mergeGeometries(concrete)!, steel: mergeGeometries(steel)!, roof: box(W + 3, 0.22, 24, 0, 21.0, -ROWS + 9.8, 0.09), light: box(W, 0.14, 0.3, 0, 19.55, -ROWS + 20.4), fascia: at(new THREE.PlaneGeometry(W, 1.7), 0, 2.25, 0.27) };
  }, []);
  const seats = useMemo(() => {
    let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, m: THREE.Matrix4[] = [], c: THREE.Color[] = [], o = new THREE.Object3D(), tone = ["#d9732c", "#e07b28", "#1f9e93", "#b9c1cb", "#dfe4ea", "#8a94a3", "#283548", "#8d3a34", "#38424f", "#4c5a6d", "#22303f"], hm: THREE.Matrix4[] = [], hc: THREE.Color[] = [], skin = ["#b98362", "#8a5a3e", "#d3a27f", "#5d3b28"], pops: number[] = [];
    for (const b of spots) for (let row = 0; row < ROWS; row++) for (let x = -W / 2 + 0.8; x < W / 2 - 0.4; x += 0.72) {
      if (Math.abs((x + W / 2) % 12) < 1.3 || r() < 0.09) continue;
      const px = x + r() * 0.2, pz = -0.55 - row + r() * 0.15, tall = 0.5 + r() * 0.12 + (r() < 0.16 ? 0.35 : 0);
      o.position.set(px, 3.32 + row * 0.6 + tall / 2, pz); o.scale.set(0.36 + r() * 0.08, tall, 0.24); o.rotation.y = (r() - 0.5) * 0.7; o.updateMatrix(); m.push(b.clone().multiply(o.matrix)); c.push(new THREE.Color(tone[(r() * tone.length) | 0]).multiplyScalar(0.4 + r() * 0.5));
      o.position.set(px, 3.44 + row * 0.6 + tall, pz + 0.02); o.scale.setScalar(0.12); o.updateMatrix(); hm.push(b.clone().multiply(o.matrix)); hc.push(new THREE.Color(r() < 0.3 ? tone[(r() * tone.length) | 0] : skin[(r() * 4) | 0]).multiplyScalar(0.75));
      if (r() < 0.035) { const p = new THREE.Vector3(x, 4.2 + row * 0.6, -0.3 - row).applyMatrix4(b); pops.push(p.x, p.y, p.z); }
    }
    return { m, c, hm, hc, pops: new Float32Array(pops) };
  }, [spots]);
  useLayoutEffect(() => { for (const [mesh, m, c] of [[people.current!, seats.m, seats.c], [heads.current!, seats.hm, seats.hc]] as const) { m.forEach((x, i) => { mesh.setMatrixAt(i, x); mesh.setColorAt(i, c[i]); }); mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; mesh.computeBoundingSphere(); } }, [seats]);
  // one lamp follows the camera to the nearest stand: far cheaper than lighting them all
  const lamp = useRef<THREE.PointLight>(null), under = useMemo(() => spots.map((m) => new THREE.Vector3(0, 16, 1).applyMatrix4(m)), [spots]);
  useFrame(({ camera }) => { if (lamp.current) lamp.current.position.copy(under.reduce((a, b) => (a.distanceToSquared(camera.position) < b.distanceToSquared(camera.position) ? a : b))); });
  const board = useMemo(() => canvasTexture(2048, 48, (c) => { const x0 = ["#0d5f9e", "#e9edf1", "#12857c", "#e9edf1"]; for (let i = 0; i < 8; i++) { c.fillStyle = x0[i % 4]; c.fillRect(i * 256, 0, 256, 48); c.fillStyle = i % 2 ? "#0d1117" : "#ffffff"; c.font = "900 34px 'Sofia Sans Extra Condensed', Archivo, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(["YAS MARINA CIRCUIT", "DATAPRIX", "ABU DHABI 2021", "LAP 58 OF 58"][i % 4], i * 256 + 128, 26); } }), []);
  const pop = useShader({}, `uniform float time; varying float v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); float k = fract(sin(dot(position.xz, vec2(12.9, 78.2))) * 43758.5); v = pow(max(0.0, sin(time * (0.7 + k * 1.3) + k * 60.0)), 90.0); gl_PointSize = min(26.0, 620.0 / -p.z); gl_Position = projectionMatrix * p; }`,
    `varying float v; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.6, 1.7, 2.0), v * smoothstep(0.5, 0.0, d)); }`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  return (
    <>
      {spots.map((m, i) => <group key={i} matrixAutoUpdate={false} matrix={m}>
        <mesh geometry={g.concrete} receiveShadow><meshStandardMaterial color="#59616c" roughness={0.9} /></mesh>
        <mesh geometry={g.steel}><meshStandardMaterial color="#aab3bf" metalness={0.75} roughness={0.42} /></mesh>
        <mesh geometry={g.roof}><meshStandardMaterial color="#d6dbe1" metalness={0.35} roughness={0.55} side={THREE.DoubleSide} /></mesh>
        <mesh geometry={g.light}><meshStandardMaterial color="#fff" emissive="#dfe9ff" emissiveIntensity={2.6} toneMapped={false} /></mesh>
        <mesh geometry={g.fascia}><meshStandardMaterial map={board} emissiveMap={board} emissive="#fff" emissiveIntensity={0.45} roughness={0.5} /></mesh>
      </group>)}
      <instancedMesh ref={people} args={[undefined, undefined, seats.m.length]}><boxGeometry /><meshStandardMaterial roughness={0.95} /></instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, seats.hm.length]}><icosahedronGeometry args={[1, 0]} /><meshStandardMaterial roughness={0.9} /></instancedMesh>
      <pointLight ref={lamp} intensity={620} distance={62} decay={1.7} color="#e3ebff" />
      <points material={pop} frustumCulled={false}><bufferGeometry><bufferAttribute attach="attributes-position" args={[seats.pops, 3]} /></bufferGeometry></points>
    </>
  );
}

/** The pit building across from the stands: lit garages below, glass above. */
export function Pits({ path, length, from, to }: { path: Path; length: number; from: number; to: number }) {
  const m = useMemo(() => { const a = along(path, (from + to) / 2, length); return new THREE.Matrix4().makeRotationY(Math.atan2(a.n.x, a.n.z)).setPosition(a.p.clone().addScaledVector(a.n, -40)); }, [path, length, from, to]);
  const W = to - from;
  const tex = useMemo(() => ({
    garages: canvasTexture(1024, 128, (c) => { c.fillStyle = "#20262e"; c.fillRect(0, 0, 1024, 128); for (let i = 0; i < 8; i++) { const x = i * 128 + 9, g = c.createLinearGradient(0, 24, 0, 128); g.addColorStop(0, "#fff8ea"); g.addColorStop(0.5, "#cfd6de"); g.addColorStop(1, "#7d8894"); c.fillStyle = g; c.fillRect(x, 26, 110, 102); c.fillStyle = ["#0f2a5c", "#0b7f78", "#a11d22", "#d9691b", "#2c4bb0", "#14613a", "#8b2030", "#1c222a"][i]; c.fillRect(x, 26, 110, 15); c.fillStyle = "rgba(18,22,28,.75)"; for (let k = 0; k < 5; k++) c.fillRect(x + 8 + k * 21, 78 + (k % 2) * 6, 12, 50); c.fillStyle = "#e8ecf0"; c.font = "900 17px 'Sofia Sans Extra Condensed', Archivo, sans-serif"; c.fillText(String(i + 1), x + 4, 20); } }),
    end: canvasTexture(512, 410, (c) => { c.fillStyle = "#0d5f9e"; c.fillRect(0, 0, 512, 410); c.fillStyle = "#fff"; c.font = "900 190px 'Sofia Sans Extra Condensed', Archivo, sans-serif"; c.textAlign = "center"; c.fillText("YAS", 256, 176); c.fillText("MARINA", 256, 340); }, false),
    glass: canvasTexture(2048, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#1b2c40"); g.addColorStop(1, "#0c151f"); c.fillStyle = g; c.fillRect(0, 0, 2048, 256);
      for (let f = 0; f < 2; f++) for (let x = 0; x < 2048; x += 128) if (Math.random() < 0.72) { const y = f * 128 + 10, l = c.createLinearGradient(0, y, 0, y + 108); l.addColorStop(0, "rgba(255,226,178,.95)"); l.addColorStop(0.35, "rgba(255,206,146,.5)"); l.addColorStop(1, "rgba(160,120,84,.22)"); c.fillStyle = l; c.fillRect(x, y, 128, 108); c.fillStyle = "rgba(16,20,26,.8)"; for (let k = 0; k < 4; k++) if (Math.random() < 0.6) { const px = x + 10 + k * 30; c.fillRect(px, y + 58, 9, 50); c.beginPath(); c.arc(px + 4.5, y + 52, 5, 0, 7); c.fill(); } }
      c.fillStyle = "#0b1017"; for (let x = 0; x < 2048; x += 32) c.fillRect(x, 0, 2, 256); c.fillStyle = "#dfe4ea"; c.fillRect(0, 118, 2048, 12); c.fillRect(0, 0, 2048, 6);
    }),
  }), []);
  tex.garages.repeat.set(W / 64, 1); tex.glass.repeat.set(W / 72, 1);
  return (
    <group matrixAutoUpdate={false} matrix={m}>
      <mesh position={[0, 9, -9]}><boxGeometry args={[W, 18, 17]} /><meshStandardMaterial color="#c9ced4" roughness={0.7} /></mesh>
      <mesh position={[0, 3.2, -0.42]}><planeGeometry args={[W, 6.4]} /><meshStandardMaterial map={tex.garages} emissiveMap={tex.garages} emissive="#fff" emissiveIntensity={1.05} /></mesh>
      <mesh position={[0, 11.4, -0.42]}><planeGeometry args={[W, 8]} /><meshStandardMaterial map={tex.glass} emissiveMap={tex.glass} emissive="#ffe9cc" emissiveIntensity={0.7} roughness={0.12} metalness={0.55} envMapIntensity={1.6} /></mesh>
      <mesh position={[0, 7, 1.6]}><boxGeometry args={[W + 2, 0.35, 5]} /><meshStandardMaterial color="#eef1f4" roughness={0.5} /></mesh>
      <mesh position={[0, 11, -17.55]} rotation-y={Math.PI}><planeGeometry args={[W, 11]} /><meshStandardMaterial map={tex.glass} emissiveMap={tex.glass} emissive="#ffe9cc" emissiveIntensity={0.6} roughness={0.2} /></mesh>
      {[W / 2 + 0.02, -W / 2 - 0.02].map((x) => <mesh key={x} position={[x, 10.4, -9]} rotation-y={x > 0 ? Math.PI / 2 : -Math.PI / 2}><planeGeometry args={[15, 12]} /><meshStandardMaterial map={tex.end} emissiveMap={tex.end} emissive="#ffffff" emissiveIntensity={0.5} /></mesh>)}
      <mesh position={[0, 18.6, -5]} rotation-x={0.06}><boxGeometry args={[W + 6, 0.4, 27]} /><meshStandardMaterial color="#e4e8ec" roughness={0.45} metalness={0.2} /></mesh>
      <mesh position={[0, 0.03, 9]} rotation-x={-Math.PI / 2}><planeGeometry args={[W + 20, 18]} /><meshStandardMaterial color="#3a4048" roughness={0.8} /></mesh>
      <mesh position={[0, 0.6, 17.6]}><boxGeometry args={[W + 20, 1.2, 0.35]} /><meshStandardMaterial color="#e9edf1" roughness={0.6} /></mesh>
    </group>
  );
}

/** The hotel over the circuit, under its glowing grid shell. */
export function Hotel({ path, length, s }: { path: Path; length: number; s: number }) {
  const { m, lines, knots, panels } = useMemo(() => {
    const a = along(path, s, length), m = new THREE.Matrix4().makeRotationY(Math.atan2(a.d.x, a.d.z)).setPosition(a.p), NU = 74, NV = 26, P = (i: number, j: number) => {
      const u = i / NU, v = j / NV - 0.5, x = (u - 0.5) * 236, wide = 34 + 13 * Math.sin(u * Math.PI) + 5 * Math.sin(u * 9.4), up = 33 + 9 * Math.sin(u * Math.PI * 2 + 0.6) + 5 * Math.sin(u * 13);
      return new THREE.Vector3(x, 9 + Math.max(0, Math.cos(v * 2.75)) * up, v * 2 * wide + 7 * Math.sin(u * 6.3));
    };
    const line: number[] = [], dot: number[] = [], tri: number[] = [];
    for (let i = 0; i < NU; i++) for (let j = 0; j <= NV; j++) { const o = i % 2 ? 0.5 : 0, p = P(i, Math.min(NV, j + o)); dot.push(p.x, p.y, p.z); for (const dj of [-0.5, 0.5]) { const jj = j + o + dj; if (jj < 0 || jj > NV) continue; const q = P(i + 1, jj); line.push(p.x, p.y, p.z, q.x, q.y, q.z); } if (j + o + 0.5 <= NV && j + o - 0.5 >= 0 && i < NU - 1) { const l = P(i + 1, j + o - 0.5), r = P(i + 1, j + o + 0.5), f = P(i + 2, Math.min(NV, j + o)); tri.push(p.x, p.y, p.z, l.x, l.y, l.z, r.x, r.y, r.z, l.x, l.y, l.z, f.x, f.y, f.z, r.x, r.y, r.z); } }
    const g = (v: number[]) => { const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); return b; };
    return { m, lines: g(line), knots: g(dot), panels: g(tri) };
  }, [path, length, s]);
  const led = `uniform float time; uniform float night; varying vec3 vP; vec3 led(vec3 p) { float w = 0.5 + 0.5 * sin(p.x * 0.035 + p.y * 0.05 - time * 0.5); return mix(vec3(0.05, 0.55, 0.95), vec3(0.10, 0.95, 0.78), w); }`, vert = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const skin = useShader({}, vert, `${led} void main() { gl_FragColor = vec4(led(vP) * (0.25 + night * 0.4), 0.10 + night * 0.12); }`, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const frame = useShader({}, vert, `${led} void main() { gl_FragColor = vec4(mix(vec3(0.75, 0.78, 0.82), led(vP) * 1.5, 0.35 + night * 0.65), 0.75); }`, { transparent: true });
  const bulbs = useShader({}, `varying vec3 vP; void main() { vP = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(560.0 / -p.z, 1.5, 11.0); gl_Position = projectionMatrix * p; }`, `${led} void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(led(vP) * 2.2, night * smoothstep(0.5, 0.0, d)); }`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const windows = useMemo(() => canvasTexture(1024, 512, (c) => { c.fillStyle = "#5d6875"; c.fillRect(0, 0, 1024, 512); for (let y = 0; y < 9; y++) { c.fillStyle = "#aab4bf"; c.fillRect(0, y * 57, 1024, 9); for (let x = 0; x < 48; x++) { const lit = Math.random(); c.fillStyle = lit < 0.42 ? ["#ffd9a0", "#fff0d2", "#ffcf8c"][(Math.random() * 3) | 0] : "#141c26"; c.globalAlpha = lit < 0.42 ? 0.55 + Math.random() * 0.45 : 1; c.fillRect(x * 21.4 + 1.5, y * 57 + 13, 18.5, 40); c.globalAlpha = 1; } } }), []);
  return (
    <group matrixAutoUpdate={false} matrix={m}>
      {[-68, 68].map((x) => <mesh key={x} position={[x, 14, 0]}><boxGeometry args={[82, 28, 30]} /><meshStandardMaterial map={windows} emissiveMap={windows} emissive="#ffe2b4" emissiveIntensity={0.55} roughness={0.6} /></mesh>)}
      <mesh position={[0, 15, 0]}><boxGeometry args={[60, 7, 13]} /><meshStandardMaterial color="#e8ecf0" map={windows} emissiveMap={windows} emissive="#ffe2b4" emissiveIntensity={0.7} /></mesh>
      <mesh geometry={panels} material={skin} /><lineSegments geometry={lines} material={frame} /><points geometry={knots} material={bulbs} />
    </group>
  );
}
