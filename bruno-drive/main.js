/**
 * Bruno Drive — folio-2025 visual homage (pure Three.js, no GLB)
 * Red monster truck · grass park · bridge · water · sunset · lantern
 * Reference: bruno-simon.com / static/social/share-image.png
 */
const canvas = document.getElementById("scene");
const intro = document.getElementById("intro");
const hud = document.getElementById("hud");
const startBtn = document.getElementById("startBtn");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setClearColor(0x6a4a78, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x8a6a90, 0.018);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
camera.position.set(8, 7, 12);

function M(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
    flatShading: opts.flat !== false,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : undefined,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

const mats = {
  dirt: M(0xb8956a, { flat: true, roughness: 1 }),
  path: M(0x9a7a52, { flat: true, roughness: 1 }),
  grassA: M(0xc4a574, { flat: true }),
  grassB: M(0xa88858, { flat: true }),
  grassC: M(0xd4b888, { flat: true }),
  water: M(0x4a8ec8, { flat: true, roughness: 0.25, metalness: 0.15 }),
  wood: M(0xd2b48c, { flat: true, roughness: 0.9 }),
  woodDark: M(0xa07850, { flat: true }),
  rock: M(0x7a6a9a, { flat: true }),
  rockDark: M(0x5a4a78, { flat: true }),
  truck: M(0xd62828, { flat: true, roughness: 0.55 }),
  truckDark: M(0x1a1a1a, { flat: true, roughness: 0.7 }),
  rim: M(0xc62828, { flat: true, roughness: 0.4, metalness: 0.2 }),
  tire: M(0x141414, { flat: true, roughness: 0.95 }),
  chrome: M(0xc8c8c8, { flat: true, roughness: 0.35, metalness: 0.5 }),
  lampFrame: M(0x7b3fa0, { flat: true }),
  lampGlow: M(0xffaa44, {
    flat: true,
    emissive: 0xff9940,
    emissiveIntensity: 1.4,
    roughness: 0.4,
  }),
  headlight: M(0xffcc66, {
    flat: true,
    emissive: 0xffbb44,
    emissiveIntensity: 2.2,
    roughness: 0.3,
  }),
  glass: M(0x88b8d8, { flat: true, roughness: 0.25 }),
  bench: M(0xc4a882, { flat: true }),
  white: M(0xf0e8e0, { flat: true }),
};

function addBox(sx, sy, sz, mat, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  m.position.set(x, y, z);
  if (shadow) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  parent.add(m);
  return m;
}

function addCyl(rt, rb, h, mat, x, y, z, parent = scene, segs = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---- sky gradient backdrop (big sphere inward) ----
const skyGeo = new THREE.SphereGeometry(90, 24, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: {
    topColor: { value: new THREE.Color(0x5a3a78) },
    midColor: { value: new THREE.Color(0xc87858) },
    botColor: { value: new THREE.Color(0xe8a878) },
  },
  vertexShader: `
    varying vec3 vW;
    void main(){
      vec4 w = modelMatrix * vec4(position,1.0);
      vW = normalize(w.xyz);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform vec3 topColor, midColor, botColor;
    varying vec3 vW;
    void main(){
      float h = clamp(vW.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 c = mix(botColor, midColor, smoothstep(0.0, 0.45, h));
      c = mix(c, topColor, smoothstep(0.4, 1.0, h));
      gl_FragColor = vec4(c, 1.0);
    }`,
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

// ---- lights (golden hour) ----
scene.add(new THREE.AmbientLight(0xffe0c8, 0.45));
scene.add(new THREE.HemisphereLight(0xffc8a0, 0x6a5080, 0.55));
const sun = new THREE.DirectionalLight(0xffb070, 1.15);
sun.position.set(-12, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0003;
Object.assign(sun.shadow.camera, {
  left: -30,
  right: 30,
  top: 30,
  bottom: -30,
  near: 1,
  far: 60,
});
scene.add(sun);
const fill = new THREE.DirectionalLight(0x8870b0, 0.35);
fill.position.set(10, 8, -8);
scene.add(fill);

// ---- ground: dirt park + path ----
const ground = new THREE.Mesh(new THREE.CircleGeometry(42, 48), mats.dirt);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const path = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 36), mats.path);
path.rotation.x = -Math.PI / 2;
path.position.set(0, 0.02, 2);
path.receiveShadow = true;
scene.add(path);

const pathBend = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.2), mats.path);
pathBend.rotation.x = -Math.PI / 2;
pathBend.position.set(4, 0.025, -8);
pathBend.receiveShadow = true;
scene.add(pathBend);

// grass tufts (folio-2025 style triangular spikes)
const grassGroup = new THREE.Group();
scene.add(grassGroup);
const grassMats = [mats.grassA, mats.grassB, mats.grassC];
const bladeGeo = new THREE.ConeGeometry(0.12, 0.55, 4);
function sprinkleGrass(cx, cz, radius, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    // keep path clear
    if (Math.abs(x) < 2.8 && z > -12 && z < 16) continue;
    const blade = new THREE.Mesh(bladeGeo, grassMats[i % 3]);
    blade.position.set(x, 0.22, z);
    blade.rotation.y = Math.random() * Math.PI;
    blade.rotation.z = (Math.random() - 0.5) * 0.25;
    blade.scale.setScalar(0.7 + Math.random() * 0.9);
    blade.castShadow = true;
    grassGroup.add(blade);
  }
}
sprinkleGrass(0, 0, 28, 900);

// ---- water pond ----
const water = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32), mats.water);
water.rotation.x = -Math.PI / 2;
water.position.set(10, 0.04, -6);
scene.add(water);
const waterRipple = new THREE.Mesh(
  new THREE.RingGeometry(3.5, 5.8, 32),
  M(0x3a7ab0, { flat: true, roughness: 0.3 })
);
waterRipple.rotation.x = -Math.PI / 2;
waterRipple.position.set(10, 0.05, -6);
scene.add(waterRipple);

// rocks by water
function rock(x, z, s = 1) {
  const m = addBox(1.2 * s, 0.9 * s, 1.4 * s, mats.rock, x, 0.4 * s, z);
  m.rotation.y = Math.random() * 1.5;
  addBox(0.8 * s, 0.6 * s, 0.9 * s, mats.rockDark, x + 0.5 * s, 0.25 * s, z + 0.3 * s);
}
rock(7.5, -3.5, 1.1);
rock(6.2, -5.5, 0.85);
rock(12.5, -9, 1.3);
rock(14, -4.5, 0.7);

// ---- wooden bridge ----
const bridge = new THREE.Group();
bridge.position.set(0, 0, -2);
scene.add(bridge);
for (let i = 0; i < 9; i++) {
  addBox(4.2, 0.18, 0.55, mats.wood, 0, 0.55, -2 + i * 0.62, bridge);
}
addBox(0.18, 0.85, 5.5, mats.woodDark, -2.0, 0.95, 0.5, bridge);
addBox(0.18, 0.85, 5.5, mats.woodDark, 2.0, 0.95, 0.5, bridge);
for (let i = 0; i < 5; i++) {
  addBox(0.12, 0.12, 4.1, mats.wood, 0, 1.35, -1.5 + i * 1.1, bridge);
  bridge.children[bridge.children.length - 1].rotation.z = 0;
  // cross rails
  const rail = addBox(4.1, 0.1, 0.1, mats.wood, 0, 1.35, -1.5 + i * 1.1, bridge);
}
// bridge ramps
const rampL = addBox(4.2, 0.18, 2.2, mats.wood, 0, 0.28, 3.4, bridge);
rampL.rotation.x = 0.28;
const rampR = addBox(4.2, 0.18, 2.2, mats.wood, 0, 0.28, -4.4, bridge);
rampR.rotation.x = -0.28;

// ---- lantern (glowing) ----
const lantern = new THREE.Group();
lantern.position.set(4.2, 0, 4.5);
scene.add(lantern);
addCyl(0.08, 0.1, 1.6, mats.lampFrame, 0, 0.8, 0, lantern, 6);
addBox(0.7, 0.08, 0.7, mats.lampFrame, 0, 1.55, 0, lantern);
addBox(0.55, 0.7, 0.55, mats.lampGlow, 0, 2.0, 0, lantern);
addBox(0.65, 0.08, 0.65, mats.lampFrame, 0, 2.4, 0, lantern);
const lampLight = new THREE.PointLight(0xff9940, 1.8, 12, 2);
lampLight.position.set(0, 2.0, 0);
lantern.add(lampLight);

// second lantern near water
const lantern2 = lantern.clone();
lantern2.position.set(8.5, 0, -2.5);
lantern2.scale.setScalar(0.85);
scene.add(lantern2);

// ---- park bench ----
function bench(x, z, rot = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  addBox(1.8, 0.12, 0.5, mats.bench, 0, 0.55, 0, g);
  addBox(1.8, 0.45, 0.1, mats.bench, 0, 0.85, -0.22, g);
  addBox(0.1, 0.55, 0.45, mats.woodDark, -0.75, 0.28, 0, g);
  addBox(0.1, 0.55, 0.45, mats.woodDark, 0.75, 0.28, 0, g);
  scene.add(g);
}
bench(-5.5, 6, 0.4);
bench(6, 8, -0.6);
bench(-7, -8, 1.2);

// bumpable crates / bricks
const dynamics = [];
function addDynamic(x, z, sx, sy, sz, mat, mass = 1) {
  const mesh = addBox(sx, sy, sz, mat, x, sy / 2, z);
  const body = {
    mesh,
    x,
    z,
    y: sy / 2,
    sx,
    sy,
    sz,
    yaw: 0,
    vx: 0,
    vz: 0,
    vyaw: 0,
    mass,
    resting: true,
  };
  dynamics.push(body);
  return body;
}
for (let i = 0; i < 8; i++) {
  addDynamic(-6 + (i % 4) * 1.1, 12 + Math.floor(i / 4) * 1.1, 0.9, 0.9, 0.9, mats.wood, 0.9);
}
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 5; col++) {
    const b = addDynamic(
      -10 + col * 0.95 + (row % 2) * 0.4,
      -12,
      0.9,
      0.5,
      0.45,
      row % 2 ? mats.truck : mats.woodDark,
      0.7
    );
    b.y = 0.25 + row * 0.5;
    b.mesh.position.y = b.y;
  }
}

// ---- MONSTER TRUCK ----
const car = new THREE.Group();
scene.add(car);

// chassis / body
addBox(1.7, 0.55, 2.6, mats.truck, 0, 1.05, 0, car);
addBox(1.55, 0.35, 1.1, mats.truck, 0, 1.4, 0.55, car); // hood
addBox(1.5, 0.55, 1.2, mats.truckDark, 0, 1.55, -0.25, car); // cabin
addBox(1.4, 0.08, 1.0, mats.truck, 0, 1.85, -0.25, car);
addBox(1.35, 0.4, 0.08, mats.glass, 0, 1.55, 0.4, car); // windshield
car.children[car.children.length - 1].rotation.x = -0.25;

// bumpers
addBox(1.75, 0.22, 0.25, mats.chrome, 0, 0.85, 1.35, car);
addBox(1.75, 0.22, 0.25, mats.chrome, 0, 0.85, -1.35, car);

// headlights
addBox(0.28, 0.2, 0.12, mats.headlight, -0.5, 1.05, 1.35, car);
addBox(0.28, 0.2, 0.12, mats.headlight, 0.5, 1.05, 1.35, car);
const headL = new THREE.SpotLight(0xffcc66, 2.5, 20, 0.45, 0.4);
headL.position.set(0, 1.1, 1.4);
headL.target.position.set(0, 0.5, 6);
car.add(headL);
car.add(headL.target);

// roll cage
addCyl(0.05, 0.05, 1.1, mats.chrome, -0.55, 2.2, -0.55, car, 6);
addCyl(0.05, 0.05, 1.1, mats.chrome, 0.55, 2.2, -0.55, car, 6);
addCyl(0.05, 0.05, 1.1, mats.chrome, -0.55, 2.2, 0.15, car, 6);
addCyl(0.05, 0.05, 1.1, mats.chrome, 0.55, 2.2, 0.15, car, 6);
addBox(1.2, 0.08, 0.08, mats.chrome, 0, 2.72, -0.55, car);
addBox(1.2, 0.08, 0.08, mats.chrome, 0, 2.72, 0.15, car);
addBox(0.08, 0.08, 0.8, mats.chrome, -0.55, 2.72, -0.2, car);
addBox(0.08, 0.08, 0.8, mats.chrome, 0.55, 2.72, -0.2, car);

// roof light bar + 4 yellow spots
addBox(1.3, 0.1, 0.18, mats.truckDark, 0, 2.0, 0.35, car);
[-0.45, -0.15, 0.15, 0.45].forEach((x) => {
  addCyl(0.09, 0.09, 0.12, mats.headlight, x, 2.12, 0.35, car, 8);
});

// rear purple light
addBox(0.18, 0.14, 0.08, M(0xaa44ff, { flat: true, emissive: 0x8822cc, emissiveIntensity: 1.2 }), -0.55, 1.15, -1.35, car);

// boost exhaust flames (visible when Shift boost is active)
const boostMat = new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.9 });
const boostCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.95 });
const boostFlames = [-0.42, 0.42].map((x) => {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 7), boostMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.z = -0.55;
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 6), boostCoreMat);
  inner.rotation.x = -Math.PI / 2;
  inner.position.z = -0.35;
  g.add(outer, inner);
  g.position.set(x, 0.72, -1.38);
  g.visible = false;
  car.add(g);
  return g;
});

function makeWheel() {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 12), mats.tire);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 10), mats.rim);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.46, 8), mats.chrome);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  return g;
}
const wheels = [
  { mesh: makeWheel(), x: -0.95, z: 0.95, steer: true },
  { mesh: makeWheel(), x: 0.95, z: 0.95, steer: true },
  { mesh: makeWheel(), x: -0.95, z: -0.95, steer: false },
  { mesh: makeWheel(), x: 0.95, z: -0.95, steer: false },
];
wheels.forEach((w) => {
  w.mesh.position.set(w.x, 0.62, w.z);
  car.add(w.mesh);
});

// fenders / arches hint
addBox(0.35, 0.25, 0.7, mats.truckDark, -0.95, 1.0, 0.95, car);
addBox(0.35, 0.25, 0.7, mats.truckDark, 0.95, 1.0, 0.95, car);
addBox(0.35, 0.25, 0.7, mats.truckDark, -0.95, 1.0, -0.95, car);
addBox(0.35, 0.25, 0.7, mats.truckDark, 0.95, 1.0, -0.95, car);

const carState = {
  x: 0,
  z: 8,
  yaw: Math.PI,
  speed: 0,
  steer: 0,
  lean: 0,
  hop: 0,
  hopV: 0,
};

car.position.set(carState.x, 0, carState.z);
car.rotation.y = carState.yaw;

// ---- input (folio-2025-like bindings) ----
const keys = Object.create(null);
let shiftDown = false;
let started = false;
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (e.key) keys[e.key.toLowerCase()] = true;
  if (e.key === "Shift" || e.code === "ShiftLeft" || e.code === "ShiftRight" || e.shiftKey) {
    shiftDown = true;
  }
  if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  if (e.code === "KeyR" || e.key === "r" || e.key === "R") resetWorld();
  // any key (Shift, Space, WASD, arrows, B...) starts the drive from the intro screen
  if (!started) startDriving();
});
window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (e.key) keys[e.key.toLowerCase()] = false;
  if (e.key === "Shift" || e.code === "ShiftLeft" || e.code === "ShiftRight" || !e.shiftKey) {
    shiftDown = !!e.shiftKey;
  }
});
window.addEventListener("blur", () => {
  for (const k in keys) keys[k] = false;
  shiftDown = false;
});

const touch = { active: false, x: 0, y: 0 };
window.addEventListener(
  "touchstart",
  (e) => {
    if (!started) startDriving();
    touch.active = true;
    touch.ox = e.touches[0].clientX;
    touch.oy = e.touches[0].clientY;
  },
  { passive: true }
);
window.addEventListener(
  "touchmove",
  (e) => {
    if (!touch.active) return;
    const t = e.touches[0];
    touch.x = THREE.MathUtils.clamp((t.clientX - touch.ox) / 70, -1, 1);
    touch.y = THREE.MathUtils.clamp((touch.oy - t.clientY) / 70, -1, 1);
  },
  { passive: true }
);
window.addEventListener("touchend", () => {
  touch.active = false;
  touch.x = touch.y = 0;
});

function startDriving() {
  if (started) return;
  started = true;
  intro.classList.add("is-gone");
  hud.hidden = false;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
startBtn.addEventListener("click", startDriving);

function resetWorld() {
  carState.x = 0;
  carState.z = 8;
  carState.yaw = Math.PI;
  carState.speed = 0;
  carState.steer = 0;
  carState.hop = 0;
  carState.hopV = 0;
  dynamics.forEach((b) => {
    b.vx = b.vz = b.vyaw = 0;
    b.resting = true;
  });
}

function aabb(ax, az, aw, ad, bx, bz, bw, bd) {
  return Math.abs(ax - bx) < (aw + bw) * 0.5 && Math.abs(az - bz) < (ad + bd) * 0.5;
}

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

const camPos = new THREE.Vector3(6, 6.5, 14);
const camLook = new THREE.Vector3();
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;

  let throttle = 0;
  let steerIn = 0;
  if (keys.ArrowUp || keys.KeyW || keys.w) throttle += 1;
  if (keys.ArrowDown || keys.KeyS || keys.s) throttle -= 1;
  if (keys.ArrowLeft || keys.KeyA || keys.a) steerIn += 1;
  if (keys.ArrowRight || keys.KeyD || keys.d) steerIn -= 1;
  if (touch.active) {
    throttle += touch.y;
    steerIn -= touch.x;
  }
  const boost = !!(shiftDown || keys.ShiftLeft || keys.ShiftRight || keys.shift);
  const braking = !!(keys.KeyB || keys.b || keys.ControlLeft);
  if ((keys.Space || keys[" "]) && carState.hop === 0 && carState.hopV === 0) {
    carState.hopV = 7.5;
    keys.Space = false;
    keys[" "] = false;
  }

  // Shift works both as a boost with W/ArrowUp AND as a direct boost forward when pressed alone
  if (boost && throttle === 0 && !braking) throttle = 1;

  const maxSpeed = boost ? 26 : 13;
  const accel = boost ? 42 : 20;
  const drag = braking ? 16 : 2.6;
  if (started) {
    if (throttle) carState.speed += throttle * accel * dt;
    else {
      const s = Math.sign(carState.speed);
      carState.speed -= s * drag * dt;
      if (Math.sign(carState.speed) !== s) carState.speed = 0;
    }
  }
  carState.speed = THREE.MathUtils.clamp(carState.speed, -8, maxSpeed);

  // Boost exhaust flames + subtle camera FOV punch
  const boosting = started && boost && !braking;
  boostFlames.forEach((f, idx) => {
    f.visible = boosting;
    if (boosting) {
      const flick = 0.85 + Math.sin(now * 0.04 + idx * 2.1) * 0.35;
      f.scale.set(0.9 + flick * 0.2, 0.9 + flick * 0.2, flick * 1.35);
    }
  });
  const targetFov = boosting ? 45 : 38;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, 8 * dt);
    camera.updateProjectionMatrix();
  }

  const grip = 1 - Math.min(1, Math.abs(carState.speed) / maxSpeed) * 0.45;
  carState.steer += (steerIn * 1.2 * grip - carState.steer) * Math.min(1, 9 * dt);
  carState.yaw += carState.steer * carState.speed * 0.5 * dt;
  carState.x += Math.sin(carState.yaw) * carState.speed * dt;
  carState.z += Math.cos(carState.yaw) * carState.speed * dt;
  carState.x = THREE.MathUtils.clamp(carState.x, -30, 30);
  carState.z = THREE.MathUtils.clamp(carState.z, -30, 30);

  // jump
  carState.hopV -= 22 * dt;
  carState.hop += carState.hopV * dt;
  if (carState.hop < 0) {
    carState.hop = 0;
    carState.hopV = 0;
  }

  const leanT = -carState.steer * 0.14;
  carState.lean += (leanT - carState.lean) * Math.min(1, 8 * dt);

  // bridge height approx
  let groundY = 0;
  if (Math.abs(carState.x) < 2.2 && carState.z > -6 && carState.z < 2) {
    groundY = 0.45;
  }

  car.position.set(carState.x, groundY + carState.hop, carState.z);
  car.rotation.set(carState.lean * 0.2, carState.yaw, carState.lean);

  const spin = carState.speed * dt * 1.8;
  wheels.forEach((w) => {
    w.mesh.children[0].rotation.x += spin;
    w.mesh.children[1].rotation.x += spin;
    w.mesh.rotation.y = w.steer ? carState.steer * 0.5 : 0;
  });

  // collisions
  dynamics.forEach((b) => {
    if (aabb(carState.x, carState.z, 1.8, 2.7, b.x, b.z, b.sx, b.sz) && carState.hop < 0.4) {
      const dx = b.x - carState.x;
      const dz = b.z - carState.z;
      const len = Math.hypot(dx, dz) || 1;
      const push = (Math.abs(carState.speed) * 1.7 + 2) / b.mass;
      b.vx += (dx / len) * push;
      b.vz += (dz / len) * push;
      b.vyaw += (Math.random() - 0.5) * push * 0.45;
      b.resting = false;
      carState.speed *= 0.8;
      carState.x -= (dx / len) * 0.1;
      carState.z -= (dz / len) * 0.1;
    }
    if (!b.resting) {
      b.vx *= 0.96;
      b.vz *= 0.96;
      b.vyaw *= 0.96;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.yaw += b.vyaw * dt;
      if (Math.hypot(b.vx, b.vz) < 0.04) {
        b.vx = b.vz = b.vyaw = 0;
        b.resting = true;
      }
    }
    b.mesh.position.x = b.x;
    b.mesh.position.z = b.z;
    b.mesh.position.y = b.y;
    b.mesh.rotation.y = b.yaw;
  });

  // cinematic follow cam (share-image angle: low-ish 3/4)
  const back = 9;
  const height = 5.2;
  const side = 3.5;
  const ideal = new THREE.Vector3(
    carState.x - Math.sin(carState.yaw) * back + Math.cos(carState.yaw) * side,
    height + groundY + carState.hop * 0.3,
    carState.z - Math.cos(carState.yaw) * back - Math.sin(carState.yaw) * side
  );
  camPos.lerp(ideal, 1 - Math.exp(-2.8 * dt));
  camera.position.copy(camPos);
  camLook.set(carState.x, 1.2 + groundY + carState.hop, carState.z);
  camera.lookAt(camLook);

  sun.target.position.set(carState.x, 0, carState.z);
  sun.target.updateMatrixWorld();

  // gentle lantern flicker
  lampLight.intensity = 1.6 + Math.sin(now * 0.006) * 0.25;

  renderer.render(scene, camera);
}

resize();
addEventListener("resize", resize);
requestAnimationFrame(frame);
