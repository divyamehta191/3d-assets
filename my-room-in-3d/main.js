(() => {
  const canvas = document.getElementById("scene");
  const tooltip = document.getElementById("tooltip");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#111324");
  scene.fog = new THREE.FogExp2("#111324", 0.022);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);

  // ---------- Procedural Canvas Textures ----------
  function makeWoodTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#8a6242";
    ctx.fillRect(0, 0, 512, 512);

    const planks = 8;
    const plankH = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      const shade = (i % 3) * 7 - 7;
      ctx.fillStyle = `rgb(${136 + shade}, ${96 + shade * 0.7}, ${64 + shade * 0.5})`;
      ctx.fillRect(0, y, 512, plankH - 2);

      // Wood grain lines
      for (let g = 0; g < 18; g++) {
        ctx.strokeStyle = `rgba(55, 34, 18, ${0.06 + (g % 3) * 0.025})`;
        ctx.lineWidth = 1 + (g % 2);
        ctx.beginPath();
        const gy = y + (g / 18) * plankH;
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(170, gy + Math.sin(g + i) * 3, 340, gy - Math.cos(g) * 3, 512, gy);
        ctx.stroke();
      }

      // Plank seams
      ctx.fillStyle = "rgba(38, 24, 14, 0.45)";
      ctx.fillRect(0, y + plankH - 2, 512, 2);
      const jointX = ((i * 173 + 90) % 420) + 40;
      ctx.fillRect(jointX, y, 2, plankH);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.2, 2.2);
    if ("colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeRugTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#2b2f47";
    ctx.fillRect(0, 0, 512, 512);

    // Cozy geometric weave
    ctx.strokeStyle = "rgba(255, 224, 185, 0.14)";
    ctx.lineWidth = 4;
    for (let i = -512; i < 1024; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 512, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + 512, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
    }

    ctx.strokeStyle = "#e8c49a";
    ctx.lineWidth = 10;
    ctx.strokeRect(22, 22, 468, 468);
    ctx.strokeStyle = "rgba(155, 107, 255, 0.55)";
    ctx.lineWidth = 3;
    ctx.strokeRect(38, 38, 436, 436);

    const tex = new THREE.CanvasTexture(c);
    if ("colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makePosterTexture(variant) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 340;
    const ctx = c.getContext("2d");

    if (variant === 0) {
      const grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0, "#1c1338");
      grad.addColorStop(0.55, "#6b2868");
      grad.addColorStop(1, "#ff8b52");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 340);

      // Sun & synthwave horizon
      ctx.fillStyle = "#ffe09e";
      ctx.beginPath();
      ctx.arc(128, 150, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#19112e";
      ctx.beginPath();
      ctx.moveTo(0, 260);
      ctx.lineTo(75, 190);
      ctx.lineTo(145, 240);
      ctx.lineTo(205, 175);
      ctx.lineTo(256, 235);
      ctx.lineTo(256, 340);
      ctx.lineTo(0, 340);
      ctx.fill();
    } else {
      ctx.fillStyle = "#131728";
      ctx.fillRect(0, 0, 256, 340);
      ctx.strokeStyle = "#5ee7ff";
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(128, 155, 22 + i * 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ff78b4";
      ctx.beginPath();
      ctx.arc(128, 155, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "600 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(variant === 0 ? "HORIZON 04" : "ORBIT LAB", 128, 312);

    const tex = new THREE.CanvasTexture(c);
    if ("colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Live animated monitor CanvasTexture (3 switchable modes)
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 256;
  const screenCtx = screenCanvas.getContext("2d");
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  if ("colorSpace" in screenTexture) screenTexture.colorSpace = THREE.SRGBColorSpace;

  let screenMode = 0; // 0 = Code IDE, 1 = 3D Wireframe Cube, 2 = Audio Equalizer
  function updateMonitorCanvas(t) {
    const ctx = screenCtx;
    ctx.fillStyle = "#0b0e1a";
    ctx.fillRect(0, 0, 512, 256);

    // Top bar
    ctx.fillStyle = "#151a2e";
    ctx.fillRect(0, 0, 512, 22);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(14 + i * 14, 11, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    if (screenMode === 0) {
      // Sidebar
      ctx.fillStyle = "#101425";
      ctx.fillRect(0, 22, 86, 234);
      const colors = ["#9b6bff", "#4de2ff", "#ffb86c", "#ff79c6", "#50fa7b"];
      for (let i = 0; i < 11; i++) {
        const y = 38 + i * 19;
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(14, y, 42 + ((i * 19) % 24), 6);

        const indent = ((i % 4) === 1 || (i % 4) === 2) ? 24 : 0;
        const w1 = 44 + ((i * 37) % 68);
        const w2 = 58 + ((i * 53) % 130);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(102 + indent, y, w1, 7);
        ctx.fillStyle = "rgba(218, 228, 255, 0.72)";
        ctx.fillRect(102 + indent + w1 + 10, y, w2, 7);
      }
      // Blinking cursor
      if (Math.floor(t * 2.5) % 2 === 0) {
        ctx.fillStyle = "#4de2ff";
        ctx.fillRect(265, 132, 7, 11);
      }

      // Mini 3D preview box on right
      ctx.fillStyle = "#12172b";
      ctx.fillRect(364, 34, 134, 206);
      ctx.strokeStyle = "rgba(155, 107, 255, 0.55)";
      ctx.lineWidth = 2;
      ctx.strokeRect(364, 34, 134, 206);
      const cx = 431;
      const cy = 136;
      ctx.strokeStyle = "#4de2ff";
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = t * 1.4 + (i * Math.PI) / 3;
        const x = cx + Math.cos(a) * 34;
        const y = cy + Math.sin(a) * 26;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (screenMode === 1) {
      // Rotating wireframe 3D cube projection
      const cx = 256;
      const cy = 142;
      const verts = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      ];
      const edges = [
        [0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7],
      ];
      const projected = verts.map(([x, y, z]) => {
        const ay = t * 1.1;
        const ax = t * 0.7;
        const x1 = x * Math.cos(ay) - z * Math.sin(ay);
        const z1 = x * Math.sin(ay) + z * Math.cos(ay);
        const y2 = y * Math.cos(ax) - z1 * Math.sin(ax);
        const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
        const scale = 190 / (z2 + 3.4);
        return [cx + x1 * scale, cy + y2 * scale];
      });
      ctx.strokeStyle = "#4de2ff";
      ctx.lineWidth = 2.5;
      edges.forEach(([a, b]) => {
        ctx.beginPath();
        ctx.moveTo(projected[a][0], projected[a][1]);
        ctx.lineTo(projected[b][0], projected[b][1]);
        ctx.stroke();
      });
    } else {
      // Live audio visualizer bars
      const bars = 26;
      const barW = 12;
      for (let i = 0; i < bars; i++) {
        const h = 24 + Math.abs(Math.sin(t * 3.4 + i * 0.55) * Math.cos(t * 1.7 - i * 0.3)) * 155;
        const grad = ctx.createLinearGradient(0, 232 - h, 0, 232);
        grad.addColorStop(0, "#4de2ff");
        grad.addColorStop(0.5, "#9b6bff");
        grad.addColorStop(1, "#ff4d94");
        ctx.fillStyle = grad;
        ctx.fillRect(36 + i * 17, 232 - h, barW, h);
      }
    }

    screenTexture.needsUpdate = true;
  }

  // ---------- Helper to build meshes with shadows ----------
  function addBox(parent, w, h, d, mat, x, y, z, shadow = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (shadow) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    parent.add(mesh);
    return mesh;
  }

  // ---------- Room Diorama Root ----------
  const room = new THREE.Group();
  scene.add(room);

  // Materials
  const woodTex = makeWoodTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.68,
    metalness: 0.04,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: "#2a2d43",
    roughness: 0.88,
    metalness: 0.02,
  });
  const wallOuterMat = new THREE.MeshStandardMaterial({
    color: "#1b1d2e",
    roughness: 0.92,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: "#d9d4cc",
    roughness: 0.65,
  });
  const deskWoodMat = new THREE.MeshStandardMaterial({
    color: "#b48258",
    roughness: 0.52,
    metalness: 0.05,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: "#222533",
    roughness: 0.38,
    metalness: 0.68,
  });
  const fabricBedMat = new THREE.MeshStandardMaterial({
    color: "#3f4668",
    roughness: 0.9,
  });
  const blanketMat = new THREE.MeshStandardMaterial({
    color: "#c86b58",
    roughness: 0.88,
  });
  const pillowMat = new THREE.MeshStandardMaterial({
    color: "#eae4dc",
    roughness: 0.85,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: "#3f8c5c",
    roughness: 0.62,
  });
  const potMat = new THREE.MeshStandardMaterial({
    color: "#d47e5c",
    roughness: 0.72,
  });

  // 1. Floor Base & Cutaway Walls
  const ROOM_SIZE = 7.4;
  const WALL_H = 4.3;
  const WALL_T = 0.28;

  // Subfloor slab
  addBox(room, ROOM_SIZE + 0.36, 0.34, ROOM_SIZE + 0.36, wallOuterMat, 0, -0.22, 0);
  // Wood top floor
  addBox(room, ROOM_SIZE, 0.08, ROOM_SIZE, floorMat, 0, -0.01, 0);

  // Back wall (-Z)
  addBox(room, ROOM_SIZE + WALL_T, WALL_H, WALL_T, wallMat, -WALL_T * 0.5, WALL_H * 0.5, -ROOM_SIZE * 0.5 - WALL_T * 0.5);
  // Left wall (-X) with window opening built from 4 segments
  const wx = -ROOM_SIZE * 0.5 - WALL_T * 0.5;
  // Below window
  addBox(room, WALL_T, 1.45, ROOM_SIZE, wallMat, wx, 0.725, 0);
  // Above window
  addBox(room, WALL_T, 0.85, ROOM_SIZE, wallMat, wx, WALL_H - 0.425, 0);
  // Left of window (toward back wall)
  addBox(room, WALL_T, 2.0, 2.3, wallMat, wx, 2.45, -ROOM_SIZE * 0.5 + 1.15);
  // Right of window (toward front)
  addBox(room, WALL_T, 2.0, 2.3, wallMat, wx, 2.45, ROOM_SIZE * 0.5 - 1.15);

  // Window frame & glowing sky pane
  const windowSkyMat = new THREE.MeshBasicMaterial({ color: "#19264f" });
  const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.0), windowSkyMat);
  windowPane.position.set(wx - 0.04, 2.45, 0);
  windowPane.rotation.y = Math.PI / 2;
  room.add(windowPane);

  // Window mullions & sill
  addBox(room, 0.36, 0.1, 2.96, trimMat, wx + 0.05, 1.45, 0);
  addBox(room, 0.32, 0.08, 2.96, trimMat, wx + 0.02, 3.45, 0);
  addBox(room, 0.32, 2.04, 0.08, trimMat, wx + 0.02, 2.45, -1.42);
  addBox(room, 0.32, 2.04, 0.08, trimMat, wx + 0.02, 2.45, 1.42);
  addBox(room, 0.1, 2.0, 0.06, trimMat, wx + 0.04, 2.45, 0);
  addBox(room, 0.1, 0.06, 2.8, trimMat, wx + 0.04, 2.45, 0);

  // Baseboards
  addBox(room, ROOM_SIZE, 0.18, 0.06, trimMat, 0, 0.12, -ROOM_SIZE * 0.5 + 0.03);
  addBox(room, 0.06, 0.18, ROOM_SIZE, trimMat, -ROOM_SIZE * 0.5 + 0.03, 0.12, 0);

  // Cozy Rug
  const rugMat = new THREE.MeshStandardMaterial({
    map: makeRugTexture(),
    roughness: 0.94,
  });
  addBox(room, 3.6, 0.03, 2.8, rugMat, 0.25, 0.045, 0.7);

  // 2. Developer Studio Desk (along back wall)
  const desk = new THREE.Group();
  desk.position.set(-0.55, 0, -2.75);
  room.add(desk);

  // Tabletop & legs
  addBox(desk, 3.8, 0.1, 1.45, deskWoodMat, 0, 1.32, 0);
  addBox(desk, 0.1, 1.3, 1.32, darkMetalMat, -1.78, 0.65, 0);
  addBox(desk, 0.1, 1.3, 1.32, darkMetalMat, 1.78, 0.65, 0);
  // Drawer unit under right side
  addBox(desk, 0.72, 1.15, 1.24, darkMetalMat, 1.32, 0.6, 0.02);
  for (let i = 0; i < 3; i++) {
    addBox(desk, 0.24, 0.03, 0.04, trimMat, 1.32, 0.28 + i * 0.34, 0.65, false);
  }

  // LED Strip behind desk
  const ledColor = new THREE.Color("#9b6bff");
  const ledMat = new THREE.MeshBasicMaterial({ color: ledColor });
  addBox(desk, 3.65, 0.045, 0.045, ledMat, 0, 1.31, -0.71, false);

  // Desk mat
  addBox(desk, 1.75, 0.015, 0.72, new THREE.MeshStandardMaterial({ color: "#191c29", roughness: 0.85 }), -0.15, 1.38, 0.22);

  // Ultrawide Monitor (clickable!)
  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(-0.15, 1.37, -0.25);
  desk.add(monitorGroup);

  addBox(monitorGroup, 0.44, 0.04, 0.32, darkMetalMat, 0, 0.02, 0);
  addBox(monitorGroup, 0.1, 0.45, 0.08, darkMetalMat, 0, 0.24, -0.06);
  addBox(monitorGroup, 1.72, 0.86, 0.07, darkMetalMat, 0, 0.76, 0);

  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.76), screenMat);
  screenMesh.position.set(0, 0.76, 0.038);
  screenMesh.userData = { interactive: "screen", label: "Click to switch monitor mode" };
  monitorGroup.add(screenMesh);

  // Studio Monitor Speakers (left & right of monitor)
  [-1.32, 1.02].forEach((sx) => {
    const sp = new THREE.Group();
    sp.position.set(sx, 1.37, -0.22);
    sp.rotation.y = sx < 0 ? 0.22 : -0.22;
    desk.add(sp);
    addBox(sp, 0.36, 0.52, 0.34, darkMetalMat, 0, 0.26, 0);
    const woofer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: "#e5b84b", roughness: 0.4, metalness: 0.3 })
    );
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(0, 0.18, 0.165);
    sp.add(woofer);
    const tweeter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20),
      new THREE.MeshStandardMaterial({ color: "#151722", roughness: 0.3 })
    );
    tweeter.rotation.x = Math.PI / 2;
    tweeter.position.set(0, 0.38, 0.165);
    sp.add(tweeter);
  });

  // Mechanical Keyboard + subtle LED bar + Mouse
  addBox(desk, 0.78, 0.045, 0.26, darkMetalMat, -0.2, 1.41, 0.28);
  addBox(desk, 0.72, 0.02, 0.21, new THREE.MeshStandardMaterial({ color: "#32374f", roughness: 0.6 }), -0.2, 1.438, 0.28);
  addBox(desk, 0.76, 0.012, 0.015, ledMat, -0.2, 1.392, 0.415, false);
  addBox(desk, 0.12, 0.04, 0.19, darkMetalMat, 0.38, 1.405, 0.29);

  // Steaming Coffee Mug
  const mugGroup = new THREE.Group();
  mugGroup.position.set(0.66, 1.37, 0.3);
  desk.add(mugGroup);
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.075, 0.18, 20),
    new THREE.MeshStandardMaterial({ color: "#efe6d8", roughness: 0.35 })
  );
  mug.position.y = 0.09;
  mug.castShadow = true;
  mugGroup.add(mug);
  const coffeeTop = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 16),
    new THREE.MeshStandardMaterial({ color: "#3a2113", roughness: 0.2 })
  );
  coffeeTop.rotation.x = -Math.PI / 2;
  coffeeTop.position.y = 0.165;
  mugGroup.add(coffeeTop);

  // Procedural rising steam wisps
  const STEAM_COUNT = 16;
  const steamGeo = new THREE.BufferGeometry();
  const steamPos = new Float32Array(STEAM_COUNT * 3);
  const steamPhase = new Float32Array(STEAM_COUNT);
  for (let i = 0; i < STEAM_COUNT; i++) {
    steamPhase[i] = i / STEAM_COUNT;
  }
  steamGeo.setAttribute("position", new THREE.BufferAttribute(steamPos, 3));
  const steamMat = new THREE.PointsMaterial({
    color: "#fff5e8",
    size: 0.12,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  mugGroup.add(steamPoints);

  // Articulated Desk Lamp (clickable!)
  const deskLampGroup = new THREE.Group();
  deskLampGroup.position.set(-1.55, 1.37, 0.25);
  desk.add(deskLampGroup);

  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 24), darkMetalMat);
  lampBase.position.y = 0.025;
  lampBase.castShadow = true;
  deskLampGroup.add(lampBase);

  const arm1 = addBox(deskLampGroup, 0.04, 0.62, 0.04, darkMetalMat, -0.06, 0.32, 0);
  arm1.rotation.z = 0.22;
  const arm2 = addBox(deskLampGroup, 0.036, 0.56, 0.036, darkMetalMat, 0.06, 0.78, 0);
  arm2.rotation.z = -0.68;

  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.19, 0.26, 24, 1, false),
    new THREE.MeshStandardMaterial({ color: "#e09f4c", roughness: 0.42, metalness: 0.2 })
  );
  lampShade.position.set(0.32, 0.94, 0);
  lampShade.rotation.z = -0.42;
  lampShade.castShadow = true;
  lampShade.userData = { interactive: "deskLamp", label: "Click to toggle desk lamp" };
  deskLampGroup.add(lampShade);

  const deskBulbMat = new THREE.MeshBasicMaterial({ color: "#ffe5a8" });
  const deskBulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), deskBulbMat);
  deskBulb.position.set(0.35, 0.87, 0);
  deskBulb.userData = { interactive: "deskLamp", label: "Click to toggle desk lamp" };
  deskLampGroup.add(deskBulb);

  const deskSpotLight = new THREE.PointLight("#ffbe6b", 3.6, 7.5, 1.8);
  deskSpotLight.position.set(0.38, 0.78, 0.05);
  deskSpotLight.castShadow = true;
  deskSpotLight.shadow.mapSize.set(512, 512);
  deskSpotLight.shadow.bias = -0.002;
  deskLampGroup.add(deskSpotLight);

  // 3. Swivel Office Chair (clickable!)
  const chairRoot = new THREE.Group();
  chairRoot.position.set(-0.62, 0, -1.22);
  room.add(chairRoot);

  // 5-star base
  for (let i = 0; i < 5; i++) {
    const leg = addBox(chairRoot, 0.06, 0.05, 0.44, darkMetalMat, 0, 0.08, 0);
    leg.rotation.y = (i * Math.PI * 2) / 5;
    leg.position.x = Math.sin(leg.rotation.y) * 0.22;
    leg.position.z = Math.cos(leg.rotation.y) * 0.22;
  }
  const chairPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.65, 16), darkMetalMat);
  chairPole.position.y = 0.4;
  chairRoot.add(chairPole);

  const chairSwivel = new THREE.Group();
  chairSwivel.position.y = 0.72;
  chairSwivel.rotation.y = 0.35;
  chairRoot.add(chairSwivel);

  const chairFabric = new THREE.MeshStandardMaterial({ color: "#2d324a", roughness: 0.78 });
  const seat = addBox(chairSwivel, 0.86, 0.13, 0.82, chairFabric, 0, 0, 0);
  const backrest = addBox(chairSwivel, 0.8, 0.96, 0.13, chairFabric, 0, 0.52, 0.36);
  backrest.rotation.x = 0.12;
  addBox(chairSwivel, 0.08, 0.32, 0.44, darkMetalMat, -0.44, 0.16, 0.04);
  addBox(chairSwivel, 0.08, 0.32, 0.44, darkMetalMat, 0.44, 0.16, 0.04);

  [seat, backrest].forEach((m) => {
    m.userData = { interactive: "chair", label: "Click to spin chair" };
  });

  // 4. Floating Wall Shelves + Books + Framed Posters (Back Wall)
  addBox(room, 2.35, 0.08, 0.4, deskWoodMat, -0.55, 3.12, -ROOM_SIZE * 0.5 + 0.2);
  addBox(room, 2.25, 0.025, 0.03, ledMat, -0.55, 3.07, -ROOM_SIZE * 0.5 + 0.03, false);

  // Colorful books on shelf
  const bookColors = ["#e06c75", "#e5c07b", "#61afef", "#c678dd", "#98c379", "#d19a66"];
  for (let i = 0; i < 7; i++) {
    const bh = 0.34 + (i % 3) * 0.07;
    addBox(
      room,
      0.085,
      bh,
      0.28,
      new THREE.MeshStandardMaterial({ color: bookColors[i % bookColors.length], roughness: 0.7 }),
      -1.45 + i * 0.095,
      3.16 + bh * 0.5,
      -ROOM_SIZE * 0.5 + 0.22
    );
  }

  // Mini glowing cube sculpture on shelf
  const miniSculpture = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshStandardMaterial({ color: "#e8ecff", emissive: "#5b44a8", emissiveIntensity: 0.65, roughness: 0.25, metalness: 0.4 })
  );
  miniSculpture.position.set(0.18, 3.36, -ROOM_SIZE * 0.5 + 0.22);
  room.add(miniSculpture);

  // Small shelf succulent
  const miniPot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.16, 16), potMat);
  miniPot.position.set(-0.4, 3.24, -ROOM_SIZE * 0.5 + 0.22);
  room.add(miniPot);
  const miniPlant = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), leafMat);
  miniPlant.position.set(-0.4, 3.38, -ROOM_SIZE * 0.5 + 0.22);
  room.add(miniPlant);

  // Framed wall posters
  [
    { x: 2.15, y: 2.55, variant: 0 },
    { x: -2.65, y: 2.55, variant: 1 },
  ].forEach(({ x, y, variant }) => {
    const frame = new THREE.Group();
    frame.position.set(x, y, -ROOM_SIZE * 0.5 + 0.04);
    room.add(frame);
    addBox(frame, 1.02, 1.32, 0.05, darkMetalMat, 0, 0, 0);
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 1.2),
      new THREE.MeshStandardMaterial({ map: makePosterTexture(variant), roughness: 0.5 })
    );
    art.position.z = 0.03;
    frame.add(art);
  });

  // 5. Cozy Bed + Nightstand + Glowing Bedside Lamp (Right side of room)
  const bed = new THREE.Group();
  bed.position.set(2.22, 0, 1.15);
  room.add(bed);

  // Wood frame & headboard
  addBox(bed, 2.35, 0.34, 3.35, deskWoodMat, 0, 0.22, 0);
  addBox(bed, 2.35, 1.15, 0.16, deskWoodMat, 0, 0.64, -1.62);
  // Mattress
  addBox(bed, 2.18, 0.32, 3.12, pillowMat, 0, 0.54, 0.05);
  // Duvet & folded throw blanket
  addBox(bed, 2.22, 0.34, 2.15, fabricBedMat, 0, 0.56, 0.54);
  addBox(bed, 2.24, 0.36, 0.65, blanketMat, 0, 0.57, 1.18);
  // Pillows
  const p1 = addBox(bed, 0.85, 0.22, 0.52, pillowMat, -0.5, 0.78, -1.14);
  p1.rotation.x = 0.22;
  const p2 = addBox(bed, 0.85, 0.22, 0.52, pillowMat, 0.5, 0.78, -1.14);
  p2.rotation.x = 0.22;

  // Nightstand & Bedside Lamp (clickable!)
  const nightstand = new THREE.Group();
  nightstand.position.set(2.55, 0, -1.35);
  room.add(nightstand);
  addBox(nightstand, 0.95, 0.86, 0.88, deskWoodMat, 0, 0.43, 0);
  addBox(nightstand, 0.78, 0.32, 0.04, new THREE.MeshStandardMaterial({ color: "#966844", roughness: 0.6 }), 0, 0.62, 0.44);
  addBox(nightstand, 0.22, 0.03, 0.05, darkMetalMat, 0, 0.62, 0.47, false);

  const bedLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 20), darkMetalMat);
  bedLampBase.position.set(0, 0.95, 0);
  bedLampBase.castShadow = true;
  nightstand.add(bedLampBase);

  const bedShadeMat = new THREE.MeshStandardMaterial({
    color: "#fff0d2",
    emissive: "#ffb357",
    emissiveIntensity: 0.95,
    roughness: 0.6,
  });
  const bedLampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.34, 24), bedShadeMat);
  bedLampShade.position.set(0, 1.24, 0);
  bedLampShade.castShadow = true;
  bedLampShade.userData = { interactive: "bedLamp", label: "Click to toggle bedside lamp" };
  nightstand.add(bedLampShade);

  const bedLight = new THREE.PointLight("#ffad5c", 3.2, 7.2, 1.8);
  bedLight.position.set(0, 1.28, 0);
  nightstand.add(bedLight);

  // 6. Tall Potted Floor Plant (Front-left corner)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(-2.75, 0, 2.45);
  room.add(plantGroup);

  const bigPot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.56, 20), potMat);
  bigPot.position.y = 0.28;
  bigPot.castShadow = true;
  bigPot.receiveShadow = true;
  plantGroup.add(bigPot);

  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.33, 18),
    new THREE.MeshStandardMaterial({ color: "#2d1e15", roughness: 1 })
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.55;
  plantGroup.add(soil);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stemH = 0.72 + (i % 3) * 0.26;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, stemH, 8), leafMat);
    stem.position.set(Math.cos(a) * 0.14, 0.52 + stemH * 0.42, Math.sin(a) * 0.14);
    stem.rotation.z = -Math.cos(a) * 0.32;
    stem.rotation.x = Math.sin(a) * 0.32;
    stem.castShadow = true;
    plantGroup.add(stem);

    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), leafMat);
    leaf.scale.set(1.2, 0.18, 0.78);
    leaf.position.set(Math.cos(a) * 0.34, 0.58 + stemH * 0.82, Math.sin(a) * 0.34);
    leaf.rotation.y = -a;
    leaf.rotation.z = -0.35;
    leaf.castShadow = true;
    plantGroup.add(leaf);
  }

  // 7. Ambient Floating Dust Motes
  const DUST_COUNT = 90;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustSeed = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 6.5;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 3.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 6.5;
    dustSeed[i] = Math.random() * Math.PI * 2;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: "#ffe7c2",
    size: 0.045,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  room.add(dustPoints);

  // ---------- Lighting Rig (Day / Sunset / Night) ----------
  const hemiLight = new THREE.HemisphereLight("#6f84c4", "#241e2f", 0.55);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight("#a8c2ff", 0.9);
  sunLight.position.set(-9, 10, 6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 30;
  sunLight.shadow.camera.left = -7;
  sunLight.shadow.camera.right = 7;
  sunLight.shadow.camera.top = 7;
  sunLight.shadow.camera.bottom = -7;
  sunLight.shadow.bias = -0.0012;
  scene.add(sunLight);

  const ledBounceLight = new THREE.PointLight(ledColor, 2.2, 6.8, 1.7);
  ledBounceLight.position.set(-0.55, 1.85, -3.1);
  room.add(ledBounceLight);

  const monitorGlowLight = new THREE.PointLight("#58c6ff", 1.25, 4.5, 2.0);
  monitorGlowLight.position.set(-0.7, 2.1, -2.5);
  room.add(monitorGlowLight);

  const LIGHT_PRESETS = {
    night: {
      bg: new THREE.Color("#0e1020"),
      windowSky: new THREE.Color("#141e42"),
      hemiSky: new THREE.Color("#6a7ec4"),
      hemiGround: new THREE.Color("#221b2e"),
      hemiIntensity: 0.48,
      sunColor: new THREE.Color("#88a8ff"),
      sunIntensity: 0.65,
      ledIntensity: 2.4,
      deskLampMul: 1.0,
      bedLampMul: 1.0,
    },
    sunset: {
      bg: new THREE.Color("#1f1629"),
      windowSky: new THREE.Color("#ff8b54"),
      hemiSky: new THREE.Color("#ffad7a"),
      hemiGround: new THREE.Color("#3a243b"),
      hemiIntensity: 0.72,
      sunColor: new THREE.Color("#ff9559"),
      sunIntensity: 1.85,
      ledIntensity: 1.5,
      deskLampMul: 0.85,
      bedLampMul: 0.85,
    },
    day: {
      bg: new THREE.Color("#232d42"),
      windowSky: new THREE.Color("#8fd4ff"),
      hemiSky: new THREE.Color("#e8f2ff"),
      hemiGround: new THREE.Color("#6b5c4d"),
      hemiIntensity: 1.15,
      sunColor: new THREE.Color("#fff5e3"),
      sunIntensity: 2.3,
      ledIntensity: 0.45,
      deskLampMul: 0.25,
      bedLampMul: 0.25,
    },
  };

  const state = {
    mode: "night",
    deskLampOn: true,
    bedLampOn: true,
    chairSpinVel: 0,
    targetLedColor: ledColor.clone(),
  };

  // ---------- Orbit Camera (Constrained Isometric Diorama View) ----------
  const DEFAULT_CAM = {
    azimuth: Math.PI * 0.25,
    elevation: 0.56,
    distance: 13.8,
  };

  const orbit = {
    azimuth: DEFAULT_CAM.azimuth,
    elevation: DEFAULT_CAM.elevation,
    distance: DEFAULT_CAM.distance,
    targetAzimuth: DEFAULT_CAM.azimuth,
    targetElevation: DEFAULT_CAM.elevation,
    targetDistance: DEFAULT_CAM.distance,
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  };

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    orbit.dragging = true;
    orbit.moved = false;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
  });

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const interactiveMeshes = [screenMesh, lampShade, deskBulb, bedLampShade, seat, backrest];

  canvas.addEventListener("pointermove", (e) => {
    pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;

    if (orbit.dragging) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) orbit.moved = true;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;

      // Constrain azimuth so cutaway walls never block the room
      orbit.targetAzimuth = Math.max(
        0.12,
        Math.min(Math.PI * 0.46, orbit.targetAzimuth - dx * 0.0055)
      );
      orbit.targetElevation = Math.max(
        0.22,
        Math.min(1.12, orbit.targetElevation + dy * 0.0045)
      );
      tooltip.hidden = true;
      return;
    }

    // Hover raycast for interactive props
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (hits.length > 0) {
      canvas.classList.add("pointer");
      tooltip.textContent = hits[0].object.userData.label;
      tooltip.style.left = `${e.clientX}px`;
      tooltip.style.top = `${e.clientY}px`;
      tooltip.hidden = false;
    } else {
      canvas.classList.remove("pointer");
      tooltip.hidden = true;
    }
  });

  const handleInteraction = (action) => {
    if (action === "deskLamp") {
      state.deskLampOn = !state.deskLampOn;
      document.getElementById("btn-desk-lamp").classList.toggle("active", state.deskLampOn);
    } else if (action === "bedLamp") {
      state.bedLampOn = !state.bedLampOn;
      document.getElementById("btn-bed-lamp").classList.toggle("active", state.bedLampOn);
    } else if (action === "screen") {
      screenMode = (screenMode + 1) % 3;
    } else if (action === "chair") {
      state.chairSpinVel = 9.5;
    }
  };

  canvas.addEventListener("pointerup", (e) => {
    if (!orbit.moved) {
      pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        handleInteraction(hits[0].object.userData.interactive);
      }
    }
    orbit.dragging = false;
  });

  canvas.addEventListener("pointercancel", () => {
    orbit.dragging = false;
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      orbit.targetDistance = Math.max(8.2, Math.min(20.5, orbit.targetDistance + e.deltaY * 0.008));
    },
    { passive: false }
  );

  // ---------- UI Wiring ----------
  const toggleBtn = document.getElementById("toggle-controls");
  const panel = document.getElementById("controls-panel");
  toggleBtn.addEventListener("click", () => {
    const isHidden = panel.hasAttribute("hidden");
    if (isHidden) {
      panel.removeAttribute("hidden");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      panel.setAttribute("hidden", "");
      toggleBtn.setAttribute("aria-expanded", "false");
    }
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });

  document.querySelectorAll(".swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".swatch").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.targetLedColor.set(btn.dataset.led);
      document.querySelector(".pill-btn .dot").style.background = btn.dataset.led;
      document.querySelector(".pill-btn .dot").style.boxShadow = `0 0 10px ${btn.dataset.led}`;
    });
  });

  document.getElementById("btn-desk-lamp").addEventListener("click", () => handleInteraction("deskLamp"));
  document.getElementById("btn-bed-lamp").addEventListener("click", () => handleInteraction("bedLamp"));
  document.getElementById("btn-screen").addEventListener("click", () => handleInteraction("screen"));
  document.getElementById("btn-chair").addEventListener("click", () => handleInteraction("chair"));
  document.getElementById("reset-view").addEventListener("click", () => {
    orbit.targetAzimuth = DEFAULT_CAM.azimuth;
    orbit.targetElevation = DEFAULT_CAM.elevation;
    orbit.targetDistance = DEFAULT_CAM.distance;
  });

  // ---------- Resize ----------
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  // ---------- Animation Loop ----------
  const clock = new THREE.Clock();
  const lookTarget = new THREE.Vector3(0, 1.45, 0);

  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // Camera damping
    const damp = 1 - Math.exp(-dt * 7);
    orbit.azimuth += (orbit.targetAzimuth - orbit.azimuth) * damp;
    orbit.elevation += (orbit.targetElevation - orbit.elevation) * damp;
    orbit.distance += (orbit.targetDistance - orbit.distance) * damp;

    const cosEl = Math.cos(orbit.elevation);
    camera.position.set(
      Math.sin(orbit.azimuth) * cosEl * orbit.distance,
      Math.sin(orbit.elevation) * orbit.distance + 1.1,
      Math.cos(orbit.azimuth) * cosEl * orbit.distance
    );
    camera.lookAt(lookTarget);

    // Subtle floating breathing on the diorama + sculpture spin
    room.position.y = Math.sin(t * 0.9) * 0.04;
    miniSculpture.rotation.y = t * 0.85;
    miniSculpture.rotation.x = Math.sin(t * 0.7) * 0.3;

    // Chair playful spin inertia
    if (Math.abs(state.chairSpinVel) > 0.01) {
      chairSwivel.rotation.y += state.chairSpinVel * dt;
      state.chairSpinVel *= Math.exp(-dt * 2.8);
    }

    // Smooth lighting transitions
    const preset = LIGHT_PRESETS[state.mode];
    const lDamp = 1 - Math.exp(-dt * 4.5);

    scene.background.lerp(preset.bg, lDamp);
    scene.fog.color.copy(scene.background);
    windowSkyMat.color.lerp(preset.windowSky, lDamp);
    hemiLight.color.lerp(preset.hemiSky, lDamp);
    hemiLight.groundColor.lerp(preset.hemiGround, lDamp);
    hemiLight.intensity += (preset.hemiIntensity - hemiLight.intensity) * lDamp;
    sunLight.color.lerp(preset.sunColor, lDamp);
    sunLight.intensity += (preset.sunIntensity - sunLight.intensity) * lDamp;

    ledColor.lerp(state.targetLedColor, lDamp);
    ledMat.color.copy(ledColor);
    ledBounceLight.color.copy(ledColor);
    ledBounceLight.intensity += (preset.ledIntensity - ledBounceLight.intensity) * lDamp;

    const targetDeskIntensity = state.deskLampOn ? 3.8 * preset.deskLampMul : 0;
    deskSpotLight.intensity += (targetDeskIntensity - deskSpotLight.intensity) * lDamp;
    deskBulbMat.color.set(state.deskLampOn ? "#ffe5a8" : "#3a3c48");

    const targetBedIntensity = state.bedLampOn ? 3.2 * preset.bedLampMul : 0;
    bedLight.intensity += (targetBedIntensity - bedLight.intensity) * lDamp;
    bedShadeMat.emissiveIntensity += ((state.bedLampOn ? 0.95 : 0.02) - bedShadeMat.emissiveIntensity) * lDamp;

    // Rising coffee steam
    const sArr = steamGeo.attributes.position.array;
    for (let i = 0; i < STEAM_COUNT; i++) {
      const p = (steamPhase[i] + t * 0.32) % 1;
      sArr[i * 3] = Math.sin(p * 7.0 + i) * 0.045 * p;
      sArr[i * 3 + 1] = 0.2 + p * 0.52;
      sArr[i * 3 + 2] = Math.cos(p * 6.0 + i) * 0.045 * p;
    }
    steamGeo.attributes.position.needsUpdate = true;

    // Floating dust motes
    const dArr = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST_COUNT; i++) {
      dArr[i * 3 + 1] += Math.sin(t * 0.6 + dustSeed[i]) * 0.0012;
    }
    dustGeo.attributes.position.needsUpdate = true;

    // Live monitor canvas update
    updateMonitorCanvas(t);

    renderer.render(scene, camera);
  };

  animate();
})();
