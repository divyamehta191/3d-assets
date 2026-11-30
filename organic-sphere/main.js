(() => {
  const canvas = document.getElementById("scene");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x010101, 1);
  if ("outputColorSpace" in renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 15);

  // ---------- Classic 4D Perlin Noise (Stefan Gustavson) ----------
  const PERLIN_4D_GLSL = `
    vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
    float permute(float x){return floor(mod(((x*34.0)+1.0)*x, 289.0));}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
    float taylorInvSqrt(float r){return 1.79284291400159 - 0.85373472095314 * r;}

    vec4 fade(vec4 t) {return t*t*t*(t*(t*6.0-15.0)+10.0);}

    float perlin4d(vec4 P){
      vec4 Pi0 = floor(P);
      vec4 Pi1 = Pi0 + 1.0;
      Pi0 = mod(Pi0, 289.0);
      Pi1 = mod(Pi1, 289.0);
      vec4 Pf0 = fract(P);
      vec4 Pf1 = Pf0 - 1.0;
      vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
      vec4 iy = vec4(Pi0.yy, Pi1.yy);
      vec4 iz0 = vec4(Pi0.zzzz);
      vec4 iz1 = vec4(Pi1.zzzz);
      vec4 iw0 = vec4(Pi0.wwww);
      vec4 iw1 = vec4(Pi1.wwww);

      vec4 ixy = permute(permute(ix) + iy);
      vec4 ixy0 = permute(ixy + iz0);
      vec4 ixy1 = permute(ixy + iz1);
      vec4 ixy00 = permute(ixy0 + iw0);
      vec4 ixy01 = permute(ixy0 + iw1);
      vec4 ixy10 = permute(ixy1 + iw0);
      vec4 ixy11 = permute(ixy1 + iw1);

      vec4 gx00 = ixy00 / 7.0;
      vec4 gy00 = floor(gx00) / 7.0;
      vec4 gz00 = floor(gy00) / 6.0;
      gx00 = fract(gx00) - 0.5;
      gy00 = fract(gy00) - 0.5;
      gz00 = fract(gz00) - 0.5;
      vec4 gw00 = vec4(0.75) - abs(gx00) - abs(gy00) - abs(gz00);
      vec4 sw00 = step(gw00, vec4(0.0));
      gx00 -= sw00 * (step(0.0, gx00) - 0.5);
      gy00 -= sw00 * (step(0.0, gy00) - 0.5);

      vec4 gx01 = ixy01 / 7.0;
      vec4 gy01 = floor(gx01) / 7.0;
      vec4 gz01 = floor(gy01) / 6.0;
      gx01 = fract(gx01) - 0.5;
      gy01 = fract(gy01) - 0.5;
      gz01 = fract(gz01) - 0.5;
      vec4 gw01 = vec4(0.75) - abs(gx01) - abs(gy01) - abs(gz01);
      vec4 sw01 = step(gw01, vec4(0.0));
      gx01 -= sw01 * (step(0.0, gx01) - 0.5);
      gy01 -= sw01 * (step(0.0, gy01) - 0.5);

      vec4 gx10 = ixy10 / 7.0;
      vec4 gy10 = floor(gx10) / 7.0;
      vec4 gz10 = floor(gy10) / 6.0;
      gx10 = fract(gx10) - 0.5;
      gy10 = fract(gy10) - 0.5;
      gz10 = fract(gz10) - 0.5;
      vec4 gw10 = vec4(0.75) - abs(gx10) - abs(gy10) - abs(gz10);
      vec4 sw10 = step(gw10, vec4(0.0));
      gx10 -= sw10 * (step(0.0, gx10) - 0.5);
      gy10 -= sw10 * (step(0.0, gy10) - 0.5);

      vec4 gx11 = ixy11 / 7.0;
      vec4 gy11 = floor(gx11) / 7.0;
      vec4 gz11 = floor(gy11) / 6.0;
      gx11 = fract(gx11) - 0.5;
      gy11 = fract(gy11) - 0.5;
      gz11 = fract(gz11) - 0.5;
      vec4 gw11 = vec4(0.75) - abs(gx11) - abs(gy11) - abs(gz11);
      vec4 sw11 = step(gw11, vec4(0.0));
      gx11 -= sw11 * (step(0.0, gx11) - 0.5);
      gy11 -= sw11 * (step(0.0, gy11) - 0.5);

      vec4 g0000 = vec4(gx00.x,gy00.x,gz00.x,gw00.x);
      vec4 g1000 = vec4(gx00.y,gy00.y,gz00.y,gw00.y);
      vec4 g0100 = vec4(gx00.z,gy00.z,gz00.z,gw00.z);
      vec4 g1100 = vec4(gx00.w,gy00.w,gz00.w,gw00.w);
      vec4 g0010 = vec4(gx10.x,gy10.x,gz10.x,gw10.x);
      vec4 g1010 = vec4(gx10.y,gy10.y,gz10.y,gw10.y);
      vec4 g0110 = vec4(gx10.z,gy10.z,gz10.z,gw10.z);
      vec4 g1110 = vec4(gx10.w,gy10.w,gz10.w,gw10.w);
      vec4 g0001 = vec4(gx01.x,gy01.x,gz01.x,gw01.x);
      vec4 g1001 = vec4(gx01.y,gy01.y,gz01.y,gw01.y);
      vec4 g0101 = vec4(gx01.z,gy01.z,gz01.z,gw01.z);
      vec4 g1101 = vec4(gx01.w,gy01.w,gz01.w,gw01.w);
      vec4 g0011 = vec4(gx11.x,gy11.x,gz11.x,gw11.x);
      vec4 g1011 = vec4(gx11.y,gy11.y,gz11.y,gw11.y);
      vec4 g0111 = vec4(gx11.z,gy11.z,gz11.z,gw11.z);
      vec4 g1111 = vec4(gx11.w,gy11.w,gz11.w,gw11.w);

      vec4 norm00 = taylorInvSqrt(vec4(dot(g0000, g0000), dot(g0100, g0100), dot(g1000, g1000), dot(g1100, g1100)));
      g0000 *= norm00.x; g0100 *= norm00.y; g1000 *= norm00.z; g1100 *= norm00.w;

      vec4 norm01 = taylorInvSqrt(vec4(dot(g0001, g0001), dot(g0101, g0101), dot(g1001, g1001), dot(g1101, g1101)));
      g0001 *= norm01.x; g0101 *= norm01.y; g1001 *= norm01.z; g1101 *= norm01.w;

      vec4 norm10 = taylorInvSqrt(vec4(dot(g0010, g0010), dot(g0110, g0110), dot(g1010, g1010), dot(g1110, g1110)));
      g0010 *= norm10.x; g0110 *= norm10.y; g1010 *= norm10.z; g1110 *= norm10.w;

      vec4 norm11 = taylorInvSqrt(vec4(dot(g0011, g0011), dot(g0111, g0111), dot(g1011, g1011), dot(g1111, g1111)));
      g0011 *= norm11.x; g0111 *= norm11.y; g1011 *= norm11.z; g1111 *= norm11.w;

      float n0000 = dot(g0000, Pf0);
      float n1000 = dot(g1000, vec4(Pf1.x, Pf0.yzw));
      float n0100 = dot(g0100, vec4(Pf0.x, Pf1.y, Pf0.zw));
      float n1100 = dot(g1100, vec4(Pf1.xy, Pf0.zw));
      float n0010 = dot(g0010, vec4(Pf0.xy, Pf1.z, Pf0.w));
      float n1010 = dot(g1010, vec4(Pf1.x, Pf0.y, Pf1.z, Pf0.w));
      float n0110 = dot(g0110, vec4(Pf0.x, Pf1.yz, Pf0.w));
      float n1110 = dot(g1110, vec4(Pf1.xyz, Pf0.w));
      float n0001 = dot(g0001, vec4(Pf0.xyz, Pf1.w));
      float n1001 = dot(g1001, vec4(Pf1.x, Pf0.yz, Pf1.w));
      float n0101 = dot(g0101, vec4(Pf0.x, Pf1.y, Pf0.z, Pf1.w));
      float n1101 = dot(g1101, vec4(Pf1.xy, Pf0.z, Pf1.w));
      float n0011 = dot(g0011, vec4(Pf0.xy, Pf1.zw));
      float n1011 = dot(g1011, vec4(Pf1.x, Pf0.y, Pf1.zw));
      float n0111 = dot(g0111, vec4(Pf0.x, Pf1.yzw));
      float n1111 = dot(g1111, Pf1);

      vec4 fade_xyzw = fade(Pf0);
      vec4 n_0w = mix(vec4(n0000, n1000, n0100, n1100), vec4(n0001, n1001, n0101, n1101), fade_xyzw.w);
      vec4 n_1w = mix(vec4(n0010, n1010, n0110, n1110), vec4(n0011, n1011, n0111, n1111), fade_xyzw.w);
      vec4 n_zw = mix(n_0w, n_1w, fade_xyzw.z);
      vec2 n_yzw = mix(n_zw.xy, n_zw.zw, fade_xyzw.y);
      float n_xyzw = mix(n_yzw.x, n_yzw.y, fade_xyzw.x);
      return 2.2 * n_xyzw;
    }
  `;

  // ---------- 1. Organic Sphere Geometry & Exact Reference Shader ----------
  const SEGMENTS = 256;
  const sphereGeo = new THREE.SphereGeometry(1, SEGMENTS, SEGMENTS);
  sphereGeo.computeTangents();

  const lightAPos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, 0.615, 2.049));
  const lightBPos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, 2.561, -1.844));

  const offsetDir = new THREE.Vector3().setFromSpherical(
    new THREE.Spherical(1, Math.random() * Math.PI, Math.random() * Math.PI * 2)
  );

  const sphereUniforms = {
    uLightAColor: { value: new THREE.Color("#ff3e00") },
    uLightAPosition: { value: lightAPos },
    uLightAIntensity: { value: 1.85 },

    uLightBColor: { value: new THREE.Color("#0063ff") },
    uLightBPosition: { value: lightBPos },
    uLightBIntensity: { value: 1.4 },

    uSubdivision: { value: new THREE.Vector2(SEGMENTS, SEGMENTS) },
    uOffset: { value: new THREE.Vector3() },

    uDistortionFrequency: { value: 1.5 },
    uDistortionStrength: { value: 0.65 },
    uDisplacementFrequency: { value: 2.12 },
    uDisplacementStrength: { value: 0.152 },

    uFresnelOffset: { value: -1.609 },
    uFresnelMultiplier: { value: 3.587 },
    uFresnelPower: { value: 1.793 },

    uTime: { value: 0 },
  };

  const sphereMat = new THREE.ShaderMaterial({
    uniforms: sphereUniforms,
    defines: {
      USE_TANGENT: "",
    },
    vertexShader: `
      #define M_PI 3.1415926535897932384626433832795

      uniform vec3 uLightAColor;
      uniform vec3 uLightAPosition;
      uniform float uLightAIntensity;
      uniform vec3 uLightBColor;
      uniform vec3 uLightBPosition;
      uniform float uLightBIntensity;

      uniform vec2 uSubdivision;
      uniform vec3 uOffset;

      uniform float uDistortionFrequency;
      uniform float uDistortionStrength;
      uniform float uDisplacementFrequency;
      uniform float uDisplacementStrength;

      uniform float uFresnelOffset;
      uniform float uFresnelMultiplier;
      uniform float uFresnelPower;

      uniform float uTime;

      varying vec3 vColor;

      ${PERLIN_4D_GLSL}

      vec3 getDisplacedPosition(vec3 _position) {
        vec3 distoredPosition = _position;
        distoredPosition += perlin4d(vec4(distoredPosition * uDistortionFrequency + uOffset, uTime)) * uDistortionStrength;

        float perlinStrength = perlin4d(vec4(distoredPosition * uDisplacementFrequency + uOffset, uTime));

        vec3 displacedPosition = _position;
        displacedPosition += normalize(_position) * perlinStrength * uDisplacementStrength;

        return displacedPosition;
      }

      void main() {
        vec3 displacedPosition = getDisplacedPosition(position);
        vec4 viewPosition = viewMatrix * vec4(displacedPosition, 1.0);
        gl_Position = projectionMatrix * viewPosition;

        float distanceA = (M_PI * 2.0) / uSubdivision.x;
        float distanceB = M_PI / uSubdivision.x;

        vec3 biTangent = cross(normal, tangent.xyz);

        vec3 positionA = position + tangent.xyz * distanceA;
        vec3 displacedPositionA = getDisplacedPosition(positionA);

        vec3 positionB = position + biTangent.xyz * distanceB;
        vec3 displacedPositionB = getDisplacedPosition(positionB);

        vec3 computedNormal = normalize(
          cross(displacedPositionA - displacedPosition.xyz, displacedPositionB - displacedPosition.xyz)
        );

        vec3 viewDirection = normalize(displacedPosition.xyz - cameraPosition);
        float fresnel = uFresnelOffset + (1.0 + dot(viewDirection, computedNormal)) * uFresnelMultiplier;
        fresnel = pow(max(0.0, fresnel), uFresnelPower);

        float lightAIntensity = max(0.0, -dot(computedNormal.xyz, normalize(-uLightAPosition))) * uLightAIntensity;
        float lightBIntensity = max(0.0, -dot(computedNormal.xyz, normalize(-uLightBPosition))) * uLightBIntensity;

        vec3 color = vec3(0.0);
        color = mix(color, uLightAColor, lightAIntensity * fresnel);
        color = mix(color, uLightBColor, lightBIntensity * fresnel);
        color = mix(color, vec3(1.0), clamp(pow(max(0.0, fresnel - 0.8), 3.0), 0.0, 1.0));

        vColor = color;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, 1.0);
      }
    `,
  });

  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  scene.add(sphereMesh);

  // ---------- 2. Multi-Mip Separable Gaussian Bloom + Violet Tint Composite ----------
  // Matches UnrealBloomPass(strength: 0.8, radius: 0.315, threshold: 0) + #7f00ff tint (0.15)
  const makeRT = (w, h) =>
    new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });

  let sceneRT = makeRT(1, 1);
  let blurRT1A = makeRT(1, 1);
  let blurRT1B = makeRT(1, 1);
  let blurRT2A = makeRT(1, 1);
  let blurRT2B = makeRT(1, 1);
  let blurRT3A = makeRT(1, 1);
  let blurRT3B = makeRT(1, 1);

  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      tInput: { value: null },
      uTexelSize: { value: new THREE.Vector2(1, 1) },
      uDirection: { value: new THREE.Vector2(1, 0) },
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
      uniform sampler2D tInput;
      uniform vec2 uTexelSize;
      uniform vec2 uDirection;

      void main() {
        vec2 off = uTexelSize * uDirection;
        vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
        sum += texture2D(tInput, vUv + off * 1.384615).rgb * 0.316216;
        sum += texture2D(tInput, vUv - off * 1.384615).rgb * 0.316216;
        sum += texture2D(tInput, vUv + off * 3.230769).rgb * 0.070270;
        sum += texture2D(tInput, vUv - off * 3.230769).rgb * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }
    `,
  });
  const blurScene = new THREE.Scene();
  blurScene.add(new THREE.Mesh(quadGeo, blurMat));

  const compositeUniforms = {
    tScene: { value: sceneRT.texture },
    tBlur1: { value: blurRT1B.texture },
    tBlur2: { value: blurRT2B.texture },
    tBlur3: { value: blurRT3B.texture },
    uBloomStrength: { value: 0.8 },
    uTintColor: { value: new THREE.Color("#7f00ff") },
    uTintStrength: { value: 0.15 },
  };

  const compositeMat = new THREE.ShaderMaterial({
    uniforms: compositeUniforms,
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
      uniform sampler2D tScene;
      uniform sampler2D tBlur1;
      uniform sampler2D tBlur2;
      uniform sampler2D tBlur3;
      uniform float uBloomStrength;
      uniform vec3 uTintColor;
      uniform float uTintStrength;

      void main() {
        vec3 base = texture2D(tScene, vUv).rgb;
        vec3 b1 = texture2D(tBlur1, vUv).rgb;
        vec3 b2 = texture2D(tBlur2, vUv).rgb;
        vec3 b3 = texture2D(tBlur3, vUv).rgb;

        vec3 bloom = uBloomStrength * (b1 * 0.72 + b2 * 0.58 + b3 * 0.45);
        bloom = mix(bloom, uTintColor, uTintStrength);

        vec3 col = base + bloom;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const compositeScene = new THREE.Scene();
  compositeScene.add(new THREE.Mesh(quadGeo, compositeMat));

  const runBlur = (srcTex, dstA, dstB, w, h, spread) => {
    blurMat.uniforms.uTexelSize.value.set(spread / w, spread / h);

    blurMat.uniforms.tInput.value = srcTex;
    blurMat.uniforms.uDirection.value.set(1, 0);
    renderer.setRenderTarget(dstA);
    renderer.render(blurScene, postCam);

    blurMat.uniforms.tInput.value = dstA.texture;
    blurMat.uniforms.uDirection.value.set(0, 1);
    renderer.setRenderTarget(dstB);
    renderer.render(blurScene, postCam);
  };

  // ---------- 3. Orbit Camera ----------
  const orbit = {
    azimuth: 0,
    elevation: 0,
    distance: 3.15,
    targetAzimuth: 0,
    targetElevation: 0,
    targetDistance: 3.15,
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
    orbit.targetAzimuth -= dx * 0.0065;
    orbit.targetElevation = Math.max(-1.4, Math.min(1.4, orbit.targetElevation + dy * 0.006));
  });

  canvas.addEventListener("pointerup", () => {
    orbit.dragging = false;
  });
  canvas.addEventListener("pointercancel", () => {
    orbit.dragging = false;
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      orbit.targetDistance = Math.max(2.1, Math.min(6.5, orbit.targetDistance + e.deltaY * 0.003));
    },
    { passive: false }
  );

  // ---------- 4. Optional Microphone Reactivity ----------
  let micReady = false;
  let analyser = null;
  let freqData = null;
  const micBtn = document.getElementById("mic-btn");

  micBtn.addEventListener("click", async () => {
    if (micReady) {
      micReady = false;
      micBtn.classList.remove("active");
      micBtn.textContent = "Mic Audio";
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      freqData = new Uint8Array(analyser.frequencyBinCount);
      micReady = true;
      micBtn.classList.add("active");
      micBtn.textContent = "Mic Active";
    } catch (_) {
      micBtn.textContent = "Mic Denied";
      setTimeout(() => {
        micBtn.textContent = "Mic Audio";
      }, 1800);
    }
  });

  // ---------- 5. Tweaks Panel Wiring ----------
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

  const userDefaults = {
    displacementStrength: 0.152,
    distortionStrength: 0.65,
  };

  const bindRange = (id, valId, cb) => {
    const el = document.getElementById(id);
    const out = document.getElementById(valId);
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      out.textContent = v.toFixed(2);
      cb(v);
    });
  };

  bindRange("dist-freq", "dist-freq-val", (v) => (sphereUniforms.uDistortionFrequency.value = v));
  bindRange("dist-str", "dist-str-val", (v) => {
    userDefaults.distortionStrength = v;
    sphereUniforms.uDistortionStrength.value = v;
  });
  bindRange("disp-freq", "disp-freq-val", (v) => (sphereUniforms.uDisplacementFrequency.value = v));
  bindRange("disp-str", "disp-str-val", (v) => {
    userDefaults.displacementStrength = v;
    sphereUniforms.uDisplacementStrength.value = v;
  });
  bindRange("bloom-str", "bloom-str-val", (v) => (compositeUniforms.uBloomStrength.value = v));

  document.getElementById("light-a-color").addEventListener("input", (e) => {
    sphereUniforms.uLightAColor.value.set(e.target.value);
  });
  document.getElementById("light-b-color").addEventListener("input", (e) => {
    sphereUniforms.uLightBColor.value.set(e.target.value);
  });
  document.getElementById("tint-color").addEventListener("input", (e) => {
    compositeUniforms.uTintColor.value.set(e.target.value);
  });

  // ---------- 6. Resize ----------
  let rtW = 1;
  let rtH = 1;
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    rtW = Math.max(1, Math.floor(w * dpr));
    rtH = Math.max(1, Math.floor(h * dpr));
    sceneRT.setSize(rtW, rtH);
    blurRT1A.setSize(Math.max(1, rtW >> 1), Math.max(1, rtH >> 1));
    blurRT1B.setSize(Math.max(1, rtW >> 1), Math.max(1, rtH >> 1));
    blurRT2A.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 2));
    blurRT2B.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 2));
    blurRT3A.setSize(Math.max(1, rtW >> 3), Math.max(1, rtH >> 3));
    blurRT3B.setSize(Math.max(1, rtW >> 3), Math.max(1, rtH >> 3));
  };
  window.addEventListener("resize", resize);
  resize();

  // ---------- 7. Animation Loop ----------
  const clock = new THREE.Clock();
  let elapsed = 0;

  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const dtMs = dt * 1000;

    // Optional mic modulation
    let speedRate = 0.0003;
    if (micReady && analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      const low = freqData[2] / 255;
      const mid = freqData[14] / 255;
      const high = freqData[38] / 255;
      speedRate = 0.00015 + low * 0.0018;
      sphereUniforms.uDisplacementStrength.value +=
        (userDefaults.displacementStrength + Math.max(low, mid, high) * 0.16 - sphereUniforms.uDisplacementStrength.value) * 0.12;
      sphereUniforms.uDistortionStrength.value +=
        (userDefaults.distortionStrength + high * 1.4 - sphereUniforms.uDistortionStrength.value) * 0.12;
    }

    elapsed += dtMs * speedRate;
    sphereUniforms.uTime.value = elapsed;
    sphereUniforms.uOffset.value.addScaledVector(offsetDir, dtMs * speedRate * 0.45);

    // Smooth camera orbit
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

    // Pass 1: Render sphere to offscreen target
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    // Pass 2: 3-mip separable Gaussian bloom
    runBlur(sceneRT.texture, blurRT1A, blurRT1B, Math.max(1, rtW >> 1), Math.max(1, rtH >> 1), 1.35);
    runBlur(blurRT1B.texture, blurRT2A, blurRT2B, Math.max(1, rtW >> 2), Math.max(1, rtH >> 2), 1.65);
    runBlur(blurRT2B.texture, blurRT3A, blurRT3B, Math.max(1, rtW >> 3), Math.max(1, rtH >> 3), 2.1);

    // Pass 3: Composite scene + violet-tinted bloom to screen
    renderer.setRenderTarget(null);
    renderer.render(compositeScene, postCam);
  };

  animate();
})();
