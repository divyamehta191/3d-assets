const canvas = document.getElementById("scene");
const hero = document.querySelector(".hero");
const scrollHint = document.querySelector(".scroll");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setClearColor(0x000000, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const scene = new THREE.Scene();

const uniforms = {
  uTime: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uPointer: { value: new THREE.Vector2(0.5, 0.5) },
  uCometHead: { value: new THREE.Vector2(-0.35, 0.25) },
  uCometDir: { value: new THREE.Vector2(1, 0) },
  uCometSpeed: { value: 0.4 },
  uCometFade: { value: 1 },
  // descent (tonyxtian landing uniforms)
  uPan: { value: 0 },
  uZoom: { value: 1 },
  uCloudZoom: { value: 1 },
  uInside: { value: 0 },
  uSpin: { value: 0 },
  uCloudDrift: { value: 0 },
};

const material = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    precision highp float;
    uniform float uTime;
    uniform vec2 uRes;
    uniform vec2 uPointer;
    uniform vec2 uCometHead;
    uniform vec2 uCometDir;
    uniform float uCometSpeed;
    uniform float uCometFade;
    uniform float uPan;
    uniform float uZoom;
    uniform float uCloudZoom;
    uniform float uInside;
    uniform float uSpin;
    uniform float uCloudDrift;

    const float EARTH_RADIUS = 3.2;
    const float TILT = -0.17;
    const float HORIZON = -0.3;
    const float ATMOSPHERE = 0.028;
    const vec3 SUN_DIR = normalize(vec3(0.55, 0.62, 0.56));
    const float SKY_PARALLAX = 0.2;

    const vec3 SPACE         = vec3(0.004, 0.006, 0.014);
    const vec3 OCEAN_DEEP    = vec3(0.008, 0.028, 0.098);
    const vec3 OCEAN_SHALLOW = vec3(0.034, 0.125, 0.305);
    const vec3 LAND          = vec3(0.115, 0.120, 0.105);
    const vec3 CLOUD         = vec3(0.920, 0.940, 0.970);
    const vec3 SKY           = vec3(0.350, 0.620, 1.000);

    float hash31(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float hash21(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }

    float valueNoise(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
      float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
      float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
      float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
      float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
      float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
      float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
      float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
      return mix(
        mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
        mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
        u.z
      );
    }

    float fbm(vec3 p, float octaves) {
      float sum = 0.0, amp = 0.5, freq = 1.0, norm = 0.0;
      for (int i = 0; i < 8; ++i) {
        float weight = clamp(octaves - float(i), 0.0, 1.0);
        if (weight <= 0.0) break;
        sum  += weight * amp * valueNoise(p * freq + float(i) * 17.3);
        norm += weight * amp;
        amp  *= 0.5;
        freq *= 2.0;
      }
      return sum / max(norm, 1e-4);
    }

    vec2 rotate2(vec2 v, float a) {
      float c = cos(a), s = sin(a);
      return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
    }

    vec3 surfacePoint(vec2 toward, float spin) {
      vec2 uv = toward / EARTH_RADIUS;
      float z = sqrt(max(0.0, 1.0 - min(1.0, dot(uv, uv))));
      vec3 n = vec3(uv, z);
      float ca = cos(spin), sa = sin(spin);
      return vec3(n.x * ca + n.z * sa, n.y, -n.x * sa + n.z * ca);
    }

    float starField(vec2 p) {
      vec2 cell = floor(p);
      vec2 f = fract(p);
      float h = hash21(cell);
      if (h < 0.90) return 0.0;
      vec2 pos = vec2(hash21(cell + 11.3), hash21(cell + 27.7));
      float mag = (h - 0.90) / 0.10;
      float twinkle = 0.7 + 0.3 * sin(uTime * 1.7 + h * 63.0);
      return mag * twinkle * smoothstep(0.07, 0.0, length(f - pos));
    }

    vec3 comet(vec2 screen) {
      if (uCometFade <= 0.001) return vec3(0.0);
      vec2 head = uCometHead;
      vec2 dir = normalize(uCometDir + vec2(1e-5, 0.0));
      vec2 nrm = vec2(-dir.y, dir.x);
      vec2 d = screen - head;
      float d2 = dot(d, d);

      float core = exp(-d2 * 45000.0);
      float glow = exp(-d2 * 6000.0);

      float len = mix(0.07, 0.14, clamp(uCometSpeed, 0.0, 1.0));
      float along = clamp(-dot(d, dir), 0.0, len);
      float tt = along / max(len, 1e-4);
      float side = abs(dot(d, nrm));
      float w = mix(0.0044, 0.0007, tt);
      float streak = exp(-(side * side) / (w * w));
      streak *= pow(1.0 - tt, 1.45);
      streak *= smoothstep(0.0, 0.003, along);

      vec3 c = vec3(0.0);
      c += vec3(1.0, 0.98, 0.95) * core * 2.6;
      c += vec3(0.75, 0.88, 1.0) * glow * 0.65;
      c += vec3(0.45, 0.72, 1.0) * streak * 1.2;
      c += vec3(0.9, 0.95, 1.0) * streak * core * 0.85;
      return c * uCometFade;
    }

    void main() {
      vec2 screen = (2.0 * gl_FragCoord.xy - uRes.xy) / uRes.y;

      // Descent camera: pan toward planet centre, then geometric zoom
      vec2 center = vec2(0.0, HORIZON - EARTH_RADIUS);
      vec2 look = rotate2(center, -TILT) * uPan;
      vec2 p = look + screen / max(uZoom, 0.001);
      vec2 q = rotate2(p, TILT);

      vec2 toward = q - center;
      float dist = length(toward);
      float t = dist / EARTH_RADIUS;

      // space (parallax while panning)
      vec2 sky = screen + look * SKY_PARALLAX;
      vec3 color = SPACE;
      color += vec3(1.0, 0.97, 0.93) * starField(rotate2(sky, TILT) * 28.0);

      float sunDist = length(sky - vec2(1.35, 0.78));
      color += vec3(1.0, 0.95, 0.88) * 0.16 / (1.0 + 26.0 * sunDist * sunDist);

      float halo = clamp(exp(-(dist - EARTH_RADIUS) / max(0.001, ATMOSPHERE * EARTH_RADIUS)), 0.0, 1.0);
      vec2 limbDir = toward / max(1e-4, dist);
      float haloLight = smoothstep(-0.45, 0.90, dot(vec3(limbDir, 0.0), SUN_DIR));
      color += SKY * halo * haloLight * 0.9;

      vec2 uv = toward / EARTH_RADIUS;
      float z = sqrt(max(0.0, 1.0 - min(1.0, dot(uv, uv))));
      vec3 n = vec3(uv, z);
      vec3 sp = surfacePoint(toward, uSpin);

      float oct = 4.0 + log2(max(uZoom, 1.0));
      float continents = fbm(sp * 1.8, oct);
      float seaLevel = 0.3 * smoothstep(1.5, 4.0, log2(max(uZoom, 1.0)));
      vec3 surface = mix(OCEAN_DEEP, OCEAN_SHALLOW,
        smoothstep(0.30 + seaLevel, 0.56 + seaLevel, continents));
      surface = mix(surface, LAND,
        smoothstep(0.54 + seaLevel, 0.62 + seaLevel, continents));

      // clouds with faster zoom (parallax fall)
      float passing = 1.0 - smoothstep(3.0, 6.0, log2(max(uCloudZoom, 1.0)));
      if (passing > 0.0) {
        vec2 cloudToward = rotate2(look + screen / max(uCloudZoom, 0.001), TILT) - center;
        vec3 cloudPos = surfacePoint(cloudToward, uSpin) * 6.5
                      + vec3(0.0, 0.0, uCloudDrift);
        float cloudDetail = log2(max(uCloudZoom, 1.0));
        float clouds = fbm(cloudPos, 5.0 + cloudDetail) * 0.72
                     + fbm(cloudPos * 2.7, 4.0 + cloudDetail) * 0.28;
        surface = mix(surface, CLOUD, smoothstep(0.47, 0.66, clouds) * 0.88 * passing);
      }

      float light = smoothstep(-0.35, 0.85, dot(n, SUN_DIR));
      surface *= mix(0.04, 0.92, light);
      surface = mix(surface, SKY * 1.3, smoothstep(0.88, 1.0, t) * 0.8 * light);

      float haze = clamp(log2(max(uZoom, 1.0)) / 4.0, 0.0, 1.0);
      surface = mix(surface, SKY * 0.4, haze * 0.25);

      float aa = max(fwidth(t) * 1.5, 1e-5);
      float disc = smoothstep(1.0 + aa, 1.0 - aa, t);
      color = mix(color, surface, disc);

      // hand off into deep ocean when "inside"
      vec3 deepSea = OCEAN_DEEP * 1.15;
      deepSea += SKY * 0.08 * (0.5 + 0.5 * screen.y);
      color = mix(color, deepSea, uInside);

      color += comet(screen);

      gl_FragColor = vec4(color, 1.0);
    }
  `,
});

scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));

// --- Descent progress (scroll / wheel / keys) — mirrors tonyxtian T(e) ---
const BASE_ALT = 0.034;
const CLOUD_OFF = 0.03;
let progress = 0; // 0..1
let progressTarget = 0;

function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}
function smooth01(x) {
  x = clamp01(x);
  return x * x * (3 - 2 * x);
}
function remap01(e, a, b) {
  return clamp01((e - a) / (b - a));
}
function descentFromProgress(e) {
  // t = BASE_ALT ** smoothstep(e in [0.3, 0.85]) → geometric fall
  const t = Math.pow(BASE_ALT, smooth01(remap01(e, 0.3, 0.85)));
  return {
    pan: smooth01(remap01(e, 0.0, 0.4)),
    zoom: 1 / Math.max(t, 1e-4),
    cloudZoom: 0.97 / Math.max(t - CLOUD_OFF, 1e-4),
    inside: smooth01(remap01(e, 0.64, 0.86)),
    comet: 1 - smooth01(remap01(e, 0.2, 0.35)),
  };
}

function bumpProgress(delta) {
  progressTarget = clamp01(progressTarget + delta);
}

window.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    // positive deltaY = scroll down = descend
    bumpProgress(e.deltaY * 0.00115);
  },
  { passive: false }
);

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
    e.preventDefault();
    bumpProgress(0.06);
  } else if (e.key === "ArrowUp" || e.key === "PageUp") {
    e.preventDefault();
    bumpProgress(-0.06);
  } else if (e.key === "Home") {
    progressTarget = 0;
  } else if (e.key === "End") {
    progressTarget = 1;
  }
});

// touch drag as scroll
let touchY = null;
window.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches[0]) touchY = e.touches[0].clientY;
  },
  { passive: true }
);
window.addEventListener(
  "touchmove",
  (e) => {
    if (!e.touches[0] || touchY == null) return;
    const y = e.touches[0].clientY;
    bumpProgress((touchY - y) * 0.004);
    touchY = y;
  },
  { passive: true }
);

// --- Comet: random wander across the full screen (smooth, not oval) ---
const pointer = new THREE.Vector2(0.5, 0.55);
const cometPos = new THREE.Vector2(0.2, 0.35);
const cometVel = new THREE.Vector2(0.35, 0.12);
const cometTarget = new THREE.Vector2(-0.4, 0.5);
let lastT = performance.now();
let lastPointerMove = 0;
let nextRetarget = 0;
let cruiseSpeed = 0.85;

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

function pickCometTarget(aspect) {
  // anywhere on screen
  cometTarget.x = randRange(-aspect * 0.88, aspect * 0.88);
  cometTarget.y = randRange(-0.75, 0.88);
  cruiseSpeed = randRange(0.55, 1.15);
  nextRetarget = performance.now() + randRange(900, 2200);
}

pickCometTarget(1);

window.addEventListener("pointermove", (e) => {
  pointer.x = e.clientX / Math.max(1, window.innerWidth);
  pointer.y = 1.0 - e.clientY / Math.max(1, window.innerHeight);
  lastPointerMove = performance.now();
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  uniforms.uRes.value.set(w * dpr, h * dpr);
}

let started = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const time = (now - started) / 1000;
  uniforms.uTime.value = time;
  uniforms.uPointer.value.lerp(pointer, 0.08);

  // smooth scroll progress
  progress += (progressTarget - progress) * Math.min(1, 5.5 * dt);
  const d = descentFromProgress(progress);
  uniforms.uPan.value = d.pan;
  uniforms.uZoom.value = d.zoom;
  uniforms.uCloudZoom.value = d.cloudZoom;
  uniforms.uInside.value = d.inside;
  uniforms.uCometFade.value = d.comet;
  uniforms.uSpin.value = time * 0.02 + progress * 0.35;
  uniforms.uCloudDrift.value = time * 0.015 + progress * 0.8;

  // UI fade
  const heroOpacity = 1 - smooth01(remap01(progress, 0.05, 0.35));
  const hintOpacity = 1 - smooth01(remap01(progress, 0.0, 0.18));
  if (hero) hero.style.opacity = String(heroOpacity);
  if (scrollHint) scrollHint.style.opacity = String(hintOpacity);

  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const mouseFresh = lastPointerMove > 0 && now - lastPointerMove < 1800;

  // new random waypoint every ~1–2s (or nudge toward mouse briefly)
  if (now >= nextRetarget) {
    if (mouseFresh && Math.random() < 0.45) {
      cometTarget.x = THREE.MathUtils.clamp(
        (pointer.x - 0.5) * 2.0 * aspect + randRange(-0.25, 0.25),
        -aspect * 0.9,
        aspect * 0.9
      );
      cometTarget.y = THREE.MathUtils.clamp(
        (pointer.y - 0.5) * 2.0 + randRange(-0.2, 0.2),
        -0.7,
        0.85
      );
      nextRetarget = now + randRange(700, 1400);
    } else {
      pickCometTarget(aspect);
    }
  }

  // steer toward target with light noise — smooth roam, not a fixed oval
  const toX = cometTarget.x - cometPos.x;
  const toY = cometTarget.y - cometPos.y;
  const dist = Math.hypot(toX, toY) || 1;
  if (dist < 0.12) pickCometTarget(aspect);
  const steer = 2.8;
  cometVel.x += ((toX / dist) * cruiseSpeed - cometVel.x) * Math.min(1, steer * dt);
  cometVel.y += ((toY / dist) * cruiseSpeed - cometVel.y) * Math.min(1, steer * dt);
  // small wander jitter
  cometVel.x += Math.sin(time * 3.1 + 1.7) * 0.15 * dt;
  cometVel.y += Math.cos(time * 2.4 + 0.6) * 0.12 * dt;

  cometPos.x += cometVel.x * dt;
  cometPos.y += cometVel.y * dt;

  // bounce softly at screen edges
  const xMax = aspect * 0.92;
  const yMin = -0.82;
  const yMax = 0.9;
  if (cometPos.x < -xMax || cometPos.x > xMax) {
    cometVel.x *= -0.85;
    cometPos.x = THREE.MathUtils.clamp(cometPos.x, -xMax, xMax);
    pickCometTarget(aspect);
  }
  if (cometPos.y < yMin || cometPos.y > yMax) {
    cometVel.y *= -0.85;
    cometPos.y = THREE.MathUtils.clamp(cometPos.y, yMin, yMax);
    pickCometTarget(aspect);
  }

  let vx = cometVel.x;
  let vy = cometVel.y;
  const vlen = Math.hypot(vx, vy) || 1;
  vx /= vlen;
  vy /= vlen;
  const speed = THREE.MathUtils.clamp(vlen * 0.75, 0.25, 1.0);

  uniforms.uCometHead.value.set(cometPos.x, cometPos.y);
  uniforms.uCometDir.value.set(vx, vy);
  uniforms.uCometSpeed.value = speed;

  renderer.render(scene, camera);
}

resize();
window.addEventListener("resize", resize);
requestAnimationFrame(frame);
