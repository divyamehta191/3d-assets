(() => {
  const canvas = document.getElementById("scene");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x020205, 1);
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const worldScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 200);

  // Offscreen render target for screen-space gravitational lensing + bloom pass
  let renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });

  // Spectral color palettes
  const PALETTES = {
    amber: {
      inner: new THREE.Color("#fff7e2"),
      mid: new THREE.Color("#ff8e2b"),
      outer: new THREE.Color("#9e1f48"),
      nebulaA: new THREE.Color("#2a1338"),
      nebulaB: new THREE.Color("#0c1d3d"),
    },
    violet: {
      inner: new THREE.Color("#f5ebff"),
      mid: new THREE.Color("#c052ff"),
      outer: new THREE.Color("#3b1578"),
      nebulaA: new THREE.Color("#260f42"),
      nebulaB: new THREE.Color("#0a183b"),
    },
    quasar: {
      inner: new THREE.Color("#eefbff"),
      mid: new THREE.Color("#3ec8ff"),
      outer: new THREE.Color("#1f369e"),
      nebulaA: new THREE.Color("#0d2247"),
      nebulaB: new THREE.Color("#1a0f3b"),
    },
    crimson: {
      inner: new THREE.Color("#ffeae0"),
      mid: new THREE.Color("#ff3c28"),
      outer: new THREE.Color("#5e0824"),
      nebulaA: new THREE.Color("#360b18"),
      nebulaB: new THREE.Color("#140b24"),
    },
  };

  const state = {
    spin: 1.0,
    lensing: 1.0,
    bloom: 1.0,
    palette: PALETTES.amber,
    targetInner: PALETTES.amber.inner.clone(),
    targetMid: PALETTES.amber.mid.clone(),
    targetOuter: PALETTES.amber.outer.clone(),
    targetNebulaA: PALETTES.amber.nebulaA.clone(),
    targetNebulaB: PALETTES.amber.nebulaB.clone(),
  };

  const colorUniforms = {
    uColorInner: { value: PALETTES.amber.inner.clone() },
    uColorMid: { value: PALETTES.amber.mid.clone() },
    uColorOuter: { value: PALETTES.amber.outer.clone() },
    uNebulaA: { value: PALETTES.amber.nebulaA.clone() },
    uNebulaB: { value: PALETTES.amber.nebulaB.clone() },
  };

  const NOISE_GLSL = `
    float hash21(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    float hash31(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm2(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      for (int i = 0; i < 5; i++) {
        v += a * noise2(p);
        p = rot * p * 2.03 + vec2(17.1, 31.7);
        a *= 0.5;
      }
      return v;
    }

    float noise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(
          mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x),
          u.y
        ),
        mix(
          mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x),
          u.y
        ),
        u.z
      );
    }

    float fbm3(vec3 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise3(p);
        p = p * 2.07 + vec3(13.1, 7.7, 23.3);
        a *= 0.5;
      }
      return v;
    }
  `;

  // 1. Deep space sky sphere with subtle nebula clouds + procedural background stars
  const skyGeo = new THREE.SphereGeometry(90, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uNebulaA: colorUniforms.uNebulaA,
      uNebulaB: colorUniforms.uNebulaB,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uNebulaA;
      uniform vec3 uNebulaB;
      ${NOISE_GLSL}

      void main() {
        vec3 d = normalize(vDir);
        float n1 = fbm3(d * 2.6 + vec3(0.0, 0.3, 0.0));
        float n2 = fbm3(d * 5.2 - vec3(1.4, 0.2, 2.1));
        float galacticBand = exp(-abs(d.y * 2.8 + (n1 - 0.5) * 1.1) * 2.2);

        vec3 col = vec3(0.008, 0.009, 0.018);
        col += uNebulaA * smoothstep(0.32, 0.85, n1) * (0.45 + galacticBand * 0.75);
        col += uNebulaB * smoothstep(0.38, 0.88, n2) * (0.42 + galacticBand * 0.55);

        // Fine procedural star grid for lensing distortion crispness
        vec3 cell = floor(d * 190.0);
        float rnd = hash31(cell);
        if (rnd > 0.992) {
          vec3 starCenter = normalize(cell + 0.5);
          float dist = length(d - starCenter) * 190.0;
          float twinkle = 0.75 + 0.25 * sin(uTime * 2.2 + rnd * 120.0);
          float star = exp(-dist * dist * 16.0) * twinkle;
          vec3 tint = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.74), fract(rnd * 73.1));
          col += tint * star * 1.35;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  worldScene.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. 3D Starfield Points (hero stars with spectral variation)
  const STAR_COUNT = 2400;
  const starPositions = new Float32Array(STAR_COUNT * 3);
  const starScales = new Float32Array(STAR_COUNT);
  const starColors = new Float32Array(STAR_COUNT * 3);
  const starPhases = new Float32Array(STAR_COUNT);

  for (let i = 0; i < STAR_COUNT; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const radius = 32 + Math.random() * 44;

    starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = radius * Math.cos(phi);
    starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    starScales[i] = 0.6 + Math.pow(Math.random(), 3.2) * 3.2;
    starPhases[i] = Math.random() * Math.PI * 2;

    const temp = Math.random();
    let r = 0.92;
    let g = 0.95;
    let b = 1.0;
    if (temp < 0.25) {
      r = 0.68;
      g = 0.84;
      b = 1.0;
    } else if (temp > 0.75) {
      r = 1.0;
      g = 0.86;
      b = 0.68;
    }
    starColors[i * 3] = r;
    starColors[i * 3 + 1] = g;
    starColors[i * 3 + 2] = b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute("aScale", new THREE.BufferAttribute(starScales, 1));
  starGeo.setAttribute("aColor", new THREE.BufferAttribute(starColors, 3));
  starGeo.setAttribute("aPhase", new THREE.BufferAttribute(starPhases, 1));

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute float aScale;
      attribute vec3 aColor;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uTime;
      uniform float uPixelRatio;

      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        float twinkle = 0.7 + 0.3 * sin(uTime * 1.8 + aPhase);
        gl_PointSize = aScale * uPixelRatio * (120.0 / -mvPos.z) * twinkle;
        vColor = aColor;
        vAlpha = twinkle;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float core = exp(-d * d * 28.0);
        float halo = exp(-d * 6.5) * 0.45;
        gl_FragColor = vec4(vColor * (core + halo), (core + halo) * vAlpha);
      }
    `,
  });
  worldScene.add(new THREE.Points(starGeo, starMat));

  // 3. Event Horizon Core (pitch-black singularity sphere)
  const HOLE_RADIUS = 1.38;
  const horizonGeo = new THREE.SphereGeometry(HOLE_RADIUS, 64, 64);
  const horizonMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.renderOrder = 2;
  worldScene.add(horizonMesh);

  // 4. Primary Accretion Disc (swirling polar FBM + Doppler beaming)
  const discGeo = new THREE.PlaneGeometry(17, 17, 1, 1);
  discGeo.rotateX(-Math.PI / 2);

  const discUniforms = {
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uColorInner: colorUniforms.uColorInner,
    uColorMid: colorUniforms.uColorMid,
    uColorOuter: colorUniforms.uColorOuter,
  };

  const discMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: discUniforms,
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
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uColorInner;
      uniform vec3 uColorMid;
      uniform vec3 uColorOuter;
      ${NOISE_GLSL}

      void main() {
        float r = length(vWorldPos.xz);
        float innerR = 1.44;
        float outerR = 7.8;
        if (r < innerR - 0.1 || r > outerR) discard;

        float t = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);
        float angle = atan(vWorldPos.z, vWorldPos.x);

        // Keplerian differential swirl: inner orbits spin much faster
        float omega = 1.9 / pow(max(r * 0.52, 0.35), 1.15);
        float spiral = angle + uTime * omega - log(max(r, 0.2)) * 4.2;

        // Seamless polar sampling via cos/sin coordinates
        vec2 ringUv1 = vec2(cos(spiral), sin(spiral)) * (1.2 + t * 2.8);
        vec2 ringUv2 = vec2(cos(spiral * 2.0 - uTime * 0.35), sin(spiral * 2.0 - uTime * 0.35)) * (2.2 + t * 4.5);

        float n1 = fbm2(ringUv1 + vec2(r * 1.1, -uTime * 0.25));
        float n2 = fbm2(ringUv2 + vec2(-r * 1.6, uTime * 0.4));
        float streaks = smoothstep(0.22, 0.88, n1 * 0.65 + n2 * 0.45);

        // Fine concentric plasma filaments
        float filaments = 0.68 + 0.32 * sin(r * 14.0 - uTime * 2.6 + n1 * 6.5);

        // Radial envelope: razor-bright near photon sphere, silky outer fade
        float innerEdge = smoothstep(innerR - 0.06, innerR + 0.24, r);
        float outerEdge = pow(1.0 - t, 1.75);
        float density = innerEdge * outerEdge * (0.28 + 1.05 * streaks) * filaments;

        // Relativistic Doppler beaming (approaching side glows brighter/hotter)
        vec3 tangent = normalize(vec3(-vWorldPos.z, 0.0, vWorldPos.x));
        vec3 toCam = normalize(uCamPos - vWorldPos);
        float doppler = dot(tangent, toCam);
        float beam = 1.0 + doppler * 0.42;

        // Spectral temperature gradient
        vec3 col = mix(uColorInner, uColorMid, smoothstep(0.0, 0.34, t));
        col = mix(col, uColorOuter, smoothstep(0.28, 0.88, t));

        // Extra incandescent photon edge right around the event horizon
        float innerFlash = exp(-max(r - innerR, 0.0) * 5.2);
        col += uColorInner * innerFlash * 1.35;

        // Slight blue/white hot shift on approaching side
        col = mix(col, uColorInner * 1.15, clamp(doppler * 0.25, 0.0, 0.25));

        float alpha = clamp(density * beam * 1.25, 0.0, 1.0);
        gl_FragColor = vec4(col * density * beam * 1.65, alpha);
      }
    `,
  });
  const discMesh = new THREE.Mesh(discGeo, discMat);
  discMesh.renderOrder = 3;
  worldScene.add(discMesh);

  // 5. Secondary Soft Volumetric Disc Halo (tilted slightly for 3D thickness)
  const haloDiscGeo = new THREE.PlaneGeometry(15.5, 15.5, 1, 1);
  haloDiscGeo.rotateX(-Math.PI / 2);
  const haloDiscMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: discUniforms,
    vertexShader: discMat.vertexShader,
    fragmentShader: `
      precision highp float;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform vec3 uColorInner;
      uniform vec3 uColorMid;
      uniform vec3 uColorOuter;
      ${NOISE_GLSL}

      void main() {
        float r = length(vWorldPos.xz);
        float innerR = 1.48;
        float outerR = 7.4;
        if (r < innerR || r > outerR) discard;

        float t = (r - innerR) / (outerR - innerR);
        float angle = atan(vWorldPos.z, vWorldPos.x);
        float spiral = angle + uTime * 0.55 - r * 0.85;
        float n = fbm2(vec2(cos(spiral), sin(spiral)) * (1.8 + t * 2.2));

        float fade = smoothstep(0.0, 0.14, t) * pow(1.0 - t, 2.2);
        vec3 col = mix(uColorMid, uColorOuter, smoothstep(0.1, 0.85, t));
        float intensity = fade * (0.25 + 0.55 * n) * 0.42;
        gl_FragColor = vec4(col * intensity, intensity);
      }
    `,
  });
  const haloDiscUpper = new THREE.Mesh(haloDiscGeo, haloDiscMat);
  haloDiscUpper.position.y = 0.09;
  haloDiscUpper.rotation.z = 0.03;
  worldScene.add(haloDiscUpper);

  const haloDiscLower = new THREE.Mesh(haloDiscGeo, haloDiscMat);
  haloDiscLower.position.y = -0.09;
  haloDiscLower.rotation.z = -0.03;
  worldScene.add(haloDiscLower);

  // 6. Camera-facing Relativistic Lensed Arch + Photon Ring Billboard
  // Simulates light from the far side of the accretion disc bent over the top & bottom of the black hole
  const lensArchGeo = new THREE.PlaneGeometry(11.5, 11.5, 1, 1);
  const lensArchUniforms = {
    uTime: { value: 0 },
    uEdgeFactor: { value: 1.0 },
    uColorInner: colorUniforms.uColorInner,
    uColorMid: colorUniforms.uColorMid,
    uColorOuter: colorUniforms.uColorOuter,
  };

  const lensArchMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms: lensArchUniforms,
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vPos;
      uniform float uTime;
      uniform float uEdgeFactor;
      uniform vec3 uColorInner;
      uniform vec3 uColorMid;
      uniform vec3 uColorOuter;
      ${NOISE_GLSL}

      void main() {
        float r = length(vPos);
        float holeR = 1.38;
        if (r < holeR * 0.94 || r > 5.6) discard;

        float angle = atan(vPos.y, vPos.x);

        // Razor-sharp photon ring right around the Schwarzschild shadow
        float photonRing = exp(-pow((r - (holeR + 0.05)) / 0.085, 2.0));
        float softCorona = exp(-max(r - holeR, 0.0) * 2.2) * 0.55;

        // Bent upper & lower lensed arches (strongest when viewing near edge-on)
        float verticalBias = pow(abs(sin(angle)), 1.25);
        float archDist = r - (holeR + 0.14);
        float archBand = exp(-pow(archDist / (0.68 * (0.45 + 0.55 * verticalBias)), 2.0));
        archBand *= smoothstep(0.0, 0.18, r - holeR);

        // Swirling plasma texture along the lensed Einstein arch
        float flow = angle * 2.0 - uTime * 1.1;
        float n = fbm2(vec2(cos(flow), sin(flow)) * 2.2 + vec2(r * 1.4, -uTime * 0.3));
        float archGlow = archBand * verticalBias * uEdgeFactor * (0.42 + 0.72 * n);

        // Slight Doppler asymmetry on the ring (left/right side brighter)
        float sideBoost = 1.0 - 0.24 * cos(angle);

        vec3 ringCol = mix(uColorInner, uColorMid, smoothstep(0.0, 0.65, r - holeR));
        vec3 archCol = mix(uColorInner, uColorMid, smoothstep(0.05, 0.55, archDist));
        archCol = mix(archCol, uColorOuter, smoothstep(0.45, 1.35, archDist));

        vec3 col = ringCol * (photonRing * 1.55 + softCorona * 0.45);
        col += archCol * archGlow * 1.35;
        col *= sideBoost;

        float alpha = clamp(photonRing + archGlow + softCorona * 0.5, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const lensArchMesh = new THREE.Mesh(lensArchGeo, lensArchMat);
  lensArchMesh.renderOrder = 1;
  worldScene.add(lensArchMesh);

  // 7. Orbiting Relativistic Embers / Plasma Particles
  const EMBER_COUNT = 1600;
  const emberData = new Float32Array(EMBER_COUNT * 4); // radius, angle, yOffset, speed
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  const emberSize = new Float32Array(EMBER_COUNT);
  const emberMix = new Float32Array(EMBER_COUNT);

  for (let i = 0; i < EMBER_COUNT; i++) {
    const t = Math.pow(Math.random(), 1.4);
    const radius = 1.65 + t * 6.4;
    const angle = Math.random() * Math.PI * 2;
    const yOffset = (Math.random() - 0.5) * (0.14 + t * 0.55);
    const speed = (0.85 + Math.random() * 0.55) / Math.pow(radius * 0.55, 1.15);

    emberData[i * 4] = radius;
    emberData[i * 4 + 1] = angle;
    emberData[i * 4 + 2] = yOffset;
    emberData[i * 4 + 3] = speed;

    emberPos[i * 3] = Math.cos(angle) * radius;
    emberPos[i * 3 + 1] = yOffset;
    emberPos[i * 3 + 2] = Math.sin(angle) * radius;

    emberSize[i] = 0.8 + Math.random() * 2.4;
    emberMix[i] = t;
  }

  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute("aSize", new THREE.BufferAttribute(emberSize, 1));
  emberGeo.setAttribute("aMix", new THREE.BufferAttribute(emberMix, 1));

  const emberMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColorInner: colorUniforms.uColorInner,
      uColorMid: colorUniforms.uColorMid,
      uColorOuter: colorUniforms.uColorOuter,
    },
    vertexShader: `
      attribute float aSize;
      attribute float aMix;
      varying float vMix;
      uniform float uPixelRatio;

      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = aSize * uPixelRatio * (34.0 / -mvPos.z);
        vMix = aMix;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying float vMix;
      uniform vec3 uColorInner;
      uniform vec3 uColorMid;
      uniform vec3 uColorOuter;

      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = exp(-d * d * 22.0);
        vec3 col = mix(uColorInner, uColorMid, smoothstep(0.0, 0.45, vMix));
        col = mix(col, uColorOuter, smoothstep(0.4, 1.0, vMix));
        gl_FragColor = vec4(col * glow * 1.1, glow * (1.0 - vMix * 0.55));
      }
    `,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.renderOrder = 4;
  worldScene.add(embers);

  // 8. Post-Processing Scene (Screen-Space Gravitational Lensing + Bloom + Tonemapping)
  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const postUniforms = {
    tDiffuse: { value: renderTarget.texture },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uHoleScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
    uHoleScreenRadius: { value: 0.14 },
    uLensStrength: { value: 1.0 },
    uBloomStrength: { value: 1.0 },
    uTime: { value: 0 },
  };

  const postMat = new THREE.ShaderMaterial({
    uniforms: postUniforms,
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
      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform vec2 uHoleScreenPos;
      uniform float uHoleScreenRadius;
      uniform float uLensStrength;
      uniform float uBloomStrength;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      vec3 acesToneMap(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      vec2 lensUv(vec2 uv, float strengthMul) {
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 delta = uv - uHoleScreenPos;
        vec2 scaled = vec2(delta.x * aspect, delta.y);
        float dist = length(scaled);

        float r = max(uHoleScreenRadius, 0.02);
        // Smooth radial gravitational deflection outside the event horizon
        float outside = smoothstep(r * 0.85, r * 1.12, dist);
        float pull = (r * r) / max(dist * dist + r * r * 0.35, 0.0005);
        float bend = pull * 0.24 * uLensStrength * strengthMul * outside;
        // Fade out gently near screen edges to avoid clamping artifacts
        float edgeMask = smoothstep(0.95, 0.25, dist);
        vec2 dir = scaled / max(dist, 0.0001);
        vec2 offset = dir * bend * edgeMask;
        return uv - vec2(offset.x / aspect, offset.y);
      }

      void main() {
        // Chromatic dispersion along the gravitational lens gradient
        vec2 uvR = lensUv(vUv, 1.04);
        vec2 uvG = lensUv(vUv, 1.00);
        vec2 uvB = lensUv(vUv, 0.96);

        vec3 base;
        base.r = texture2D(tDiffuse, clamp(uvR, 0.001, 0.999)).r;
        base.g = texture2D(tDiffuse, clamp(uvG, 0.001, 0.999)).g;
        base.b = texture2D(tDiffuse, clamp(uvB, 0.001, 0.999)).b;

        // Dual-ring optical bloom around bright accretion & photon ring pixels
        vec3 bloom = vec3(0.0);
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        const int TAPS = 10;
        for (int i = 0; i < TAPS; i++) {
          float ang = float(i) * (6.2831853 / float(TAPS));
          vec2 dir = vec2(cos(ang), sin(ang));

          vec3 s1 = texture2D(tDiffuse, clamp(uvG + dir * texel * 5.0, 0.001, 0.999)).rgb;
          vec3 s2 = texture2D(tDiffuse, clamp(uvG + dir * texel * 14.0, 0.001, 0.999)).rgb;

          float l1 = max(dot(s1, vec3(0.2126, 0.7152, 0.0722)) - 0.35, 0.0);
          float l2 = max(dot(s2, vec3(0.2126, 0.7152, 0.0722)) - 0.28, 0.0);
          bloom += s1 * l1 * 0.65 + s2 * l2 * 0.45;
        }
        bloom /= float(TAPS);

        vec3 col = base + bloom * 0.78 * uBloomStrength;

        // Subtle vignette
        vec2 v = vUv - 0.5;
        float vig = 1.0 - dot(v, v) * 0.52;
        col *= clamp(vig, 0.45, 1.0);

        // Cinematic filmic tone map
        col = acesToneMap(col * 1.08);

        // Ultra-fine film grain
        float grain = (hash(gl_FragCoord.xy + fract(uTime * 17.3)) - 0.5) * 0.016;
        col += grain;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

  // 9. Smooth Spherical Orbit Camera Controller
  const DEFAULT_ORBIT = {
    azimuth: 0.35,
    elevation: 0.23,
    distance: 9.6,
  };

  const orbit = {
    azimuth: DEFAULT_ORBIT.azimuth,
    elevation: DEFAULT_ORBIT.elevation,
    distance: DEFAULT_ORBIT.distance,
    targetAzimuth: DEFAULT_ORBIT.azimuth,
    targetElevation: DEFAULT_ORBIT.elevation,
    targetDistance: DEFAULT_ORBIT.distance,
    dragging: false,
    lastX: 0,
    lastY: 0,
    idleTimer: 0,
  };

  const pointers = new Map();
  let pinchStartDist = 0;
  let pinchStartOrbitDist = orbit.distance;

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.idleTimer = 0;

    if (pointers.size === 1) {
      orbit.dragging = true;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
    } else if (pointers.size === 2) {
      orbit.dragging = false;
      const pts = Array.from(pointers.values());
      pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartOrbitDist = orbit.targetDistance;
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.idleTimer = 0;

    if (pointers.size === 1 && orbit.dragging) {
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;

      orbit.targetAzimuth -= dx * 0.0055;
      orbit.targetElevation = Math.max(
        -1.22,
        Math.min(1.22, orbit.targetElevation + dy * 0.0048)
      );
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartDist > 0) {
        const scale = pinchStartDist / Math.max(dist, 1);
        orbit.targetDistance = Math.max(4.6, Math.min(18.5, pinchStartOrbitDist * scale));
      }
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchStartDist = 0;
    if (pointers.size === 0) orbit.dragging = false;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      orbit.idleTimer = 0;
      orbit.targetDistance = Math.max(
        4.6,
        Math.min(18.5, orbit.targetDistance + e.deltaY * 0.0065)
      );
    },
    { passive: false }
  );

  const resetCamera = () => {
    orbit.targetAzimuth = DEFAULT_ORBIT.azimuth;
    orbit.targetElevation = DEFAULT_ORBIT.elevation;
    orbit.targetDistance = DEFAULT_ORBIT.distance;
  };
  canvas.addEventListener("dblclick", resetCamera);

  // 10. Resize handling
  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    const rtW = Math.max(1, Math.floor(width * dpr));
    const rtH = Math.max(1, Math.floor(height * dpr));
    renderTarget.setSize(rtW, rtH);

    postUniforms.uResolution.value.set(rtW, rtH);
    starMat.uniforms.uPixelRatio.value = dpr;
    emberMat.uniforms.uPixelRatio.value = dpr;
  };
  window.addEventListener("resize", resize);
  resize();

  // 11. UI Controls wiring
  const toggleBtn = document.getElementById("toggle-controls");
  const panel = document.getElementById("controls-panel");
  const spinRange = document.getElementById("spin-range");
  const spinValue = document.getElementById("spin-value");
  const lensRange = document.getElementById("lens-range");
  const lensValue = document.getElementById("lens-value");
  const bloomRange = document.getElementById("bloom-range");
  const bloomValue = document.getElementById("bloom-value");
  const resetBtn = document.getElementById("reset-view");
  const presetBtns = document.querySelectorAll(".preset");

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

  spinRange.addEventListener("input", () => {
    state.spin = parseFloat(spinRange.value);
    spinValue.textContent = `${state.spin.toFixed(2)}×`;
  });

  lensRange.addEventListener("input", () => {
    state.lensing = parseFloat(lensRange.value);
    lensValue.textContent = state.lensing.toFixed(2);
    postUniforms.uLensStrength.value = state.lensing;
  });

  bloomRange.addEventListener("input", () => {
    state.bloom = parseFloat(bloomRange.value);
    bloomValue.textContent = state.bloom.toFixed(2);
    postUniforms.uBloomStrength.value = state.bloom;
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.preset;
      const p = PALETTES[key];
      if (!p) return;
      presetBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.targetInner.copy(p.inner);
      state.targetMid.copy(p.mid);
      state.targetOuter.copy(p.outer);
      state.targetNebulaA.copy(p.nebulaA);
      state.targetNebulaB.copy(p.nebulaB);
    });
  });

  resetBtn.addEventListener("click", resetCamera);

  // 12. Animation loop
  const clock = new THREE.Clock();
  const originVec = new THREE.Vector3(0, 0, 0);
  const edgeVec = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  let simTime = 0;

  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    simTime += dt * state.spin;

    // Gentle autonomous drift after a few seconds of inactivity
    orbit.idleTimer += dt;
    if (!orbit.dragging && orbit.idleTimer > 2.2) {
      orbit.targetAzimuth += dt * 0.065;
    }

    // Smooth camera damping
    const damp = 1 - Math.exp(-dt * 6.5);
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

    // Smooth palette transitions
    const colorDamp = 1 - Math.exp(-dt * 4.5);
    colorUniforms.uColorInner.value.lerp(state.targetInner, colorDamp);
    colorUniforms.uColorMid.value.lerp(state.targetMid, colorDamp);
    colorUniforms.uColorOuter.value.lerp(state.targetOuter, colorDamp);
    colorUniforms.uNebulaA.value.lerp(state.targetNebulaA, colorDamp);
    colorUniforms.uNebulaB.value.lerp(state.targetNebulaB, colorDamp);

    // Update shader uniforms
    skyMat.uniforms.uTime.value = clock.elapsedTime;
    starMat.uniforms.uTime.value = clock.elapsedTime;
    discUniforms.uTime.value = simTime;
    discUniforms.uCamPos.value.copy(camera.position);

    // Orient relativistic lensed arch billboard toward camera
    lensArchMesh.quaternion.copy(camera.quaternion);
    lensArchUniforms.uTime.value = simTime;
    // Stronger bent arches when viewing near edge-on, softer when looking top-down
    const edgeFactor = Math.pow(Math.cos(orbit.elevation), 1.35);
    lensArchUniforms.uEdgeFactor.value = 0.28 + 0.72 * edgeFactor;

    // Update orbiting relativistic embers
    const posAttr = emberGeo.attributes.position;
    const posArr = posAttr.array;
    for (let i = 0; i < EMBER_COUNT; i++) {
      const r = emberData[i * 4];
      let ang = emberData[i * 4 + 1] + dt * state.spin * emberData[i * 4 + 3];
      const y = emberData[i * 4 + 2];
      emberData[i * 4 + 1] = ang;

      posArr[i * 3] = Math.cos(ang) * r;
      posArr[i * 3 + 1] = y + Math.sin(ang * 2.0 + simTime) * 0.025;
      posArr[i * 3 + 2] = Math.sin(ang) * r;
    }
    posAttr.needsUpdate = true;

    // Project black hole center & apparent radius into screen UV for lensing shader
    originVec.set(0, 0, 0).project(camera);
    postUniforms.uHoleScreenPos.value.set(
      originVec.x * 0.5 + 0.5,
      originVec.y * 0.5 + 0.5
    );

    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(HOLE_RADIUS);
    edgeVec.copy(camRight).project(camera);
    const dx = (edgeVec.x - originVec.x) * 0.5 * camera.aspect;
    const dy = (edgeVec.y - originVec.y) * 0.5;
    postUniforms.uHoleScreenRadius.value = Math.hypot(dx, dy);
    postUniforms.uTime.value = clock.elapsedTime;

    // Pass 1: render 3D scene to offscreen target
    renderer.setRenderTarget(renderTarget);
    renderer.render(worldScene, camera);

    // Pass 2: render gravitational lensing + bloom composite to screen
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  };

  animate();
})();
