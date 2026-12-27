"use client";
import { Environment, Lightformer, Stars } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { LEVEL, lookup, sample, timeAt, type Clock } from "@/lib/replay";
import type { Code, Lap } from "@/lib/types";
import { useCar } from "./CarModel";
import { Circuit } from "./Circuit";
import { along, buildPath, type Path } from "./world";

export type View = "director" | "follow" | "side" | "map";
const LANE: Record<Code, number> = { VER: 1.9, HAM: -1.9 }; // the data has one line for both cars; this keeps them apart

export type Tags = Record<Code, RefObject<HTMLDivElement | null>>;
interface Props { lap: Lap; clock: Clock; view: View; intro: boolean; tags: Tags }

export default function Scene({ active, ...race }: Props & { active: boolean }) {
  const { lap, view, intro } = race;
  const path = useMemo(() => buildPath(lap), [lap]);
  return (
    <Canvas shadows dpr={[1, 1.6]} frameloop={active ? "always" : "never"} gl={{ antialias: false, powerPreference: "high-performance" }}
      camera={{ fov: 38, near: 0.3, far: 6000, position: [20, 4, 20] }} aria-hidden>
      <color attach="background" args={["#080b12"]} />
      <fog attach="fog" args={["#0a0f19", 260, 2600]} />
      <hemisphereLight args={["#b4cbf5", "#141a26", 1.5]} />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#05070b"]} />
        <Lightformer form="rect" intensity={3.2} color="#e6efff" position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={[3, 30, 1]} />
        <Lightformer form="rect" intensity={2.4} color="#dbe7ff" position={[9, 5, 0]} rotation-y={-Math.PI / 2} scale={[26, 1.2, 1]} />
        <Lightformer form="rect" intensity={2.4} color="#dbe7ff" position={[-9, 5, 0]} rotation-y={Math.PI / 2} scale={[26, 1.2, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#ffb46b" position={[0, 1.6, -12]} scale={[24, 1.4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#6fb6ff" position={[0, 2, 12]} rotation-y={Math.PI} scale={[24, 2, 1]} />
      </Environment>
      <Stars radius={2400} depth={300} count={1600} factor={14} saturation={0} fade speed={0} />
      <Circuit lap={lap} path={path} pools={view !== "map" || intro} />
      {view === "map" && !intro && <GapBand lap={lap} clock={race.clock} path={path} />}
      <Suspense fallback={null}><Race {...race} path={path} /></Suspense>
      <EffectComposer multisampling={4}>
        <Bloom luminanceThreshold={1.1} luminanceSmoothing={0.2} intensity={0.65} mipmapBlur radius={0.72} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette offset={0.3} darkness={0.5} />
      </EffectComposer>
    </Canvas>
  );
}

function Race({ lap, clock, path, view, intro, tags }: Props & { path: Path }) {
  const cars = { VER: useCar("VER"), HAM: useCar("HAM") };
  const sun = useRef<THREE.DirectionalLight>(null);
  const key = useRef<THREE.SpotLight>(null);
  const L = lap.meta.track_length_m;
  const state = useRef({ look: new THREE.Vector3(), jumps: -1, shot: "", lastS: { VER: 0, HAM: 0 } as Record<Code, number>, spin: { VER: 0, HAM: 0 } as Record<Code, number>, age: 0 });
  const shots = useMemo(() => directorShots(lap, path), [lap, path]);
  const { camera, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;

  useEffect(() => { state.current.jumps = -1; }, [view, intro]);

  useFrame((_, dt) => {
    const st = state.current, t = clock.t, at = {} as Record<Code, ReturnType<typeof along>>;
    st.age += dt;
    for (const code of ["VER", "HAM"] as Code[]) {
      const car = lap.drivers[code], s = intro ? (code === "HAM" ? -4 : -15) : sample(car, "s", t), a = (at[code] = along(path, s, L)), m = cars[code];
      a.p.addScaledVector(a.n, LANE[code]);
      m.root.position.copy(a.p);
      m.root.rotation.y = Math.atan2(a.d.x, a.d.z);
      const moved = s - st.lastS[code]; st.lastS[code] = s;
      if (Math.abs(moved) < 30) st.spin[code] += moved;
      const ahead = along(path, s + 9, L).d, steer = Math.max(-0.32, Math.min(0.32, (a.d.z * ahead.x - a.d.x * ahead.z) * 1.1));
      m.wheels.forEach((w) => w.spin.rotation.set(st.spin[code] / w.radius, w.front ? steer : 0, 0, "YXZ"));
      (m.brake.material as THREE.MeshStandardMaterial).emissiveIntensity = !intro && sample(car, "brake", t) > 0 ? 7 : 0.6;
    }
    const mid = at.VER.p.clone().lerp(at.HAM.p, 0.5), apart = at.VER.p.distanceTo(at.HAM.p);
    const lead = lap.drivers.VER.s[0] !== undefined && sample(lap.drivers.VER, "s", t) > sample(lap.drivers.HAM, "s", t) ? "VER" : "HAM";
    const back = lead === "VER" ? "HAM" : "VER";
    if (sun.current) { sun.current.position.set(mid.x + 14, 34, mid.z + 10); sun.current.target.position.copy(mid); sun.current.target.updateMatrixWorld(); }
    if (key.current) { const a = at[back]; key.current.position.copy(mid).addScaledVector(a.n, -12).addScaledVector(a.d, 7).setY(9); key.current.target.position.copy(mid); key.current.target.updateMatrixWorld(); }

    const pos = new THREE.Vector3(), look = new THREE.Vector3(); let fov = 38, glide = 6, shot = view as string;
    const narrow = size.width < size.height;
    const follow = () => {
      const b = at[back];
      pos.copy(b.p).addScaledVector(b.d, narrow ? -13 : -9.5).addScaledVector(b.n, -LANE[back] * (narrow ? 0.95 : 0.55)).setY(narrow ? 3.8 : 2.9);
      look.copy(b.p).lerp(at[lead].p, Math.min(0.5, 10 / (apart + 1))).setY(0.9); fov = narrow ? 58 : 46; glide = 9;
    };
    const side = () => {
      const a = along(path, (sample(lap.drivers.VER, "s", t) + sample(lap.drivers.HAM, "s", t)) / 2, L), d = Math.min(80, 14 + apart * 1.0);
      pos.copy(mid).addScaledVector(a.n, -d * 0.86).addScaledVector(a.d, d * 0.34).setY(3.2 + d * 0.2); look.copy(mid).setY(0.7); fov = narrow ? 52 : 34; glide = 5;
    };
    if (intro) {
      const a = along(path, -9.5, L), w = Math.sin(st.age * 0.12) * 0.5;
      pos.copy(a.p).addScaledVector(a.d, 13.5 + w * 2).addScaledVector(a.n, -8.6 + w * 3).setY(1.9 + w * 0.5);
      look.copy(a.p).addScaledVector(a.d, 1.5).addScaledVector(a.n, narrow ? 0 : -3.1).setY(narrow ? -2.2 : 1.45); fov = narrow ? 60 : 37; shot = "intro"; glide = 2.5;
    } else if (view === "map") {
      const h = narrow ? 2350 : 1500;
      if (narrow) { pos.set(0, h, h * 0.25); look.set(0, 0, 120); } else { pos.set(h * 0.42 + 130, h, 20); look.set(130, 0, 20); }
      fov = 48; glide = 3;
    } else if (view === "follow") follow();
    else if (view === "side") side();
    else {
      const now = shots.find((x) => t >= x.from && t < x.to) ?? shots[shots.length - 1];
      shot = now.name;
      if (now.kind === "follow") follow();
      else if (now.kind === "side") side();
      else { pos.copy(now.at!); look.copy(mid).lerp(at[lead].p, 0.3).setY(0.8); const d = pos.distanceTo(mid); fov = Math.max(9, Math.min(narrow ? 62 : 48, (Math.atan((apart * 0.5 + 4.6) / d) * 360) / Math.PI)); glide = 14; }
    }
    const cut = st.jumps !== clock.jumps || st.shot !== shot;
    st.jumps = clock.jumps; st.shot = shot;
    const k = cut ? 1 : 1 - Math.exp(-glide * Math.min(dt, 0.1) * Math.max(1, clock.rate * 0.8));
    cam.position.lerp(pos, k); st.look.lerp(look, cut ? 1 : 1 - Math.exp(-(glide + 4) * Math.min(dt, 0.1) * Math.max(1, clock.rate * 0.8)));
    cam.fov += (fov - cam.fov) * (cut ? 1 : 0.08); cam.updateProjectionMatrix(); cam.lookAt(st.look); cam.updateMatrixWorld();

    // speed tags: ordinary page elements, moved to where each car is on screen
    const spot = {} as Record<Code, { x: number; y: number; on: boolean }>;
    for (const code of ["VER", "HAM"] as Code[]) {
      const v = at[code].p.clone().setY(view === "map" ? 0 : 1.7).project(cam);
      spot[code] = { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, on: !intro && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 };
    }
    const close = Math.abs(spot.VER.x - spot.HAM.x) < 128 && Math.abs(spot.VER.y - spot.HAM.y) < 34, upper: Code = spot.VER.y <= spot.HAM.y ? "VER" : "HAM";
    for (const code of ["VER", "HAM"] as Code[]) {
      const el = tags[code].current; if (!el) continue;
      const s = spot[code], lift = view === "map" ? (code === "VER" ? -34 : 34) : -16 - (close && code === upper ? 32 : 0);
      el.style.opacity = s.on ? "1" : "0";
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + lift).toFixed(1)}px) translate(-50%, -50%)`;
      const speed = el.querySelector("[data-speed]"); if (speed) speed.textContent = String(Math.round(sample(lap.drivers[code], "speed", t)));
    }
  });

  return (
    <>
      <directionalLight ref={sun} castShadow intensity={2.6} color="#e4edff" shadow-mapSize={[2048, 2048]} shadow-camera-left={-26} shadow-camera-right={26} shadow-camera-top={26} shadow-camera-bottom={-26} shadow-camera-far={90} shadow-bias={-0.0004} shadow-normalBias={0.03} />
      <spotLight ref={key} intensity={900} distance={60} angle={0.9} penumbra={1} color="#fff1e0" />
      <primitive object={cars.VER.root} /><primitive object={cars.HAM.root} />
    </>
  );
}

/** Full-track view: a band along the lap, coloured by who leads and wider as the gap grows. */
function GapBand({ lap, clock, path }: { lap: Lap; clock: Clock; path: Path }) {
  const L = lap.meta.track_length_m;
  const { base, band } = useMemo(() => {
    const strip = (half: (s: number) => number, h: number, color?: (s: number) => THREE.Color) => {
      const g = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], idx: number[] = [], n = path.pts.length;
      for (let i = 0; i <= n; i++) {
        const p = path.pts[i % n], q = path.side[i % n], s = (i / n) * L, w = half(s), c = color?.(s);
        for (const o of [w, -w]) { pos.push(p.x + q.x * o, h, p.z + q.z * o); if (c) col.push(c.r, c.g, c.b); }
        if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); return g;
    };
    const ver = new THREE.Color("#ff9a3d"), ham = new THREE.Color("#35d6c6"), even = new THREE.Color("#eef2f7");
    const gap = (s: number) => lookup(lap.traces.s, lap.traces.gap, s);
    return { base: strip(() => 9, 2), band: strip((s) => 9 + Math.abs(gap(s)) * 26, 4, (s) => (Math.abs(gap(s)) < LEVEL ? even : gap(s) > 0 ? ver : ham)) };
  }, [lap, path, L]);
  useFrame(() => {
    const s = Math.min(sample(lap.drivers.VER, "s", clock.t), sample(lap.drivers.HAM, "s", clock.t));
    band.setDrawRange(0, Math.max(0, Math.floor((Math.min(s, L) / L) * path.pts.length)) * 6);
  });
  return (
    <>
      <mesh geometry={base}><meshBasicMaterial color="#5c6b80" side={THREE.DoubleSide} toneMapped={false} fog={false} /></mesh>
      <mesh geometry={band}><meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} fog={false} /></mesh>
    </>
  );
}

/** Cuts for the broadcast view: trackside cameras at the corners that mattered, moving cameras in between. */
function directorShots(lap: Lap, path: Path) {
  const L = lap.meta.track_length_m, when = (s: number) => timeAt(lap, "HAM", s);
  const post = (s: number, off: number, h: number) => { const a = along(path, s, L); return a.p.clone().addScaledVector(a.n, off).setY(h); };
  const list: { name: string; kind: "follow" | "side" | "fixed"; until: number; at?: THREE.Vector3 }[] = [
    { name: "launch", kind: "follow", until: when(330) },
    { name: "t1", kind: "fixed", until: when(520), at: post(470, 15, 3.4) },
    { name: "run", kind: "side", until: when(1000) },
    { name: "chase", kind: "follow", until: when(1255) },
    { name: "t5", kind: "fixed", until: when(1560), at: post(1452, 16, 3.2) },
    { name: "straight", kind: "side", until: when(2380) },
    { name: "t6", kind: "fixed", until: when(2760), at: post(2690, 15, 3.8) },
    { name: "straight2", kind: "follow", until: when(3520) },
    { name: "t9", kind: "fixed", until: when(3830), at: post(3760, -16, 4.2) },
    { name: "marina", kind: "side", until: when(4480) },
    { name: "hotel", kind: "follow", until: when(5010) },
    { name: "finish", kind: "fixed", until: 1e9, at: post(38, -9.5, 2.6) },
  ];
  return list.map((x, i) => ({ ...x, from: i ? list[i - 1].until : -1, to: x.until }));
}
