(() => {
  const canvas = document.getElementById("scene");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 1, 20000);
  camera.position.set(30, 30, 100);

  const parameters = {
    elevation: 2.0,
    azimuth: 180.0,
    exposure: 0.5,
    distortionScale: 3.7,
    size: 1.0,
    cloudCoverage: 0.4,
    cloudDensity: 0.5,
  };

  const sunDir = new THREE.Vector3();

  // ---------- 1. Atmospheric Sky Dome (Rayleigh + Mie + Volumetric Clouds) ----------
  const skyGeo = new THREE.BoxGeometry(10000, 10000, 10000);
  const skyUniforms = {
    uSunDir: { value: new THREE.Vector3(0, 0.04, -1) },
    uTime: { value: 0 },
    uCloudCoverage: { value: parameters.cloudCoverage },
    uCloudDensity: { value: parameters.cloudDensity },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vWorldPos;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudCoverage;
      uniform float uCloudDensity;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = m * p * 2.04 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        vec3 sun = normalize(uSunDir);

        float sunY = clamp(sun.y, 0.0, 1.0);
        float y = max(dir.y, 0.0);

        // Day vs Sunset atmospheric palette
        float sunsetFactor = 1.0 - smoothstep(0.0, 0.32, sunY);

        vec3 zenithDay = vec3(0.11, 0.28, 0.58);
        vec3 zenithSunset = vec3(0.05, 0.09, 0.14);
        vec3 zenith = mix(zenithDay, zenithSunset, sunsetFactor);

        vec3 horizonDay = vec3(0.55, 0.72, 0.88);
        vec3 horizonSunset = vec3(0.76, 0.34, 0.14);
        vec3 horizon = mix(horizonDay, horizonSunset, sunsetFactor);

        vec3 sky = mix(horizon, zenith, pow(y, 0.42));

        // Mie forward scattering halo around sun
        float cosTheta = max(dot(dir, sun), 0.0);
        float mieWide = pow(cosTheta, 7.0) * (0.45 + 0.65 * sunsetFactor);
        float mieTight = pow(cosTheta, 56.0) * 1.25;
        vec3 sunWarm = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.62, 0.25), sunsetFactor);

        sky += sunWarm * (mieWide * 0.55 + mieTight * 0.95);

        // Blazing solar disc
        float sunDisc = smoothstep(0.99935, 0.99982, dot(dir, sun));
        sky += vec3(4.5, 3.6, 2.5) * sunDisc;

        // Soft backlit volumetric clouds above horizon
        if (dir.y > 0.015 && uCloudCoverage > 0.01 && uCloudDensity > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
          float n = fbm(cloudUv);
          float threshold = mix(0.75, 0.25, uCloudCoverage);
          float cloud = smoothstep(threshold, threshold + 0.32, n) * uCloudDensity;
          float horizonFade = smoothstep(0.015, 0.22, dir.y);
          cloud *= horizonFade;

          vec3 cloudDark = mix(vec3(0.35, 0.42, 0.52), vec3(0.12, 0.10, 0.13), sunsetFactor);
          vec3 cloudLit = mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.65, 0.34), sunsetFactor);
          vec3 cloudCol = mix(cloudDark, cloudLit, clamp(0.28 + pow(cosTheta, 3.0) * 0.85, 0.0, 1.0));
          sky = mix(sky, cloudCol, cloud * 0.68);
        }

        // Subtle warm horizon band right at y == 0
        float band = exp(-abs(dir.y) * 22.0) * (0.4 + 0.7 * sunsetFactor);
        sky += sunWarm * band * (0.28 + 0.6 * pow(cosTheta, 2.0));

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // ---------- 2. Planar Reflection Render Target & Virtual Mirror Camera ----------
  const reflectionRT = new THREE.WebGLRenderTarget(512, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const mirrorCamera = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();

  // ---------- 3. Ocean Water Plane (Planar Reflection + Multi-Octave Animated Wave Normals) ----------
  const waterGeo = new THREE.PlaneGeometry(10000, 10000);
  const waterUniforms = {
    tReflection: { value: reflectionRT.texture },
    uTextureMatrix: { value: textureMatrix },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 0.04, -1) },
    uSunColor: { value: new THREE.Color(0xfff2dc) },
    uWaterColor: { value: new THREE.Color(0x001e0f) },
    uDistortionScale: { value: parameters.distortionScale },
    uSize: { value: parameters.size },
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: `
      uniform mat4 uTextureMatrix;
      varying vec4 vMirrorCoord;
      varying vec3 vWorldPos;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vMirrorCoord = uTextureMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tReflection;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uWaterColor;
      uniform float uDistortionScale;
      uniform float uSize;

      varying vec4 vMirrorCoord;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      // Multi-octave scrolling ocean height field
      float waveHeight(vec2 p, float t) {
        float h = 0.0;
        h += noise(p * 0.055 + vec2(t * 0.35, t * 0.22)) * 0.50;
        h += noise(p * 0.135 + vec2(-t * 0.45, t * 0.31)) * 0.28;
        h += noise(p * 0.310 + vec2(t * 0.62, -t * 0.48)) * 0.14;
        h += noise(p * 0.720 + vec2(-t * 0.85, -t * 0.65)) * 0.08;
        return h;
      }

      vec3 getWaveNormal(vec2 xz, float t) {
        vec2 p = xz * uSize;
        float e = 0.45;
        float hL = waveHeight(p - vec2(e, 0.0), t);
        float hR = waveHeight(p + vec2(e, 0.0), t);
        float hD = waveHeight(p - vec2(0.0, e), t);
        float hU = waveHeight(p + vec2(0.0, e), t);

        float strength = 0.45 * (0.25 + uDistortionScale * 0.22);
        return normalize(vec3((hL - hR) * strength, 1.0, (hD - hU) * strength));
      }

      void main() {
        vec3 N = getWaveNormal(vWorldPos.xz, uTime);
        vec3 toEye = cameraPosition - vWorldPos;
        float dist = length(toEye);
        vec3 V = toEye / max(dist, 0.0001);
        vec3 L = normalize(uSunDir);

        // Distance attenuation on normal perturbation so horizon stays crisp
        float distFade = 1.0 / (1.0 + dist * 0.0014);
        vec3 Ndist = normalize(mix(vec3(0.0, 1.0, 0.0), N, distFade));

        // Distorted planar reflection UV
        vec2 projUv = vMirrorCoord.xy / max(vMirrorCoord.w, 0.0001);
        vec2 distort = Ndist.xz * (0.045 * uDistortionScale) * (0.35 + 0.65 * distFade);
        vec2 reflUv = clamp(projUv + distort, 0.002, 0.998);
        vec3 reflection = texture2D(tReflection, reflUv).rgb;

        // Schlick Fresnel
        float ndotv = clamp(dot(Ndist, V), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.2);

        // Deep water scatter + sun diffuse
        float diffuse = max(dot(Ndist, L), 0.0);
        vec3 scatter = uWaterColor * (0.55 + 1.35 * diffuse) + vec3(0.02, 0.07, 0.09) * (1.0 - ndotv);

        // Crisp sun specular glitter path on the waves
        vec3 R = reflect(-L, Ndist);
        float specTight = pow(max(dot(R, V), 0.0), 220.0) * 3.8;
        float specBroad = pow(max(dot(R, V), 0.0), 28.0) * 0.45;
        vec3 specular = uSunColor * (specTight + specBroad);

        vec3 col = mix(scatter, reflection, clamp(fresnel * 1.15, 0.05, 0.98)) + specular;

        // Subtle atmospheric horizon blend in extreme distance
        float fogAmt = smoothstep(800.0, 4800.0, dist);
        col = mix(col, reflection, fogAmt * 0.72);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  scene.add(water);

  // ---------- 4. Floating Glossy Cube + Live Sky PMREM Environment ----------
  const cubeGeo = new THREE.BoxGeometry(30, 30, 30);
  const cubeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.04,
    metalness: 0.25,
  });
  const cube = new THREE.Mesh(cubeGeo, cubeMat);
  scene.add(cube);

  const dirLight = new THREE.DirectionalLight(0xffe7c8, 2.2);
  scene.add(dirLight);
  const hemiLight = new THREE.HemisphereLight(0xffbe82, 0x0d2b24, 0.95);
  scene.add(hemiLight);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  let envRT = null;

  function updateSun() {
    const phi = THREE.MathUtils.degToRad(90 - parameters.elevation);
    const theta = THREE.MathUtils.degToRad(parameters.azimuth);

    sunDir.setFromSphericalCoords(1, phi, theta).normalize();
    skyUniforms.uSunDir.value.copy(sunDir);
    waterUniforms.uSunDir.value.copy(sunDir);
    dirLight.position.copy(sunDir).multiplyScalar(200);

    const sunsetT = 1 - Math.min(1, Math.max(0, sunDir.y / 0.32));
    waterUniforms.uSunColor.value
      .setRGB(1.0, 0.95 - sunsetT * 0.32, 0.85 - sunsetT * 0.55);
    dirLight.color.copy(waterUniforms.uSunColor.value);

    // Rebuild sky IBL environment map for mirror-gloss cube reflections
    if (envRT) envRT.dispose();
    scene.remove(sky);
    envScene.add(sky);
    envRT = pmremGenerator.fromScene(envScene);
    envScene.remove(sky);
    scene.add(sky);
    scene.environment = envRT.texture;
  }

  updateSun();

  // ---------- 5. Constrained Orbit Camera (Stays Above Water Surface) ----------
  const target = new THREE.Vector3(0, 10, 0);
  const initOffset = camera.position.clone().sub(target);
  const initDist = initOffset.length();

  const orbit = {
    azimuth: Math.atan2(initOffset.x, initOffset.z),
    elevation: Math.asin(initOffset.y / initDist),
    distance: initDist,
    targetAzimuth: Math.atan2(initOffset.x, initOffset.z),
    targetElevation: Math.asin(initOffset.y / initDist),
    targetDistance: initDist,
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
    if (!orbit.dragging) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.targetAzimuth -= dx * 0.0055;
    orbit.targetElevation = Math.max(0.03, Math.min(1.42, orbit.targetElevation + dy * 0.0045));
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
      orbit.targetDistance = Math.max(40, Math.min(220, orbit.targetDistance + e.deltaY * 0.08));
    },
    { passive: false }
  );

  // ---------- 6. GUI Controls Wiring ----------
  const toggleBtn = document.getElementById("toggle-gui");
  const guiBody = document.getElementById("gui-body");
  toggleBtn.addEventListener("click", () => {
    const isHidden = guiBody.hasAttribute("hidden");
    if (isHidden) {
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

  bindRange("elevation", "elevationVal", 1, (v) => {
    parameters.elevation = v;
    updateSun();
  });
  bindRange("azimuth", "azimuthVal", 1, (v) => {
    parameters.azimuth = v;
    updateSun();
  });
  bindRange("exposure", "exposureVal", 2, (v) => {
    parameters.exposure = v;
    renderer.toneMappingExposure = v;
  });
  bindRange("distortionScale", "distortionScaleVal", 1, (v) => {
    waterUniforms.uDistortionScale.value = v;
  });
  bindRange("waterSize", "waterSizeVal", 1, (v) => {
    waterUniforms.uSize.value = v;
  });
  bindRange("cloudCoverage", "cloudCoverageVal", 2, (v) => {
    skyUniforms.uCloudCoverage.value = v;
  });
  bindRange("cloudDensity", "cloudDensityVal", 2, (v) => {
    skyUniforms.uCloudDensity.value = v;
  });

  // ---------- 7. Resize ----------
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

  // ---------- 8. Planar Reflection Helper & Animation Loop ----------
  const clock = new THREE.Clock();
  const waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const mirrorTarget = new THREE.Vector3();

  function renderPlanarReflection() {
    mirrorCamera.fov = camera.fov;
    mirrorCamera.aspect = camera.aspect;
    mirrorCamera.near = camera.near;
    mirrorCamera.far = camera.far;
    mirrorCamera.updateProjectionMatrix();

    mirrorCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorTarget.set(target.x, -target.y, target.z);
    mirrorCamera.up.set(0, 1, 0);
    mirrorCamera.lookAt(mirrorTarget);
    mirrorCamera.updateMatrixWorld();

    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(mirrorCamera.projectionMatrix);
    textureMatrix.multiply(mirrorCamera.matrixWorldInverse);

    water.visible = false;
    cubeMat.clippingPlanes = [waterClipPlane];
    renderer.setRenderTarget(reflectionRT);
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(null);
    cubeMat.clippingPlanes = [];
    water.visible = true;
  }

  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // Camera damping
    const damp = 1 - Math.exp(-dt * 6.5);
    orbit.azimuth += (orbit.targetAzimuth - orbit.azimuth) * damp;
    orbit.elevation += (orbit.targetElevation - orbit.elevation) * damp;
    orbit.distance += (orbit.targetDistance - orbit.distance) * damp;

    const cosEl = Math.cos(orbit.elevation);
    camera.position.set(
      target.x + Math.sin(orbit.azimuth) * cosEl * orbit.distance,
      Math.max(2.5, target.y + Math.sin(orbit.elevation) * orbit.distance),
      target.z + Math.cos(orbit.azimuth) * cosEl * orbit.distance
    );
    camera.lookAt(target);

    // Floating bobbing cube animation (matches official Three.js ocean example)
    cube.position.y = Math.sin(t) * 20 + 5;
    cube.rotation.x = t * 0.5;
    cube.rotation.z = t * 0.51;

    skyUniforms.uTime.value = t;
    waterUniforms.uTime.value = t;

    renderPlanarReflection();
    renderer.render(scene, camera);
  };

  animate();
})();
