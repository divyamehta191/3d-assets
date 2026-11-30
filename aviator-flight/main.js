/**
 * Aviator Flight — pure-code Three.js homage to "The Aviator" (Karim Maaloul)
 * Low-poly plane, sea, clouds, islands. No Blender / GLB.
 */
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setClearColor(0x68c3c0, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x68c3c0, 120, 380);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
camera.position.set(0, 55, 160);

function mat(color, opts = {}) {
  return new THREE.MeshPhongMaterial({
    color,
    flatShading: true,
    shininess: opts.shininess ?? 8,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
  });
}

const colors = {
  red: 0xf25346,
  white: 0xd8d0d1,
  brown: 0x59332e,
  pink: 0xf5986e,
  brownDark: 0x23190f,
  blue: 0x68c3c0,
  sea: 0x2a9d8f,
  green: 0x7abf4a,
  greenDark: 0x458a2e,
  sand: 0xe8c27a,
  cloud: 0xf7f3f0,
};

// lights
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a6a7a, 0.75));
const sun = new THREE.DirectionalLight(0xffffff, 0.95);
sun.position.set(150, 280, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -200;
sun.shadow.camera.right = 200;
sun.shadow.camera.top = 200;
sun.shadow.camera.bottom = -200;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 600;
scene.add(sun);

// ---- SEA (wavy cylinder ring style like The Aviator) ----
const seaGeo = new THREE.CylinderGeometry(600, 600, 40, 64, 12, true);
seaGeo.rotateX(-Math.PI / 2);
const seaPos = seaGeo.attributes.position;
const seaBase = new Float32Array(seaPos.count * 3);
for (let i = 0; i < seaPos.count; i++) {
  seaBase[i * 3] = seaPos.getX(i);
  seaBase[i * 3 + 1] = seaPos.getY(i);
  seaBase[i * 3 + 2] = seaPos.getZ(i);
}
const sea = new THREE.Mesh(seaGeo, mat(colors.sea, { shininess: 40 }));
sea.receiveShadow = true;
sea.position.y = -40;
scene.add(sea);

// ---- SKY dome ----
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(420, 24, 16),
  new THREE.MeshBasicMaterial({ color: 0x7fd4d1, side: THREE.BackSide })
);
scene.add(sky);

// ---- CLOUDS ----
const cloudGroup = new THREE.Group();
scene.add(cloudGroup);

function makeCloud() {
  const g = new THREE.Group();
  const n = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const s = 12 + Math.random() * 22;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(s, s * 0.7, s * 0.85),
      mat(colors.cloud)
    );
    m.position.set(i * 14 - (n * 7), Math.random() * 6, Math.random() * 10 - 5);
    m.rotation.y = Math.random() * Math.PI;
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

for (let i = 0; i < 28; i++) {
  const c = makeCloud();
  const a = (i / 28) * Math.PI * 2;
  const r = 180 + Math.random() * 160;
  c.position.set(Math.cos(a) * r, 40 + Math.random() * 70, Math.sin(a) * r);
  c.userData.speed = 0.02 + Math.random() * 0.04;
  c.userData.angle = a;
  c.userData.radius = r;
  cloudGroup.add(c);
}

// ---- ISLANDS ----
function makeIsland(size) {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(
    new THREE.ConeGeometry(size, size * 0.7, 7),
    mat(colors.sand)
  );
  rock.position.y = size * 0.15;
  rock.rotation.y = Math.random();
  rock.castShadow = true;
  rock.receiveShadow = true;
  g.add(rock);

  const top = new THREE.Mesh(
    new THREE.ConeGeometry(size * 0.85, size * 0.55, 7),
    mat(colors.green)
  );
  top.position.y = size * 0.45;
  top.castShadow = true;
  g.add(top);

  // trees
  const trees = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < trees; i++) {
    const trunk = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 8, 2.2),
      mat(colors.brown)
    );
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(6, 12, 6),
      mat(i % 2 ? colors.green : colors.greenDark)
    );
    const a = Math.random() * Math.PI * 2;
    const r = size * 0.25 + Math.random() * size * 0.25;
    trunk.position.set(Math.cos(a) * r, size * 0.55, Math.sin(a) * r);
    leaf.position.copy(trunk.position);
    leaf.position.y += 9;
    trunk.castShadow = true;
    leaf.castShadow = true;
    g.add(trunk, leaf);
  }
  return g;
}

const islands = new THREE.Group();
scene.add(islands);
for (let i = 0; i < 8; i++) {
  const island = makeIsland(28 + Math.random() * 22);
  const a = (i / 8) * Math.PI * 2 + 0.3;
  const r = 220 + (i % 3) * 40;
  island.position.set(Math.cos(a) * r, -20, Math.sin(a) * r);
  islands.add(island);
}

// ---- PLANE ----
const plane = new THREE.Group();
scene.add(plane);

const cabin = new THREE.Mesh(new THREE.BoxGeometry(36, 24, 42), mat(colors.red));
cabin.castShadow = true;
plane.add(cabin);

const engine = new THREE.Mesh(new THREE.BoxGeometry(18, 18, 18), mat(colors.white));
engine.position.z = 28;
engine.castShadow = true;
plane.add(engine);

const tail = new THREE.Mesh(new THREE.BoxGeometry(12, 18, 6), mat(colors.red));
tail.position.set(0, 12, -26);
tail.castShadow = true;
plane.add(tail);

const wing = new THREE.Mesh(new THREE.BoxGeometry(110, 3, 22), mat(colors.red));
wing.castShadow = true;
plane.add(wing);

const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(4, 10, 10), mat(colors.red));
wingTipL.position.set(-55, 4, 0);
plane.add(wingTipL);
const wingTipR = wingTipL.clone();
wingTipR.position.x = 55;
plane.add(wingTipR);

const propGroup = new THREE.Group();
propGroup.position.z = 38;
plane.add(propGroup);
const hub = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), mat(colors.brown));
propGroup.add(hub);
const blade1 = new THREE.Mesh(new THREE.BoxGeometry(4, 48, 2), mat(colors.brownDark));
const blade2 = blade1.clone();
blade2.rotation.z = Math.PI / 2;
propGroup.add(blade1, blade2);

const wheelGeo = new THREE.BoxGeometry(8, 16, 8);
const wheelL = new THREE.Mesh(wheelGeo, mat(colors.brownDark));
wheelL.position.set(-12, -16, 10);
plane.add(wheelL);
const wheelR = wheelL.clone();
wheelR.position.x = 12;
plane.add(wheelR);
const wheelF = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 6), mat(colors.brownDark));
wheelF.position.set(0, -12, 28);
plane.add(wheelF);

const pilot = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), mat(colors.brown));
pilot.position.set(0, 14, 2);
plane.add(pilot);
const hair = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 10), mat(colors.brownDark));
hair.position.set(0, 20, 2);
plane.add(hair);

plane.scale.setScalar(0.55);
plane.position.set(0, 55, 80);

// mouse steer
const mouse = { x: 0, y: 0 };
window.addEventListener("pointermove", (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / innerHeight) * 2 + 1;
});
window.addEventListener(
  "touchmove",
  (e) => {
    const t = e.touches[0];
    mouse.x = (t.clientX / innerWidth) * 2 - 1;
    mouse.y = -(t.clientY / innerHeight) * 2 + 1;
  },
  { passive: true }
);

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

const planeTarget = new THREE.Vector3();
const camTarget = new THREE.Vector3(0, 70, 160);
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const t = now * 0.001;
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;

  // sea waves
  for (let i = 0; i < seaPos.count; i++) {
    const x = seaBase[i * 3];
    const y = seaBase[i * 3 + 1];
    const z = seaBase[i * 3 + 2];
    const wave =
      Math.sin(x * 0.04 + t * 1.4) * 3.5 +
      Math.sin(z * 0.05 + t * 1.1) * 2.5 +
      Math.sin((x + z) * 0.02 + t * 0.7) * 2;
    seaPos.setXYZ(i, x, y + wave * 0.15, z + wave * 0.02);
  }
  seaPos.needsUpdate = true;
  seaGeo.computeVertexNormals();
  sea.rotation.z += dt * 0.04;

  // clouds drift
  cloudGroup.children.forEach((c) => {
    c.userData.angle += c.userData.speed * dt;
    c.position.x = Math.cos(c.userData.angle) * c.userData.radius;
    c.position.z = Math.sin(c.userData.angle) * c.userData.radius;
  });

  // plane flight path + mouse
  const orbit = t * 0.22;
  const baseX = Math.sin(orbit) * 40;
  const baseZ = 70 + Math.cos(orbit * 0.7) * 20;
  const baseY = 42 + Math.sin(orbit * 1.3) * 8;

  planeTarget.set(
    baseX + mouse.x * 50,
    baseY + mouse.y * 28,
    baseZ
  );
  plane.position.lerp(planeTarget, 1 - Math.exp(-3 * dt));

  const bank = (planeTarget.x - plane.position.x) * 0.04;
  const pitch = (plane.position.y - planeTarget.y) * 0.03;
  plane.rotation.z = THREE.MathUtils.lerp(plane.rotation.z, -bank * 8 - mouse.x * 0.35, 0.08);
  plane.rotation.x = THREE.MathUtils.lerp(plane.rotation.x, pitch * 4 + mouse.y * 0.15, 0.08);
  plane.rotation.y = THREE.MathUtils.lerp(plane.rotation.y, mouse.x * 0.25, 0.06);

  propGroup.rotation.z += dt * 28;

  // camera follows — classic Aviator framing (plane mid, sea below)
  camTarget.set(plane.position.x * 0.4, 48 + plane.position.y * 0.15, plane.position.z + 95);
  camera.position.lerp(camTarget, 1 - Math.exp(-2.4 * dt));
  camera.lookAt(plane.position.x * 0.5, 10, plane.position.z - 40);

  renderer.render(scene, camera);
}

resize();
addEventListener("resize", resize);
requestAnimationFrame(frame);
