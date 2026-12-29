"use client";
import { Text } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { LEVEL, lookup, sample, timeAt, type Clock } from "@/lib/replay";
import type { Code, Lap } from "@/lib/types";
import { useCar, type CarParts } from "./CarModel";
import { CHAPTERS, LAST, type Story } from "./chapters";
import { Circuit, signal } from "./Circuit";
import { FILL_LOW, FILL_TOP, FOG, KEY, mood } from "./mood";
import { Sparks, type SparkFeed } from "./Sparks";
import { Sky } from "./Venue";
import { along, buildPath, type Path } from "./world";

export type View = "director" | "follow" | "side" | "map";
const LANE: Record<Code, number> = { VER: 1.9, HAM: -1.9 }; // the data has one line for both cars; this keeps them apart
const CODES: Code[] = ["VER", "HAM"];

export type Tags = Record<Code, RefObject<HTMLDivElement | null>>;
interface Props { lap: Lap; clock: Clock; view: View; story: Story; tags: Tags; still: boolean; onReady?: () => void }

export default function Scene({ active, ...race }: Props & { active: boolean }) {
  const { lap, view, story } = race;
  const path = useMemo(() => buildPath(lap), [lap]), map = view === "map" && !story.on, [sharp, setSharp] = useState(1.7); // slower computers get fewer pixels, not fewer cars
  return (
    <Canvas shadows="percentage" dpr={[Math.min(1, sharp), sharp]} frameloop={active ? "always" : "never"} gl={{ antialias: false, powerPreference: "high-performance" }} camera={{ fov: 34, near: 0.12, far: 6000, position: [20, 4, 20] }} aria-hidden>
      <fog attach="fog" args={["#0a0f19", 200, 2600]} />
      <Governor sharp={sharp} set={setSharp} />
      <Sky />
      <Circuit lap={lap} path={path} pools={!map} />
      {map && <GapBand lap={lap} clock={race.clock} path={path} />}
      <Suspense fallback={null}><Race {...race} path={path} /></Suspense>
      <EffectComposer multisampling={4}>
        <Bloom luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={0.75} mipmapBlur radius={0.74} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette offset={0.28} darkness={0.55} />
      </EffectComposer>
    </Canvas>
  );
}

/** Lowers the resolution when frames take too long. It resizes just before a frame is drawn, so the picture never blinks. */
function Governor({ sharp, set }: { sharp: number; set: (v: number) => void }) {
  const seen = useRef({ n: 0, sum: 0, rest: 0 });
  useFrame((s, dt) => {
    const c = seen.current; if (dt > 0.25) return; if (c.rest > 0) { c.rest -= dt; return; } // ignore pauses, and the first moments while everything loads
    c.n++; c.sum += dt; if (c.n < 50) return; const slow = c.sum / c.n > 1 / 42; c.n = c.sum = 0;
    if (slow && sharp > 0.75) { const next = Math.max(0.75, Math.min(sharp, s.viewport.dpr) - 0.3); c.rest = 1.5; s.setDpr(next); set(next); }
  }, -1);
  useEffect(() => { seen.current.rest = 2; }, []);
  return null;
}

type Spot = ReturnType<typeof along>;
interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number; name?: string; glide?: number }
const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); }, clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const STAGE = { HAM: -62, VER: -74 } as Record<Code, number>; // where the cars wait before the restart
const off = (a: Spot, along_: number, left: number, up: number) => new THREE.Vector3(a.p.x + a.d.x * along_ + a.n.x * left, up, a.p.z + a.d.z * along_ + a.n.z * left);

function Race({ lap, clock, path, view, story, tags, still, onReady }: Props & { path: Path }) {
  const cars: Record<Code, CarParts> = { VER: useCar("VER"), HAM: useCar("HAM") };
  const sun = useRef<THREE.DirectionalLight>(null), key = useRef<THREE.SpotLight>(null), rim = useRef<THREE.SpotLight>(null), fill = useRef<THREE.HemisphereLight>(null), title = useRef<THREE.Group>(null);
  const sparks = useRef<SparkFeed>({ emit: [], dt: 0 });
  const L = lap.meta.track_length_m, { camera, size, scene } = useThree(), cam = camera as THREE.PerspectiveCamera, narrow = size.width < size.height, stacked = size.width < size.height * 0.68; // phones stack the headline, tablets have room for two lines
  const state = useRef({ look: new THREE.Vector3(), jumps: -1, shot: "", s: { VER: 0, HAM: 0 }, spin: { VER: 0, HAM: 0 }, heat: { VER: 0, HAM: 0 }, pitch: { VER: 0, HAM: 0 }, roll: { VER: 0, HAM: 0 }, age: 0, roll0: 0, t: 0, was: false, frames: 0 });
  const shots = useMemo(() => directorShots(lap, path), [lap, path]);
  useEffect(() => { state.current.jumps = -1; }, [view]);

  useFrame((_, raw) => {
    const st = state.current, dt = Math.min(raw, 1 / 20), on = story.on;
    st.age += dt; if (st.frames < 6 && ++st.frames === 5) onReady?.();
    story.smooth = still ? Math.round(story.at) : story.smooth + (story.at - story.smooth) * (1 - Math.exp(-5.2 * dt));
    if (Math.abs(story.at - story.smooth) > 2.2) story.smooth = story.at; // a jump through the menu cuts instead of flying
    const p = story.smooth, i = clamp(Math.floor(p), 0, LAST), k = clamp(p - i, 0, 1), here = CHAPTERS[i], next = CHAPTERS[Math.min(LAST, i + 1)], near = CHAPTERS[clamp(Math.round(p), 0, LAST)];

    // light
    const night = on ? here.night + (next.night - here.night) * ease(k) : 1; mood.night = night;
    signal.yellow = on ? ease((p - 0.45) * 3) * (1 - ease((p - 2.6) * 4)) : 0;
    const fog = scene.fog as THREE.Fog; fog.color.copy(FOG(night)); fog.near = 160 + night * 100; fog.far = 1900 + night * 700;
    if (fill.current) { fill.current.color.copy(FILL_TOP(night)); fill.current.groundColor.copy(FILL_LOW(night)); fill.current.intensity = 1.7 - night * 0.3; }

    // the clock: scroll picks the stretch of the lap, and the lap keeps running inside it
    if (on) {
      const [a0, b] = near.t, into = clamp(p - Math.round(p) + 0.5, 0, 1), a = a0 + (b - a0) * ease((into - 0.3) / 0.7) * 0.94; // scrolling through a chapter also moves the lap along
      if (still) clock.t = near.id === "pass" ? 23 : (a + b) / 2;
      else if (clock.t < a - 0.01) clock.t = Math.min(a, clock.t + Math.max(1.2, (a - clock.t) * 3.4) * dt);
      else if (clock.t > b + 0.01) clock.t = Math.max(b, clock.t - Math.max(2, (clock.t - b) * 3.6) * dt);
      else if (b > a) clock.t = Math.min(b, clock.t + near.rate * dt * clamp((b - clock.t) / 1.6, 0.035, 1));
    }
    const t = clock.t, dT = st.was === on ? clamp(t - st.t, -0.5, 0.5) : 0; st.t = t; st.was = on;
    st.roll0 = on && p > 0.55 && p < 3 ? st.roll0 + dt * 5 * ease((p - 0.55) * 2) * (1 - ease((st.roll0 - 34) / 8)) : p <= 0.55 ? st.roll0 * (1 - Math.min(1, dt * 3)) : st.roll0;
    const joined = on ? ease((p - 2.35) / 0.55) : 1; // from waiting on the straight to the real restart

    const at = {} as Record<Code, Spot>;
    for (const code of CODES) {
      const car = lap.drivers[code], real = sample(car, "s", t), s = joined < 1 ? (STAGE[code] + st.roll0) * (1 - joined) + real * joined : real, a = (at[code] = along(path, s, L)), m = cars[code];
      const v = joined < 1 ? 5 : sample(car, "speed", t) / 3.6, before = sample(car, "speed", t - 0.25) / 3.6, after = sample(car, "speed", t + 0.25) / 3.6, push = joined < 1 ? 0 : (after - before) / 0.5;
      const ahead = along(path, s + 9, L).d, turn = a.d.z * ahead.x - a.d.x * ahead.z, side = joined < 1 ? 0 : v * v * (turn / 9);
      a.p.addScaledVector(a.n, LANE[code]);
      m.root.position.copy(a.p); m.root.rotation.y = Math.atan2(a.d.x, a.d.z);
      // weight moves back under power, forward under braking, and out in corners
      const soft = 1 - Math.exp(-9 * dt); st.pitch[code] += (clamp(-push * 0.00042, -0.012, 0.018) - st.pitch[code]) * soft; st.roll[code] += (clamp(side * 0.00055, -0.022, 0.022) - st.roll[code]) * soft;
      const shake = still ? 0 : Math.min(1, v / 80) * 0.0045 * (dT || !on ? 1 : 0.2);
      m.body.rotation.set(-st.pitch[code], 0, st.roll[code]); m.body.position.set(0, Math.sin(st.age * 61 + (code === "VER" ? 0 : 2)) * shake - Math.min(1, v / 85) * 0.012, 0);
      const moved = s - st.s[code]; st.s[code] = s; if (Math.abs(moved) < 40) st.spin[code] += moved;
      const steer = clamp(turn * 1.1, -0.32, 0.32), smear = ease((v * (on ? clamp(Math.abs(dT) / dt || near.rate, 0.25, 1) : 1) - 14) / 26);
      for (const w of m.wheels) { w.spin.rotation.set(st.spin[code] / w.radius, w.front ? steer : 0, 0, "YXZ"); (w.blur.material as THREE.MeshStandardMaterial).opacity = smear * 0.94; w.blur.visible = smear > 0.02 && !(w.front && Math.abs(steer) > 0.09); }
      const braking = joined === 1 && sample(car, "brake", t) > 0;
      st.heat[code] = clamp(st.heat[code] + (braking ? 2.6 : -0.9) * Math.max(0.2, Math.abs(dT) / dt) * dt, 0, 1);
      m.discs.color.setRGB(3.4 * st.heat[code] ** 1.4, 0.75 * st.heat[code] ** 2, 0.08 * st.heat[code] ** 3);
      (m.brake.material as THREE.MeshStandardMaterial).emissiveIntensity = braking ? 9 : v > 60 && push < 1 && Math.sin(st.age * 24) > 0 ? 5 : 0.6;
      if (joined === 1 && !still && v > 70 && dT > 0) { const hit = Math.sin(s * 0.083 + (code === "VER" ? 1.7 : 0)) + Math.sin(s * 0.031) > 1.05; if (hit) sparks.current.emit.push({ p: off(a, -1.9, (Math.random() - 0.5) * 0.5, 0.05), d: a.d, v, n: 5 }); }
    }
    sparks.current.dt = Math.abs(dT);
    const vs = st.s.VER, hs = st.s.HAM, mid = at.VER.p.clone().lerp(at.HAM.p, 0.5), apart = at.VER.p.distanceTo(at.HAM.p), lead: Code = vs > hs ? "VER" : "HAM", back: Code = lead === "VER" ? "HAM" : "VER";
    const heart = on && p < 2.6 ? at.HAM.p.clone().lerp(at.VER.p, ease((p - 1.2) * 1.4)) : mid;
    if (sun.current) { sun.current.color.copy(KEY(night)); sun.current.intensity = 2.9 - night * 0.3; const low = 1 - night; sun.current.position.set(heart.x + 14 - low * 24, 34 - low * 23, heart.z + 10 - low * 44); sun.current.target.position.copy(heart); sun.current.target.updateMatrixWorld(); }
    if (key.current) { const a = at[back]; key.current.position.copy(heart).addScaledVector(a.n, -12).addScaledVector(a.d, 7).setY(9); key.current.target.position.copy(heart); key.current.target.updateMatrixWorld(); key.current.intensity = 380 + night * 700; }
    if (rim.current) { const a = at[lead]; rim.current.position.copy(heart).addScaledVector(a.n, 11).addScaledVector(a.d, -12).setY(7); rim.current.target.position.copy(heart); rim.current.target.updateMatrixWorld(); rim.current.intensity = 160 + night * 260; }

    // camera
    let shot: Shot, glide = 6, name = view as string;
    if (on) {
      const now = storyShot(here.id, k * 0.5, at, lead, back, apart, st.age, narrow, still), then = storyShot(next.id, (k - 1) * 0.5, at, lead, back, apart, st.age, narrow, still), mix = ease((k - 0.18) / 0.64);
      shot = { pos: now.pos.lerp(then.pos, mix), look: now.look.lerp(then.look, mix), fov: now.fov + (then.fov - now.fov) * mix }; name = "story"; glide = 60;
      for (const code of CODES) { // fly over a car that is in the way, never through it
        const c = at[code], x = shot.pos.x - c.p.x, z = shot.pos.z - c.p.z, reach = Math.hypot((x * c.d.x + z * c.d.z) / 4.6, (x * c.n.x + z * c.n.z) / 2.3); shot.pos.y = Math.max(shot.pos.y, ease((1.5 - reach) / 0.7) * 3.2);
      }
      if (!still) { const rough = Math.min(1, sample(lap.drivers[back], "speed", t) / 320) * joined * 0.012; shot.pos.y += Math.sin(st.age * 37) * rough; shot.look.x += Math.sin(st.age * 23) * rough * 2; shot.look.y += Math.cos(st.age * 29) * rough * 2; }
    } else {
      shot = playerShot(view, at, lead, back, apart, mid, lap, path, t, narrow, shots, L); name = shot.name ?? view; glide = shot.glide ?? 6;
    }
    const cut = st.jumps !== clock.jumps || st.shot !== name; st.jumps = clock.jumps; st.shot = name;
    const speed = on ? 1 : Math.max(1, clock.rate * 0.8), g = cut ? 1 : 1 - Math.exp(-glide * Math.min(raw, 0.1) * speed);
    cam.position.lerp(shot.pos, g); st.look.lerp(shot.look, cut ? 1 : 1 - Math.exp(-(glide + 4) * Math.min(raw, 0.1) * speed));
    cam.near = on && p < 2.7 ? 0.12 : view === "map" && !on ? 20 : 0.4;
    cam.fov += (shot.fov - cam.fov) * (cut || on ? 1 : 0.08); cam.updateProjectionMatrix(); cam.lookAt(st.look); cam.updateMatrixWorld();

    // the headline stands on the track behind the cars, so they drive out in front of it
    if (title.current) {
      const show = on ? 1 - ease((p - 0.12) / 0.5) : 0; title.current.visible = show > 0.01;
      if (title.current.visible) {
        const base = storyShot("grid", 0, at, lead, back, apart, 0, narrow, true), dir = base.look.clone().sub(base.pos).setY(0).normalize(), far = narrow ? 30 : 27, wide = 2 * far * Math.tan((base.fov * Math.PI) / 360) * (size.width / size.height);
        title.current.position.copy(base.pos).addScaledVector(dir, far).setY(0); title.current.rotation.y = Math.atan2(-dir.x, -dir.z); title.current.scale.setScalar(wide); title.current.position.y = base.pos.y + (narrow ? 1.75 : 0.55) + (1 - show) * 7;
        title.current.children.forEach((c) => { (c as unknown as { fillOpacity: number }).fillOpacity = show; });
      }
    }

    // speed tags: ordinary page elements, moved to where each car is on screen
    const spot = {} as Record<Code, { x: number; y: number; on: boolean }>;
    for (const code of CODES) { const v = at[code].p.clone().setY(view === "map" && !on ? 0 : 1.55).project(cam); spot[code] = { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, on: (on ? p > 2.75 && joined === 1 : true) && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 }; }
    const close = Math.abs(spot.VER.x - spot.HAM.x) < 128 && Math.abs(spot.VER.y - spot.HAM.y) < 34, upper: Code = spot.VER.y <= spot.HAM.y ? "VER" : "HAM";
    for (const code of CODES) {
      const el = tags[code].current; if (!el) continue;
      const s = spot[code], lift = view === "map" && !on ? (code === "VER" ? -34 : 34) : -16 - (close && code === upper ? 32 : 0);
      el.style.opacity = s.on ? "1" : "0"; el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + lift).toFixed(1)}px) translate(-50%, -50%)`;
      const speedo = el.querySelector("[data-speed]"); if (speedo) speedo.textContent = String(Math.round(sample(lap.drivers[code], "speed", t)));
    }
  });

  const lines = stacked ? ["SHOULD", "HAMILTON", "HAVE", "PITTED?"] : ["SHOULD HAMILTON", "HAVE PITTED?"];
  return (
    <>
      <hemisphereLight ref={fill} args={["#b4cbf5", "#141a26", 1.5]} />
      <directionalLight ref={sun} castShadow intensity={2.6} color="#e4edff" shadow-mapSize={[2048, 2048]} shadow-camera-left={-26} shadow-camera-right={26} shadow-camera-top={26} shadow-camera-bottom={-26} shadow-camera-far={110} shadow-bias={-0.0004} shadow-normalBias={0.03} />
      <spotLight ref={key} intensity={900} distance={60} angle={0.9} penumbra={1} color="#fff1e0" /><spotLight ref={rim} intensity={900} distance={60} angle={0.9} penumbra={1} color="#d6e6ff" />
      <primitive object={cars.VER.root} /><primitive object={cars.HAM.root} />
      <Sparks feed={sparks} />
      <group ref={title}>{lines.map((x, i) => <Text key={x} font="/fonts/sofia-xc-900.ttf" fontSize={stacked ? 0.27 : 0.163} anchorX="center" anchorY="bottom" position={[0, (lines.length - 1 - i) * (stacked ? 0.208 : 0.126), 0]} letterSpacing={-0.012} characters="SHOULDAMITNVEP? " material-toneMapped={false} material-fog={false} color="#fff6ea">{x}</Text>)}</group>
    </>
  );
}

/** Where the camera stands in each chapter. Everything is measured from the cars, so it travels with them. `u` runs -0.5 to 0.5 through a chapter. */
function storyShot(id: string, u: number, at: Record<Code, Spot>, lead: Code, back: Code, apart: number, age: number, narrow: boolean, still: boolean): Shot {
  const drift = still ? 0 : Math.sin(age * 0.35), H = at.HAM, V = at.VER, B = at[back], F = at[lead], gap = Math.min(apart, 26);
  switch (id) {
    case "grid": return narrow ? { pos: off(H, 13.5, 3.4 + drift * 0.3, 1.25), look: off(H, -4, 1.6, 2.15), fov: 52 } : { pos: off(H, 9.4 + u * 3, 4.6 + drift * 0.35, 0.82 + Math.abs(u) * 0.4), look: off(H, -7, 1.2, 1.62), fov: 40 };
    case "stay": return narrow ? { pos: off(H, -3.9 + u * 1.6, -3.4, 0.62), look: off(H, -1.7, 0, -0.35), fov: 54 } : { pos: off(H, -4.0 + u * 1.8, -3.3 - drift * 0.1, 0.66), look: off(H, 0.1, 0.1, -0.12), fov: 38 };
    case "stop": return narrow ? { pos: off(V, 4.1 + u * 1.6, 3.4, 0.6), look: off(V, 1.4, 0, -0.4), fov: 56 } : { pos: off(V, 4.3 + u * 1.8, 3.5 + drift * 0.1, 0.62), look: off(V, 1.25, -0.4, -0.1), fov: 40 };
    case "restart": return { pos: off(B, -7.6 - u * 2, narrow ? 1.4 : 2.2, 1.35 + u * 0.8), look: off(B, 12, narrow ? -1.2 : 0.9, narrow ? 0.2 : 0.55), fov: narrow ? 64 : 52 };
    case "pass": { const m = V.p.clone().lerp(H.p, 0.5), a = { ...V, p: m }; return { pos: off(a, 9.4 + gap * 0.5 - u * 2, 1.6 + drift * 0.5, 1.05 + Math.abs(u)), look: off(a, -3, narrow ? 0 : 2.6, narrow ? -0.6 : 0.25), fov: narrow ? 62 : 46 }; }
    case "fight": return { pos: off(H, -4.6 - u * 2, narrow ? 2.2 : 3.6, 1.0 + drift * 0.1), look: off(H, 9, narrow ? 1 : 2.9, narrow ? 0.1 : 0.45), fov: narrow ? 64 : 50 };
    case "level": { const a = { ...V, p: V.p.clone().lerp(H.p, 0.5) }, h = 12 + gap * 0.95; return { pos: off(a, -5 - u * 5, narrow ? 0 : -4.2, h + drift), look: off(a, 1.5, narrow ? 0 : -4.2, narrow ? -4 : 0), fov: narrow ? 56 : 46 }; }
    case "away": return { pos: off(F, 7.6, -4.4 - u * 2, 0.9), look: off(F, -10 - gap * 0.3, narrow ? 4.2 + gap * 0.14 : 3.4, narrow ? 0.4 : 1.0), fov: narrow ? 60 : 44 };
    default: return { pos: off(F, -9.2 + u * 3, narrow ? 0 : -1.4, 1.7 + (u + 0.5) * 1.1), look: off(F, 26, narrow ? 0 : -5.2, narrow ? 0.2 : 4.2), fov: narrow ? 70 : 60 };
  }
}

function playerShot(view: View, at: Record<Code, Spot>, lead: Code, back: Code, apart: number, mid: THREE.Vector3, lap: Lap, path: Path, t: number, narrow: boolean, shots: ReturnType<typeof directorShots>, L: number): Shot {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(); let fov = 38, glide = 6, name = view as string;
  const follow = () => { const b = at[back]; pos.copy(b.p).addScaledVector(b.d, narrow ? -13 : -9.5).addScaledVector(b.n, -LANE[back] * (narrow ? 0.95 : 0.55)).setY(narrow ? 3.8 : 2.9); look.copy(b.p).lerp(at[lead].p, Math.min(0.5, 10 / (apart + 1))).setY(0.9); fov = narrow ? 58 : 46; glide = 9; };
  const side = () => { const a = along(path, (sample(lap.drivers.VER, "s", t) + sample(lap.drivers.HAM, "s", t)) / 2, L), d = Math.min(80, 14 + apart); pos.copy(mid).addScaledVector(a.n, -d * 0.86).addScaledVector(a.d, d * 0.34).setY(3.2 + d * 0.2); look.copy(mid).setY(0.7); fov = narrow ? 52 : 34; glide = 5; };
  if (view === "map") { const h = narrow ? 2350 : 1500; if (narrow) { pos.set(0, h, h * 0.25); look.set(0, 0, 120); } else { pos.set(h * 0.42 + 130, h, 20); look.set(130, 0, 20); } fov = 48; glide = 3; }
  else if (view === "follow") follow(); else if (view === "side") side();
  else {
    const now = shots.find((x) => t >= x.from && t < x.to) ?? shots[shots.length - 1]; name = now.name;
    if (now.kind === "follow") follow(); else if (now.kind === "side") side();
    else { pos.copy(now.at!); look.copy(mid).setY(0.8); fov = Math.max(9, Math.min(narrow ? 62 : 48, (Math.atan((apart * 0.5 + 4.6) / pos.distanceTo(mid)) * 360) / Math.PI)); glide = 14; }
  }
  return { pos, look, fov, glide, name };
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
    { name: "chase", kind: "follow", until: when(1372) },
    { name: "t5", kind: "fixed", until: when(1560), at: post(1452, 16, 7.4) },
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
