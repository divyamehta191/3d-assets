(() => {
  const canvas = document.getElementById("scene");

  const WIDTH = 32;
  const BIRDS = WIDTH * WIDTH; // 1,024 birds
  const BOUNDS = 800;
  const BOUNDS_HALF = BOUNDS / 2;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const gl = renderer.getContext();
  const hasFloatRT =
    renderer.capabilities.isWebGL2 &&
    Boolean(gl.getExtension("EXT_color_buffer_float"));
  const texType = hasFloatRT ? THREE.FloatType : THREE.HalfFloatType;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 100, 1000);

  const camera = new THREE.PerspectiveCamera(75, 1, 1, 3000);
  camera.position.z = 350;

  // ---------- 1. GPGPU Ping-Pong Simulation Targets ----------
  const makeRT = () =>
    new THREE.WebGLRenderTarget(WIDTH, WIDTH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: texType,
      depthBuffer: false,
      stencilBuffer: false,
    });

  let posRead = makeRT();
  let posWrite = makeRT();
  let velRead = makeRT();
  let velWrite = makeRT();

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  simScene.add(simQuad);

  const passVS = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  // Initial position & velocity shaders
  const initPosMat = new THREE.ShaderMaterial({
    uniforms: { uSeed: { value: Math.random() * 100 } },
    vertexShader: passVS,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uSeed;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 id = floor(vUv * ${WIDTH}.0);
        float x = (hash(id + uSeed + 1.1) - 0.5) * ${BOUNDS}.0;
        float y = (hash(id + uSeed + 7.3) - 0.5) * ${BOUNDS}.0;
        float z = (hash(id + uSeed + 19.7) - 0.5) * ${BOUNDS}.0;
        float phase = hash(id + uSeed + 31.9) * 62.83;
        gl_FragColor = vec4(x, y, z, phase);
      }
    `,
  });

  const initVelMat = new THREE.ShaderMaterial({
    uniforms: { uSeed: { value: Math.random() * 100 + 50 } },
    vertexShader: passVS,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uSeed;

      float hash(vec2 p) {
        p = fract(p * vec2(234.56, 789.12));
        p += dot(p, p + 31.47);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 id = floor(vUv * ${WIDTH}.0);
        float vx = (hash(id + uSeed + 2.1) - 0.5) * 10.0;
        float vy = (hash(id + uSeed + 9.3) - 0.5) * 10.0;
        float vz = (hash(id + uSeed + 17.7) - 0.5) * 10.0;
        gl_FragColor = vec4(vx, vy, vz, 1.0);
      }
    `,
  });

  // Exact Three.js Boids Position Shader
  const posUniforms = {
    texturePosition: { value: null },
    textureVelocity: { value: null },
    time: { value: 0 },
    delta: { value: 0.016 },
  };

  const posUpdateMat = new THREE.ShaderMaterial({
    uniforms: posUniforms,
    vertexShader: passVS,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D texturePosition;
      uniform sampler2D textureVelocity;
      uniform float time;
      uniform float delta;

      void main() {
        vec4 tmpPos = texture2D(texturePosition, vUv);
        vec3 position = tmpPos.xyz;
        vec3 velocity = texture2D(textureVelocity, vUv).xyz;

        float phase = tmpPos.w;
        phase = mod(
          phase + delta +
          length(velocity.xz) * delta * 3.0 +
          max(velocity.y, 0.0) * delta * 6.0,
          62.83
        );

        gl_FragColor = vec4(position + velocity * delta * 15.0, phase);
      }
    `,
  });

  // Exact Three.js Boids Velocity Shader (Separation, Alignment, Cohesion, Predator)
  const velUniforms = {
    texturePosition: { value: null },
    textureVelocity: { value: null },
    time: { value: 0 },
    delta: { value: 0.016 },
    separationDistance: { value: 20.0 },
    alignmentDistance: { value: 20.0 },
    cohesionDistance: { value: 20.0 },
    freedomFactor: { value: 0.75 },
    predator: { value: new THREE.Vector3(10000, 10000, 0) },
  };

  const velUpdateMat = new THREE.ShaderMaterial({
    uniforms: velUniforms,
    vertexShader: passVS,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D texturePosition;
      uniform sampler2D textureVelocity;
      uniform float time;
      uniform float delta;
      uniform float separationDistance;
      uniform float alignmentDistance;
      uniform float cohesionDistance;
      uniform float freedomFactor;
      uniform vec3 predator;

      const float width = ${WIDTH}.0;
      const float height = ${WIDTH}.0;
      const float PI = 3.141592653589793;
      const float PI_2 = PI * 2.0;
      const float UPPER_BOUNDS = ${BOUNDS_HALF}.0;
      const float SPEED_LIMIT = 9.0;

      void main() {
        float zoneRadius = separationDistance + alignmentDistance + cohesionDistance;
        float separationThresh = separationDistance / zoneRadius;
        float alignmentThresh = (separationDistance + alignmentDistance) / zoneRadius;
        float zoneRadiusSquared = zoneRadius * zoneRadius;

        vec3 selfPosition = texture2D(texturePosition, vUv).xyz;
        vec3 selfVelocity = texture2D(textureVelocity, vUv).xyz;

        vec3 velocity = selfVelocity;
        float limit = SPEED_LIMIT;

        // Move birds away from mouse predator
        vec3 dir = predator * UPPER_BOUNDS - selfPosition;
        dir.z = 0.0;
        float dist = length(dir);
        float distSquared = dist * dist;
        float preyRadius = 150.0;
        float preyRadiusSq = preyRadius * preyRadius;

        if (dist < preyRadius && dist > 0.001) {
          float f = (distSquared / preyRadiusSq - 1.0) * delta * 100.0;
          velocity += normalize(dir) * f;
          limit += 5.0;
        }

        // Attract flocks toward center
        dir = selfPosition;
        dist = length(dir);
        if (dist > 0.001) {
          dir.y *= 2.5;
          velocity -= normalize(dir) * delta * 5.0;
        }

        for (float y = 0.0; y < height; y += 1.0) {
          for (float x = 0.0; x < width; x += 1.0) {
            vec2 ref = vec2(x + 0.5, y + 0.5) / vec2(width, height);
            vec3 birdPosition = texture2D(texturePosition, ref).xyz;

            dir = birdPosition - selfPosition;
            dist = length(dir);
            if (dist < 0.0001) continue;

            distSquared = dist * dist;
            if (distSquared > zoneRadiusSquared) continue;

            float percent = distSquared / zoneRadiusSquared;

            if (percent < separationThresh) {
              // Separation
              float f = (separationThresh / percent - 1.0) * delta;
              velocity -= normalize(dir) * f;
            } else if (percent < alignmentThresh) {
              // Alignment
              float threshDelta = alignmentThresh - separationThresh;
              float adjustedPercent = (percent - separationThresh) / max(threshDelta, 0.0001);
              vec3 birdVelocity = texture2D(textureVelocity, ref).xyz;
              float bLen = length(birdVelocity);
              if (bLen > 0.0001) {
                float f = (0.5 - cos(adjustedPercent * PI_2) * 0.5 + 0.5) * delta;
                velocity += (birdVelocity / bLen) * f;
              }
            } else {
              // Cohesion
              float threshDelta = 1.0 - alignmentThresh;
              float adjustedPercent = threshDelta == 0.0 ? 1.0 : (percent - alignmentThresh) / threshDelta;
              float f = (0.5 - (cos(adjustedPercent * PI_2) * -0.5 + 0.5)) * delta;
              velocity += normalize(dir) * f;
            }
          }
        }

        float vLen = length(velocity);
        if (vLen > limit) {
          velocity = (velocity / vLen) * limit;
        }

        gl_FragColor = vec4(velocity, 1.0);
      }
    `,
  });

  function initSimulation() {
    initPosMat.uniforms.uSeed.value = Math.random() * 100;
    initVelMat.uniforms.uSeed.value = Math.random() * 100 + 50;

    simQuad.material = initPosMat;
    renderer.setRenderTarget(posRead);
    renderer.render(simScene, simCam);

    simQuad.material = initVelMat;
    renderer.setRenderTarget(velRead);
    renderer.render(simScene, simCam);

    renderer.setRenderTarget(null);
  }
  initSimulation();

  // ---------- 2. 1,024 Origami 3-Triangle Bird Geometry ----------
  function createBirdGeometry() {
    const trianglesPerBird = 3;
    const triangles = BIRDS * trianglesPerBird;
    const points = triangles * 3;

    const vertices = new THREE.BufferAttribute(new Float32Array(points * 3), 3);
    const birdColors = new THREE.BufferAttribute(new Float32Array(points * 3), 3);
    const references = new THREE.BufferAttribute(new Float32Array(points * 2), 2);
    const birdVertex = new THREE.BufferAttribute(new Float32Array(points), 1);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", vertices);
    geo.setAttribute("birdColor", birdColors);
    geo.setAttribute("reference", references);
    geo.setAttribute("birdVertex", birdVertex);

    let v = 0;
    function pushVerts() {
      for (let i = 0; i < arguments.length; i++) {
        vertices.array[v++] = arguments[i];
      }
    }

    const wingsSpan = 20;
    for (let f = 0; f < BIRDS; f++) {
      // Body
      pushVerts(0, -0, -20, 0, 4, -20, 0, 0, 30);
      // Left Wing
      pushVerts(0, 0, -15, -wingsSpan, 0, 0, 0, 0, 15);
      // Right Wing
      pushVerts(0, 0, 15, wingsSpan, 0, 0, 0, 0, -15);
    }

    for (let i = 0; i < triangles * 3; i++) {
      const triangleIndex = ~~(i / 3);
      const birdIndex = ~~(triangleIndex / trianglesPerBird);
      const x = (birdIndex % WIDTH) / WIDTH;
      const y = ~~(birdIndex / WIDTH) / WIDTH;

      const c = new THREE.Color(0x666666 + (~~(i / 9) / BIRDS) * 0x666666);

      birdColors.array[i * 3 + 0] = c.r;
      birdColors.array[i * 3 + 1] = c.g;
      birdColors.array[i * 3 + 2] = c.b;

      references.array[i * 2] = x + 0.5 / WIDTH;
      references.array[i * 2 + 1] = y + 0.5 / WIDTH;

      birdVertex.array[i] = i % 9;
    }

    geo.scale(0.2, 0.2, 0.2);
    return geo;
  }

  const birdUniforms = {
    texturePosition: { value: posRead.texture },
    textureVelocity: { value: velRead.texture },
    uTintNear: { value: new THREE.Color(0x282828) },
    uTintFar: { value: new THREE.Color(0xd8d8d8) },
  };

  const birdMat = new THREE.ShaderMaterial({
    uniforms: birdUniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 reference;
      attribute float birdVertex;
      attribute vec3 birdColor;

      uniform sampler2D texturePosition;
      uniform sampler2D textureVelocity;

      varying vec3 vColor;
      varying float vDepth;

      void main() {
        vec4 tmpPos = texture2D(texturePosition, reference);
        vec3 pos = tmpPos.xyz;
        vec3 velRaw = texture2D(textureVelocity, reference).xyz;
        vec3 velocity = normalize(length(velRaw) > 0.0001 ? velRaw : vec3(0.0, 0.0, 1.0));

        vec3 newPosition = position;
        if (birdVertex == 4.0 || birdVertex == 7.0) {
          newPosition.y = sin(tmpPos.w) * 5.0;
        }

        newPosition = mat3(modelMatrix) * newPosition;

        velocity.z *= -1.0;
        float xz = max(length(velocity.xz), 0.0001);
        float x = sqrt(max(1.0 - velocity.y * velocity.y, 0.0));

        float cosry = velocity.x / xz;
        float sinry = velocity.z / xz;

        float cosrz = x;
        float sinrz = velocity.y;

        mat3 maty = mat3(
          cosry, 0.0, -sinry,
          0.0,   1.0,  0.0,
          sinry, 0.0,  cosry
        );

        mat3 matz = mat3(
          cosrz,  sinrz, 0.0,
         -sinrz,  cosrz, 0.0,
          0.0,    0.0,   1.0
        );

        newPosition = maty * matz * newPosition;
        newPosition += pos;

        vec4 mvPos = viewMatrix * vec4(newPosition, 1.0);
        vDepth = clamp((-mvPos.z - 100.0) / 750.0, 0.0, 1.0);
        vColor = birdColor;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vColor;
      varying float vDepth;
      uniform vec3 uTintNear;
      uniform vec3 uTintFar;

      void main() {
        vec3 col = mix(uTintNear * (0.65 + 0.55 * vColor.r), uTintFar, vDepth);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const birdMesh = new THREE.Mesh(createBirdGeometry(), birdMat);
  birdMesh.rotation.y = Math.PI / 2;
  birdMesh.frustumCulled = false;
  scene.add(birdMesh);

  // ---------- 3. Pointer Predator + Optional Drag Orbit ----------
  let mouseX = 10000;
  let mouseY = 10000;
  const orbit = {
    azimuth: 0,
    elevation: 0,
    distance: 350,
    targetAzimuth: 0,
    targetElevation: 0,
    targetDistance: 350,
    dragging: false,
    lastX: 0,
    lastY: 0,
  };

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    orbit.dragging = true;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
  });

  canvas.addEventListener("pointermove", (e) => {
    const hw = window.innerWidth / 2;
    const hh = window.innerHeight / 2;
    mouseX = e.clientX - hw;
    mouseY = e.clientY - hh;

    if (orbit.dragging) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      orbit.targetAzimuth -= dx * 0.005;
      orbit.targetElevation = Math.max(-1.2, Math.min(1.2, orbit.targetElevation + dy * 0.0045));
    }
  });

  const endDrag = () => {
    orbit.dragging = false;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      orbit.targetDistance = Math.max(120, Math.min(720, orbit.targetDistance + e.deltaY * 0.25));
    },
    { passive: false }
  );

  // ---------- 4. Controls Wiring ----------
  const toggleBtn = document.getElementById("toggle-gui");
  const guiBody = document.getElementById("gui-body");
  toggleBtn.addEventListener("click", () => {
    const hidden = guiBody.hasAttribute("hidden");
    if (hidden) {
      guiBody.removeAttribute("hidden");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      guiBody.setAttribute("hidden", "");
      toggleBtn.setAttribute("aria-expanded", "false");
    }
  });

  const bindRange = (id, valId, digits, cb) => {
    const el = document.getElementById(id);
    const out = document.getElementById(valId);
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      out.textContent = v.toFixed(digits);
      cb(v);
    });
  };

  bindRange("separation", "separationVal", 0, (v) => (velUniforms.separationDistance.value = v));
  bindRange("alignment", "alignmentVal", 0, (v) => (velUniforms.alignmentDistance.value = v));
  bindRange("cohesion", "cohesionVal", 0, (v) => (velUniforms.cohesionDistance.value = v));
  bindRange("freedom", "freedomVal", 2, (v) => (velUniforms.freedomFactor.value = v));

  const THEMES = {
    classic: { bg: "#ffffff", near: "#242424", far: "#e4e4e4", dark: false },
    dusk: { bg: "#f8c9a0", near: "#2b192e", far: "#f5be95", dark: false },
    night: { bg: "#080b18", near: "#9bd8ff", far: "#141d38", dark: true },
  };

  document.getElementById("theme").addEventListener("change", (e) => {
    const t = THEMES[e.target.value] || THEMES.classic;
    scene.background.set(t.bg);
    scene.fog.color.set(t.bg);
    birdUniforms.uTintNear.value.set(t.near);
    birdUniforms.uTintFar.value.set(t.far);
    document.body.classList.toggle("dark", t.dark);
  });

  document.getElementById("scatter-btn").addEventListener("click", initSimulation);

  // ---------- 5. Resize ----------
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

  // ---------- 6. Animation Loop ----------
  let last = performance.now();

  const animate = () => {
    requestAnimationFrame(animate);
    const now = performance.now();
    let delta = (now - last) / 1000;
    if (delta > 1) delta = 1;
    last = now;

    // Smooth camera orbit
    const damp = 1 - Math.exp(-delta * 6.5);
    orbit.azimuth += (orbit.targetAzimuth - orbit.azimuth) * damp;
    orbit.elevation += (orbit.targetElevation - orbit.elevation) * damp;
    orbit.distance += (orbit.targetDistance - orbit.distance) * damp;

    const cosEl = Math.cos(orbit.elevation);
    camera.position.set(
      Math.sin(orbit.azimuth) * cosEl * orbit.distance,
      Math.sin(orbit.elevation) * orbit.distance,
      Math.cos(orbit.azimuth) * cosEl * orbit.distance
    );
    camera.lookAt(0, 0, 0);

    // Update predator position from cursor
    velUniforms.time.value = now;
    velUniforms.delta.value = delta;
    velUniforms.predator.value.set(
      (0.5 * mouseX) / Math.max(window.innerWidth / 2, 1),
      (-0.5 * mouseY) / Math.max(window.innerHeight / 2, 1),
      0
    );
    mouseX = 10000;
    mouseY = 10000;

    posUniforms.time.value = now;
    posUniforms.delta.value = delta;

    // Step 1: Compute new velocities on GPU
    velUniforms.texturePosition.value = posRead.texture;
    velUniforms.textureVelocity.value = velRead.texture;
    simQuad.material = velUpdateMat;
    renderer.setRenderTarget(velWrite);
    renderer.render(simScene, simCam);

    // Step 2: Compute new positions & wing-flap phase on GPU
    posUniforms.texturePosition.value = posRead.texture;
    posUniforms.textureVelocity.value = velWrite.texture;
    simQuad.material = posUpdateMat;
    renderer.setRenderTarget(posWrite);
    renderer.render(simScene, simCam);

    // Swap ping-pong targets
    let tmp = velRead;
    velRead = velWrite;
    velWrite = tmp;

    tmp = posRead;
    posRead = posWrite;
    posWrite = tmp;

    // Step 3: Render flock to screen
    birdUniforms.texturePosition.value = posRead.texture;
    birdUniforms.textureVelocity.value = velRead.texture;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  };

  animate();
})();
