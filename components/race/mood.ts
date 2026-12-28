import * as THREE from "three";

/** One number runs the light: 0 is the sunset the race started in, 1 is the floodlit night it ended in. */
export const mood = { night: 0 };

export const SKY = /* glsl */ `
  vec3 band(float h, vec3 low, vec3 hor, vec3 mid, vec3 top) {
    vec3 c = mix(low, hor, smoothstep(-0.02, 0.02, h));
    c = mix(c, mid, smoothstep(0.02, 0.24, h));
    return mix(c, top, smoothstep(0.2, 0.75, h));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
  vec3 sky(vec3 d, float night, vec3 sun) {
    float h = d.y, toSun = max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sun.x, 0.0, sun.z))));
    vec3 dusk = band(h, vec3(0.10, 0.10, 0.11), mix(vec3(0.42, 0.30, 0.27), vec3(1.35, 0.62, 0.24), pow(toSun, 2.0)), mix(vec3(0.16, 0.24, 0.34), vec3(0.62, 0.36, 0.26), pow(toSun, 3.0) * 0.8), vec3(0.035, 0.085, 0.17));
    vec2 q = d.xz / max(0.06, h + 0.05); float cloud = smoothstep(0.52, 0.82, fbm(q * vec2(0.55, 1.5) + 3.0)) * smoothstep(0.03, 0.16, h) * (1.0 - smoothstep(0.4, 0.8, h));
    dusk = mix(dusk, mix(vec3(0.30, 0.22, 0.24), vec3(1.25, 0.52, 0.26), pow(toSun, 1.5)), cloud * 0.75);
    vec3 dark = band(h, vec3(0.012, 0.016, 0.024), vec3(0.050, 0.070, 0.105), vec3(0.010, 0.017, 0.032), vec3(0.002, 0.003, 0.007));
    return mix(dusk, dark, night);
  }`;
export const SUN = new THREE.Vector3(-0.35, 0.05, -1).normalize();

const lerpC = (a: string, b: string) => { const x = new THREE.Color(a), y = new THREE.Color(b), o = new THREE.Color(); return (k: number) => o.copy(x).lerp(y, k); };
export const FOG = lerpC("#8a6a5c", "#0a111d");
export const FILL_TOP = lerpC("#f0c9a8", "#b4cbf5"), FILL_LOW = lerpC("#4a3a38", "#141a26");
export const KEY = lerpC("#ffb27a", "#e4edff");
