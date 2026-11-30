(() => {
  const canvas = document.getElementById("scene");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 1);
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const gl = renderer.getContext();
  const hasFloatRT =
    renderer.capabilities.isWebGL2 &&
    Boolean(gl.getExtension("EXT_color_buffer_float"));
  const texType = hasFloatRT ? THREE.FloatType : THREE.HalfFloatType;

  // 512 x 512 = 262,144 particles (exact 2^18 count from reference)
  const TEX_SIZE = 512;
  const PARTICLE_COUNT = TEX_SIZE * TEX_SIZE;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.1, 100);

  // ---------- 1. Three Attractors (exact positions & rotation axes) ----------
  const initialAttractors = [
    { pos: new THREE.Vector3(-1, 0, 0), axis: new THREE.Vector3(0, 1, 0) },
    { pos: new THREE.Vector3(1, 0, -0.5), axis: new THREE.Vector3(0, 1, 0) },
    { pos: new THREE.Vector3(0, 0.5, 1), axis: new THREE.Vector3(1, 0, -0.5).normalize() },
  ];

  const attractorPositions = initialAttractors.map((a) => a.pos.clone());
  const attractorAxes = initialAttractors.map((a) => a.axis.clone());

  const helpersRingGeo = new THREE.RingGeometry(1, 1.025, 36, 1, 0, Math.PI * 1.5);
  const helpersArrowGeo = new THREE.ConeGeometry(0.11, 0.4, 12, 1, false);
  const helpersMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });

  const gizmoRingGeo = new THREE.TorusGeometry(0.46, 0.008, 8, 48);
  const gizmoPickGeo = new THREE.SphereGeometry(0.52, 14, 14);
  const gizmoPickMat = new THREE.MeshBasicMaterial({ visible: false });

  const attractors = [];
  const pickMeshes = [];

  for (let i = 0; i < 3; i++) {
    const ref = new THREE.Object3D();
    ref.position.copy(attractorPositions[i]);
    ref.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), attractorAxes[i]);
    scene.add(ref);

    // Exact white spin ring + cone arrow helper
    const helper = new THREE.Group();
    helper.scale.setScalar(0.325);
    ref.add(helper);

    const ring = new THREE.Mesh(helpersRingGeo, helpersMat);
    ring.rotation.x = -Math.PI * 0.5;
    helper.add(ring);

    const arrow = new THREE.Mesh(helpersArrowGeo, helpersMat);
    arrow.position.set(1, 0, 0.2);
    arrow.rotation.x = Math.PI * 0.5;
    helper.add(arrow);

    // TransformControls-style RGB rotation/translate gizmo rings
    const gizmo = new THREE.Group();
    ref.add(gizmo);

    const ringX = new THREE.Mesh(
      gizmoRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xff3b52, transparent: true, opacity: 0.72 })
    );
    ringX.rotation.y = Math.PI * 0.5;
    gizmo.add(ringX);

    const ringY = new THREE.Mesh(
      gizmoRingGeo,
      new THREE.MeshBasicMaterial({ color: 0x35e06b, transparent: true, opacity: 0.72 })
    );
    ringY.rotation.x = Math.PI * 0.5;
    gizmo.add(ringY);

    const ringZ = new THREE.Mesh(
      gizmoRingGeo,
      new THREE.MeshBasicMaterial({ color: 0x458cff, transparent: true, opacity: 0.72 })
    );
    gizmo.add(ringZ);

    const outerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.54, 0.006, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
    );
    gizmo.add(outerHalo);

    const pickMesh = new THREE.Mesh(gizmoPickGeo, gizmoPickMat);
    pickMesh.userData.attractorIndex = i;
    ref.add(pickMesh);
    pickMeshes.push(pickMesh);

    attractors.push({
      index: i,
      position: attractorPositions[i],
      axis: attractorAxes[i],
      reference: ref,
      helper,
      gizmo,
      outerHalo,
      pickMesh,
    });
  }

  // ---------- 2. GPGPU Ping-Pong Simulation Targets ----------
  const makeSimTarget = () =>
    new THREE.WebGLRenderTarget(TEX_SIZE, TEX_SIZE, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: texType,
      depthBuffer: false,
      stencilBuffer: false,
    });

  let posRead = makeSimTarget();
  let posWrite = makeSimTarget();
  let velRead = makeSimTarget();
  let velWrite = makeSimTarget();

  const simScene = new THREE.Scene();
  const simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  simScene.add(simQuad);

  // Initial state generator shader (matches exact reference init compute)
  const initPosMat = new THREE.ShaderMaterial({
    uniforms: {
      uSeed: { value: Math.random() * 1000 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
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
        vec2 id = floor(vUv * ${TEX_SIZE}.0);
        float rx = hash(id + uSeed + 1.13);
        float ry = hash(id + uSeed + 17.41);
        float rz = hash(id + uSeed + 43.87);
        float rm = hash(id + uSeed + 91.23);

        vec3 basePos = (vec3(rx, ry, rz) - 0.5) * vec3(5.0, 0.2, 5.0);
        float massMul = mix(0.25, 1.0, rm);
        gl_FragColor = vec4(basePos, massMul);
      }
    `,
  });

  const initVelMat = new THREE.ShaderMaterial({
    uniforms: {
      uSeed: { value: Math.random() * 1000 + 500 },
    },
    vertexShader: initPosMat.vertexShader,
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
        vec2 id = floor(vUv * ${TEX_SIZE}.0);
        float phi = hash(id + uSeed + 3.7) * 6.2831853;
        float theta = hash(id + uSeed + 29.3) * 3.14159265;
        float sp = sin(phi);
        vec3 baseVel = vec3(sp * sin(theta), cos(phi), sp * cos(theta)) * 0.05;
        gl_FragColor = vec4(baseVel, length(baseVel));
      }
    `,
  });

  // Physics uniforms (exact defaults from reference)
  const simParams = {
    attractorMass: 1e7,
    particleGlobalMass: 1e4,
    maxSpeed: 8.0,
    velocityDamping: 0.1,
    spinningStrength: 2.75,
    scale: 0.008,
    boundHalfExtent: 8.0,
    controlsMode: "rotate",
    helperVisible: true,
  };

  // Velocity update shader
  const velUpdateMat = new THREE.ShaderMaterial({
    uniforms: {
      tPosition: { value: null },
      tVelocity: { value: null },
      uAttractorPos: { value: attractorPositions },
      uAttractorAxis: { value: attractorAxes },
      uAttractorMass: { value: simParams.attractorMass },
      uParticleGlobalMass: { value: simParams.particleGlobalMass },
      uSpinningStrength: { value: simParams.spinningStrength },
      uMaxSpeed: { value: simParams.maxSpeed },
      uVelocityDamping: { value: simParams.velocityDamping },
      uDelta: { value: 1 / 60 },
    },
    vertexShader: initPosMat.vertexShader,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D tPosition;
      uniform sampler2D tVelocity;
      uniform vec3 uAttractorPos[3];
      uniform vec3 uAttractorAxis[3];
      uniform float uAttractorMass;
      uniform float uParticleGlobalMass;
      uniform float uSpinningStrength;
      uniform float uMaxSpeed;
      uniform float uVelocityDamping;
      uniform float uDelta;

      const float G = 6.67e-11;

      void main() {
        vec4 posData = texture2D(tPosition, vUv);
        vec3 pos = posData.xyz;
        float massMul = posData.w;
        float particleMass = massMul * uParticleGlobalMass;

        vec3 vel = texture2D(tVelocity, vUv).xyz;
        vec3 force = vec3(0.0);

        for (int i = 0; i < 3; i++) {
          vec3 toAttractor = uAttractorPos[i] - pos;
          float dist = max(length(toAttractor), 0.06);
          vec3 dir = toAttractor / dist;

          float gravityStrength = (uAttractorMass * particleMass * G) / (dist * dist);
          force += dir * gravityStrength;

          vec3 spinningForce = uAttractorAxis[i] * gravityStrength * uSpinningStrength;
          force += cross(spinningForce, toAttractor);
        }

        vel += force * uDelta;
        float speed = length(vel);
        if (speed > uMaxSpeed) {
          vel = (vel / speed) * uMaxSpeed;
          speed = uMaxSpeed;
        }
        vel *= (1.0 - uVelocityDamping);

        gl_FragColor = vec4(vel, length(vel));
      }
    `,
  });

  // Position update shader (with exact box-loop wrap)
  const posUpdateMat = new THREE.ShaderMaterial({
    uniforms: {
      tPosition: { value: null },
      tVelocity: { value: null },
      uBoundHalfExtent: { value: simParams.boundHalfExtent },
      uDelta: { value: 1 / 60 },
    },
    vertexShader: initPosMat.vertexShader,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D tPosition;
      uniform sampler2D tVelocity;
      uniform float uBoundHalfExtent;
      uniform float uDelta;

      void main() {
        vec4 posData = texture2D(tPosition, vUv);
        vec3 pos = posData.xyz;
        vec3 vel = texture2D(tVelocity, vUv).xyz;

        pos += vel * uDelta;

        float halfExtent = uBoundHalfExtent * 0.5;
        pos = mod(pos + halfExtent, uBoundHalfExtent) - halfExtent;

        gl_FragColor = vec4(pos, posData.w);
      }
    `,
  });

  const resetParticles = () => {
    initPosMat.uniforms.uSeed.value = Math.random() * 1000;
    initVelMat.uniforms.uSeed.value = Math.random() * 1000 + 500;

    simQuad.material = initPosMat;
    renderer.setRenderTarget(posRead);
    renderer.render(simScene, simCamera);

    simQuad.material = initVelMat;
    renderer.setRenderTarget(velRead);
    renderer.render(simScene, simCamera);

    renderer.setRenderTarget(null);
  };

  resetParticles();

  // ---------- 3. Particle Points Render Mesh ----------
  const pGeo = new THREE.BufferGeometry();
  const dummyPos = new Float32Array(PARTICLE_COUNT * 3);
  const refs = new Float32Array(PARTICLE_COUNT * 2);

  let idx = 0;
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      refs[idx * 2] = (x + 0.5) / TEX_SIZE;
      refs[idx * 2 + 1] = (y + 0.5) / TEX_SIZE;
      idx++;
    }
  }
  pGeo.setAttribute("position", new THREE.BufferAttribute(dummyPos, 3));
  pGeo.setAttribute("aRef", new THREE.BufferAttribute(refs, 2));

  const particleUniforms = {
    tPosition: { value: posRead.texture },
    tVelocity: { value: velRead.texture },
    uMaxSpeed: { value: simParams.maxSpeed },
    uScale: { value: simParams.scale },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uViewportHeight: { value: window.innerHeight },
    uColorA: { value: new THREE.Color("#5900ff") },
    uColorB: { value: new THREE.Color("#ffa575") },
  };

  const particleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: particleUniforms,
    vertexShader: `
      attribute vec2 aRef;
      uniform sampler2D tPosition;
      uniform sampler2D tVelocity;
      uniform float uMaxSpeed;
      uniform float uScale;
      uniform float uPixelRatio;
      uniform float uViewportHeight;
      uniform vec3 uColorA;
      uniform vec3 uColorB;

      varying vec3 vColor;

      void main() {
        vec4 posData = texture2D(tPosition, aRef);
        vec4 velData = texture2D(tVelocity, aRef);

        vec3 pos = posData.xyz;
        float massMul = posData.w;
        float speed = velData.w;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float worldSize = massMul * uScale;
        float perspectiveScale = (uViewportHeight * uPixelRatio) / (2.0 * tan(radians(12.5)));
        gl_PointSize = clamp((worldSize * perspectiveScale) / max(-mvPosition.z, 0.1), 1.25, 22.0);

        float colorMix = smoothstep(0.0, 0.5, speed / max(uMaxSpeed, 0.001));
        vColor = mix(uColorA, uColorB, colorMix);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vColor;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = dot(c, c);
        if (d > 0.25) discard;
        float alpha = smoothstep(0.25, 0.04, d);
        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `,
  });

  const points = new THREE.Points(pGeo, particleMat);
  points.frustumCulled = false;
  scene.add(points);

  // ---------- 4. Orbit Camera + Interactive Attractor Dragging (Rotate / Translate) ----------
  const initDist = Math.hypot(3, 5, 8);
  const orbit = {
    azimuth: Math.atan2(3, 8),
    elevation: Math.asin(5 / initDist),
    distance: initDist,
    targetAzimuth: Math.atan2(3, 8),
    targetElevation: Math.asin(5 / initDist),
    targetDistance: initDist,
    draggingCamera: false,
    activeAttractor: null,
    lastX: 0,
    lastY: 0,
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const dragIntersect = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  const setPointerNdc = (e) => {
    pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  };

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    setPointerNdc(e);
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;

    if (simParams.controlsMode !== "none") {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickMeshes, false);
      if (hits.length > 0) {
        const idxHit = hits[0].object.userData.attractorIndex;
        orbit.activeAttractor = attractors[idxHit];

        if (simParams.controlsMode === "translate") {
          camera.getWorldDirection(camDir);
          dragPlane.setFromNormalAndCoplanarPoint(camDir, orbit.activeAttractor.reference.position);
          if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
            dragOffset.copy(orbit.activeAttractor.reference.position).sub(dragIntersect);
          }
        }
        return;
      }
    }

    orbit.draggingCamera = true;
  });

  canvas.addEventListener("pointermove", (e) => {
    setPointerNdc(e);

    if (orbit.activeAttractor) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;

      const att = orbit.activeAttractor;
      if (simParams.controlsMode === "rotate") {
        // Rotate attractor spin axis relative to screen drag
        const qYaw = new THREE.Quaternion().setFromAxisAngle(upVec, dx * 0.012);
        const rightAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(rightAxis, dy * 0.012);
        att.reference.quaternion.premultiply(qYaw).premultiply(qPitch).normalize();
        att.axis.set(0, 1, 0).applyQuaternion(att.reference.quaternion).normalize();
      } else if (simParams.controlsMode === "translate") {
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
          att.reference.position.copy(dragIntersect).add(dragOffset);
          att.position.copy(att.reference.position);
        }
      }
      return;
    }

    if (orbit.draggingCamera) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      orbit.targetAzimuth -= dx * 0.006;
      orbit.targetElevation = Math.max(-1.45, Math.min(1.45, orbit.targetElevation + dy * 0.0055));
      return;
    }

    if (simParams.controlsMode !== "none") {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickMeshes, false);
      canvas.classList.toggle("gizmo-hover", hits.length > 0);
    } else {
      canvas.classList.remove("gizmo-hover");
    }
  });

  const endPointer = () => {
    orbit.draggingCamera = false;
    orbit.activeAttractor = null;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      orbit.targetDistance = Math.max(1.5, Math.min(35, orbit.targetDistance + e.deltaY * 0.008));
    },
    { passive: false }
  );

  // ---------- 5. Inspector UI Wiring ----------
  const toggleBtn = document.getElementById("toggle-inspector");
  const bodyEl = document.getElementById("inspector-body");
  toggleBtn.addEventListener("click", () => {
    const hidden = bodyEl.hasAttribute("hidden");
    if (hidden) {
      bodyEl.removeAttribute("hidden");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      bodyEl.setAttribute("hidden", "");
      toggleBtn.setAttribute("aria-expanded", "false");
    }
  });

  const bindRange = (id, valId, fmt, cb) => {
    const el = document.getElementById(id);
    const out = document.getElementById(valId);
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      out.textContent = fmt(v);
      cb(v);
    });
  };

  bindRange("attractorMass", "attractorMassVal", (v) => String(v), (v) => {
    velUpdateMat.uniforms.uAttractorMass.value = Number(`1e${v}`);
  });
  bindRange("particleMass", "particleMassVal", (v) => String(v), (v) => {
    velUpdateMat.uniforms.uParticleGlobalMass.value = Number(`1e${v}`);
  });
  bindRange("maxSpeed", "maxSpeedVal", (v) => v.toFixed(2), (v) => {
    velUpdateMat.uniforms.uMaxSpeed.value = v;
    particleUniforms.uMaxSpeed.value = v;
  });
  bindRange("damping", "dampingVal", (v) => v.toFixed(3), (v) => {
    velUpdateMat.uniforms.uVelocityDamping.value = v;
  });
  bindRange("spin", "spinVal", (v) => v.toFixed(2), (v) => {
    velUpdateMat.uniforms.uSpinningStrength.value = v;
  });
  bindRange("scale", "scaleVal", (v) => v.toFixed(3), (v) => {
    particleUniforms.uScale.value = v;
  });
  bindRange("bound", "boundVal", (v) => v.toFixed(1), (v) => {
    posUpdateMat.uniforms.uBoundHalfExtent.value = v;
  });

  document.getElementById("colorA").addEventListener("input", (e) => {
    particleUniforms.uColorA.value.set(e.target.value);
    document.getElementById("colorAVal").textContent = e.target.value;
  });
  document.getElementById("colorB").addEventListener("input", (e) => {
    particleUniforms.uColorB.value.set(e.target.value);
    document.getElementById("colorBVal").textContent = e.target.value;
  });

  document.getElementById("controlsMode").addEventListener("change", (e) => {
    simParams.controlsMode = e.target.value;
    const showGizmo = simParams.controlsMode !== "none";
    attractors.forEach((a) => {
      a.gizmo.visible = showGizmo;
    });
  });

  document.getElementById("helperVisible").addEventListener("change", (e) => {
    simParams.helperVisible = e.target.checked;
    attractors.forEach((a) => {
      a.helper.visible = simParams.helperVisible;
    });
  });

  document.getElementById("reset-btn").addEventListener("click", resetParticles);

  // ---------- 6. Resize ----------
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    particleUniforms.uPixelRatio.value = dpr;
    particleUniforms.uViewportHeight.value = h;
  };
  window.addEventListener("resize", resize);
  resize();

  // ---------- 7. Animation Loop ----------
  const clock = new THREE.Clock();

  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    // Smooth camera damping
    const damp = 1 - Math.exp(-dt * 7.0);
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

    // Keep outer gizmo halo facing camera
    attractors.forEach((a) => {
      a.outerHalo.lookAt(camera.position);
    });

    // Step 1: Update velocity buffer on GPU
    velUpdateMat.uniforms.tPosition.value = posRead.texture;
    velUpdateMat.uniforms.tVelocity.value = velRead.texture;
    simQuad.material = velUpdateMat;
    renderer.setRenderTarget(velWrite);
    renderer.render(simScene, simCamera);

    // Step 2: Update position buffer on GPU
    posUpdateMat.uniforms.tPosition.value = posRead.texture;
    posUpdateMat.uniforms.tVelocity.value = velWrite.texture;
    simQuad.material = posUpdateMat;
    renderer.setRenderTarget(posWrite);
    renderer.render(simScene, simCamera);

    // Swap ping-pong buffers
    let tmp = velRead;
    velRead = velWrite;
    velWrite = tmp;

    tmp = posRead;
    posRead = posWrite;
    posWrite = tmp;

    // Step 3: Render 262,144 particles + attractor gizmos to screen
    particleUniforms.tPosition.value = posRead.texture;
    particleUniforms.tVelocity.value = velRead.texture;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  };

  animate();
})();
