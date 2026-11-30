(() => {
  const canvas = document.getElementById("scene");
  const listEl = document.getElementById("list");
  const cardKicker = document.getElementById("cardKicker");
  const cardName = document.getElementById("cardName");
  const cardInfo = document.getElementById("cardInfo");
  const resetBtn = document.getElementById("reset");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03040a);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 2000);

  // Lighting
  const sunLight = new THREE.PointLight(0xfff2d6, 3.6, 520, 0.9);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x4b5f87, 0.85));
  const rimLight = new THREE.DirectionalLight(0x6e9bff, 0.35);
  rimLight.position.set(-40, 60, -40);
  scene.add(rimLight);

  // Starfield
  (function addStars() {
    const count = 3000;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const r = 220 + Math.random() * 480;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = r * Math.cos(phi);
      const t = Math.random();
      if (t < 0.25) c.setHex(0x9ec5ff);
      else if (t < 0.45) c.setHex(0xffe0b2);
      else c.setHex(0xffffff);
      const b = 0.45 + Math.random() * 0.55;
      col[i * 3] = c.r * b;
      col[i * 3 + 1] = c.g * b;
      col[i * 3 + 2] = c.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 1.25, vertexColors: true, transparent: true, opacity: 0.92 });
    scene.add(new THREE.Points(geo, mat));
  })();

  // Asteroid belt between Mars & Jupiter
  const asteroidBelt = (function addAsteroids() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 24.8 + Math.random() * 3.8;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 1.1;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x9aa8c4, size: 0.24, transparent: true, opacity: 0.55 });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    return pts;
  })();

  function makePlanetTexture(baseHex, bandHexes, seed, isSun = false) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, cv.width, cv.height);

    let s = seed * 9301 + 49297;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    for (let i = 0; i < (isSun ? 60 : 34); i++) {
      const y = rand() * cv.height;
      const h = 4 + rand() * 22;
      ctx.fillStyle = bandHexes[i % bandHexes.length];
      ctx.globalAlpha = isSun ? 0.25 + rand() * 0.3 : 0.16 + rand() * 0.28;
      ctx.fillRect(0, y, cv.width, h);
    }
    for (let i = 0; i < (isSun ? 180 : 110); i++) {
      const x = rand() * cv.width;
      const y = rand() * cv.height;
      const r = 3 + rand() * 16;
      ctx.fillStyle = bandHexes[(i + 1) % bandHexes.length];
      ctx.globalAlpha = 0.12 + rand() * 0.2;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.7, r * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }

  function makeGlowTexture(stops) {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
    stops.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(cv);
  }

  function makeRingTexture(colors) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 16;
    const ctx = cv.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    colors.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 16);
    return new THREE.CanvasTexture(cv);
  }

  const BODIES = [
    {
      id: "sun",
      name: "Sun",
      kicker: "G-Type Main-Sequence Star",
      color: "#ff9b26",
      radius: 4.8,
      distance: 0,
      speed: 0,
      spin: 0.12,
      info: "Contains 99.86% of the Solar System's mass, radiating light and solar wind across all eight worlds.",
      bands: ["#ff6200", "#ffd56b", "#ffae2b", "#fff3b0"],
    },
    {
      id: "mercury",
      name: "Mercury",
      kicker: "Terrestrial · 0.39 AU",
      color: "#c2bbb0",
      radius: 0.85,
      distance: 8.8,
      speed: 0.72,
      spin: 0.3,
      angle: 0.6,
      info: "Smallest and innermost planet. A cratered iron-core world racing around the Sun every 88 days.",
      bands: ["#8d877e", "#dfd9cf", "#6f6a63"],
    },
    {
      id: "venus",
      name: "Venus",
      kicker: "Terrestrial · 0.72 AU",
      color: "#f0c879",
      radius: 1.35,
      distance: 12.6,
      speed: 0.52,
      spin: -0.15,
      angle: 2.3,
      info: "Shrouded in golden sulfuric acid clouds with a runaway greenhouse effect hotter than Mercury.",
      bands: ["#cc9543", "#fae2ad", "#b87c2d"],
    },
    {
      id: "earth",
      name: "Earth",
      kicker: "Terrestrial · 1.00 AU",
      color: "#3b9eff",
      radius: 1.48,
      distance: 17.2,
      speed: 0.4,
      spin: 0.75,
      angle: 4.1,
      moon: true,
      atmosphere: 0x5cb3ff,
      info: "Our blue marble — liquid oceans, breathable atmosphere, and a large stabilizing Moon.",
      bands: ["#228b54", "#6cc4ff", "#ffffff", "#1d5fbf"],
    },
    {
      id: "mars",
      name: "Mars",
      kicker: "Terrestrial · 1.52 AU",
      color: "#e6673c",
      radius: 1.12,
      distance: 21.8,
      speed: 0.31,
      spin: 0.65,
      angle: 5.5,
      info: "The Red Planet, home to Olympus Mons, Valles Marineris, and seasonal polar ice caps.",
      bands: ["#ad3c1d", "#f5966e", "#7a2914"],
    },
    {
      id: "jupiter",
      name: "Jupiter",
      kicker: "Gas Giant · 5.20 AU",
      color: "#dfa975",
      radius: 3.1,
      distance: 31.5,
      speed: 0.18,
      spin: 1.1,
      angle: 1.35,
      info: "Largest planet in the Solar System — swirling ammonia cloud bands and the Great Red Spot.",
      bands: ["#b86f3e", "#f7dec0", "#c94c38", "#8f512c"],
    },
    {
      id: "saturn",
      name: "Saturn",
      kicker: "Gas Giant · 9.58 AU",
      color: "#edd395",
      radius: 2.65,
      distance: 42.5,
      speed: 0.13,
      spin: 0.95,
      angle: 3.35,
      ring: { inner: 3.4, outer: 6.2, tilt: 0.46 },
      info: "Adorned by a vast, luminous icy ring system spanning hundreds of thousands of kilometers.",
      bands: ["#c9ab6b", "#faecc8", "#a8894f"],
    },
    {
      id: "uranus",
      name: "Uranus",
      kicker: "Ice Giant · 19.2 AU",
      color: "#76e4f0",
      radius: 1.95,
      distance: 53,
      speed: 0.09,
      spin: -0.7,
      angle: 5.05,
      ring: { inner: 2.5, outer: 3.1, tilt: 1.45, faint: true },
      info: "An ice giant rotating almost completely on its side, glowing with pale cyan methane clouds.",
      bands: ["#4eb9c7", "#b8f7ff", "#3e94a1"],
    },
    {
      id: "neptune",
      name: "Neptune",
      kicker: "Ice Giant · 30.1 AU",
      color: "#4375ff",
      radius: 1.9,
      distance: 62.5,
      speed: 0.07,
      spin: 0.78,
      angle: 2.1,
      info: "Deep cobalt ice giant swept by the fastest supersonic winds in the Solar System.",
      bands: ["#244bc4", "#7da4ff", "#1a3691"],
    },
  ];

  const pickables = [];
  const bodyObjects = [];
  const buttons = new Map();

  BODIES.forEach((b, idx) => {
    const group = new THREE.Group();
    scene.add(group);

    if (b.distance > 0) {
      const pts = [];
      const segs = 140;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * b.distance, 0, Math.sin(a) * b.distance));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: 0x6b88bd,
        transparent: true,
        opacity: 0.34,
      });
      scene.add(new THREE.Line(orbitGeo, orbitMat));
    }

    const geo = new THREE.SphereGeometry(b.radius, 48, 36);
    const tex = makePlanetTexture(b.color, b.bands, idx + 1, b.id === "sun");
    const mat =
      b.id === "sun"
        ? new THREE.MeshBasicMaterial({ map: tex })
        : new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.68,
            metalness: 0.08,
            emissive: new THREE.Color(b.color),
            emissiveIntensity: 0.09,
          });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.bodyId = b.id;
    group.add(mesh);
    pickables.push(mesh);

    if (b.id === "sun") {
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeGlowTexture([
            [0, "rgba(255,248,210,1)"],
            [0.24, "rgba(255,180,60,0.85)"],
            [0.52, "rgba(255,105,15,0.32)"],
            [1, "rgba(255,70,0,0)"],
          ]),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        })
      );
      glow.scale.set(24, 24, 1);
      group.add(glow);
    }

    if (b.atmosphere) {
      const atmo = new THREE.Mesh(
        new THREE.SphereGeometry(b.radius * 1.07, 36, 28),
        new THREE.MeshBasicMaterial({
          color: b.atmosphere,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        })
      );
      group.add(atmo);
    }

    if (b.ring) {
      const rGeo = new THREE.RingGeometry(b.ring.inner, b.ring.outer, 96);
      const pos = rGeo.attributes.position;
      const uv = rGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const r = Math.sqrt(x * x + y * y);
        const u = (r - b.ring.inner) / (b.ring.outer - b.ring.inner);
        uv.setXY(i, u, 0.5);
      }
      const rTex = b.ring.faint
        ? makeRingTexture([
            [0, "rgba(155,233,242,0)"],
            [0.4, "rgba(155,233,242,0.45)"],
            [1, "rgba(155,233,242,0)"],
          ])
        : makeRingTexture([
            [0, "rgba(220,198,150,0)"],
            [0.14, "rgba(235,214,168,0.85)"],
            [0.42, "rgba(205,178,130,0.65)"],
            [0.52, "rgba(40,35,30,0.12)"],
            [0.62, "rgba(242,226,186,0.9)"],
            [0.88, "rgba(205,180,136,0.55)"],
            [1, "rgba(205,180,136,0)"],
          ]);
      const rMat = new THREE.MeshBasicMaterial({
        map: rTex,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(rGeo, rMat);
      ringMesh.rotation.x = Math.PI / 2 - b.ring.tilt;
      group.add(ringMesh);
    }

    let moonPivot = null;
    if (b.moon) {
      moonPivot = new THREE.Group();
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 20, 16),
        new THREE.MeshStandardMaterial({ color: 0xd5dbe6, roughness: 0.85 })
      );
      moon.position.x = 2.6;
      moonPivot.add(moon);
      group.add(moonPivot);
    }

    bodyObjects.push({
      data: b,
      group,
      mesh,
      moonPivot,
      angle: b.angle ?? idx * 1.15,
    });

    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = `<span class="dot" style="background:${b.color};color:${b.color}"></span>${b.name}`;
    btn.addEventListener("click", () => focusBody(b.id));
    listEl.appendChild(btn);
    buttons.set(b.id, btn);
  });

  // Closer, dramatic default camera framing
  let selectedId = null;
  let yaw = 0.52;
  let pitch = 0.44;
  let distance = 74;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let targetDistance = distance;
  const lookTarget = new THREE.Vector3(0, 0, 0);
  const desiredLook = new THREE.Vector3(0, 0, 0);

  function focusBody(id) {
    selectedId = id;
    const obj = bodyObjects.find((o) => o.data.id === id);
    buttons.forEach((btn, key) => btn.classList.toggle("active", key === id));
    if (!obj) {
      cardKicker.textContent = "Overview";
      cardName.textContent = "The Solar System";
      cardInfo.textContent = "Eight planets orbit the Sun. Click a planet to fly to it.";
      targetDistance = 74;
      targetPitch = 0.44;
      return;
    }
    cardKicker.textContent = obj.data.kicker;
    cardName.textContent = obj.data.name;
    cardInfo.textContent = obj.data.info;
    targetDistance = Math.max(obj.data.radius * 4.0, 5.8);
    targetPitch = 0.28;
  }

  resetBtn.addEventListener("click", () => focusBody(null));

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener("pointerdown", (e) => {
    dragging = true;
    moved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.add("dragging");
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    lastX = e.clientX;
    lastY = e.clientY;
    targetYaw -= dx * 0.0055;
    targetPitch = Math.max(-1.25, Math.min(1.25, targetPitch + dy * 0.0055));
  });

  canvas.addEventListener("pointerup", (e) => {
    dragging = false;
    canvas.classList.remove("dragging");
    if (!moved) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0 && hits[0].object.userData.bodyId) {
        focusBody(hits[0].object.userData.bodyId);
      }
    }
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      targetDistance = Math.max(4, Math.min(240, targetDistance * (1 + e.deltaY * 0.001)));
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") focusBody(null);
  });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    asteroidBelt.rotation.y += dt * 0.025;

    bodyObjects.forEach((o) => {
      if (o.data.distance > 0) {
        o.angle += o.data.speed * dt * 0.42;
        o.group.position.set(Math.cos(o.angle) * o.data.distance, 0, Math.sin(o.angle) * o.data.distance);
      }
      o.mesh.rotation.y += o.data.spin * dt;
      if (o.moonPivot) o.moonPivot.rotation.y += dt * 1.5;
    });

    if (selectedId) {
      const targetObj = bodyObjects.find((o) => o.data.id === selectedId);
      if (targetObj) desiredLook.copy(targetObj.group.position);
    } else {
      desiredLook.set(0, 0, 0);
    }

    const ease = 1 - Math.exp(-dt * 6);
    lookTarget.lerp(desiredLook, ease);
    yaw += (targetYaw - yaw) * ease;
    pitch += (targetPitch - pitch) * ease;
    distance += (targetDistance - distance) * ease;

    camera.position.set(
      lookTarget.x + Math.cos(pitch) * Math.sin(yaw) * distance,
      lookTarget.y + Math.sin(pitch) * distance,
      lookTarget.z + Math.cos(pitch) * Math.cos(yaw) * distance
    );
    camera.lookAt(lookTarget);

    renderer.render(scene, camera);
  }

  animate();
})();
