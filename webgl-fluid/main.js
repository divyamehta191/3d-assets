(() => {
  const canvas = document.getElementById("scene");

  const config = {
    SIM_RESOLUTION: 128,
    DYE_RESOLUTION: 1024,
    DENSITY_DISSIPATION: 0.65,
    VELOCITY_DISSIPATION: 0.2,
    PRESSURE: 0.8,
    PRESSURE_ITERATIONS: 20,
    CURL: 30,
    SPLAT_RADIUS: 0.25,
    SPLAT_FORCE: 6000,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 10,
    PAUSED: false,
    BLOOM: true,
    BLOOM_ITERATIONS: 6,
    BLOOM_RESOLUTION: 256,
    BLOOM_INTENSITY: 0.8,
    BLOOM_THRESHOLD: 0.6,
    BLOOM_SOFT_KNEE: 0.7,
  };

  // ---------- WebGL2 Context Setup ----------
  const params = {
    alpha: false,
    depth: false,
    stencil: false,
    antialias: false,
    preserveDrawingBuffer: true,
  };

  const gl = canvas.getContext("webgl2", params);
  if (!gl) {
    document.body.innerHTML =
      '<div style="color:#fff;padding:32px;font-family:sans-serif">WebGL2 is required for this fluid simulation.</div>';
    return;
  }

  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("OES_texture_float_linear");
  const halfFloat = gl.HALF_FLOAT;
  // WebGL2 guarantees linear filtering for HALF_FLOAT textures
  const filtering = gl.LINEAR;

  function testRenderFormat(internalFormat, format, type) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  const formatRGBA = testRenderFormat(gl.RGBA16F, gl.RGBA, halfFloat)
    ? { internalFormat: gl.RGBA16F, format: gl.RGBA }
    : { internalFormat: gl.RGBA, format: gl.RGBA };
  const formatRG = testRenderFormat(gl.RG16F, gl.RG, halfFloat)
    ? { internalFormat: gl.RG16F, format: gl.RG }
    : formatRGBA;
  const formatR = testRenderFormat(gl.R16F, gl.RED, halfFloat)
    ? { internalFormat: gl.R16F, format: gl.RED }
    : formatRGBA;

  // ---------- Shader & Program Helpers ----------
  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function createProgram(vsSource, fsSource) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      uniforms[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { program: prog, uniforms };
  }

  // Fullscreen quad
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);

  function blit(target, clear = false) {
    if (target == null) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } else {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    }
    if (clear) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  // ---------- Shaders ----------
  const baseVertexShader = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPosition;
    out vec2 vUv;
    out vec2 vL;
    out vec2 vR;
    out vec2 vT;
    out vec2 vB;
    uniform vec2 texelSize;
    void main() {
      vUv = aPosition * 0.5 + 0.5;
      vL = vUv - vec2(texelSize.x, 0.0);
      vR = vUv + vec2(texelSize.x, 0.0);
      vT = vUv + vec2(0.0, texelSize.y);
      vB = vUv - vec2(0.0, texelSize.y);
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;

  const clearShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    out vec4 fragColor;
    uniform sampler2D uTexture;
    uniform float value;
    void main() {
      fragColor = value * texture(uTexture, vUv);
    }
  `;

  const splatShader = `#version 300 es
    precision highp float;
    in vec2 vUv;
    out vec4 fragColor;
    uniform sampler2D uTarget;
    uniform float aspectRatio;
    uniform vec3 color;
    uniform vec2 point;
    uniform float radius;
    void main() {
      vec2 p = vUv - point.xy;
      p.x *= aspectRatio;
      vec3 splat = exp(-dot(p, p) / radius) * color;
      vec3 base = texture(uTarget, vUv).xyz;
      fragColor = vec4(base + splat, 1.0);
    }
  `;

  const advectionShader = `#version 300 es
    precision highp float;
    in vec2 vUv;
    out vec4 fragColor;
    uniform sampler2D uVelocity;
    uniform sampler2D uSource;
    uniform vec2 texelSize;
    uniform float dt;
    uniform float dissipation;
    void main() {
      vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
      vec4 result = texture(uSource, coord);
      float decay = 1.0 + dissipation * dt;
      fragColor = result / decay;
    }
  `;

  const divergenceShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uVelocity;
    void main() {
      float L = texture(uVelocity, vL).x;
      float R = texture(uVelocity, vR).x;
      float T = texture(uVelocity, vT).y;
      float B = texture(uVelocity, vB).y;
      vec2 C = texture(uVelocity, vUv).xy;
      if (vL.x < 0.0) L = -C.x;
      if (vR.x > 1.0) R = -C.x;
      if (vT.y > 1.0) T = -C.y;
      if (vB.y < 0.0) B = -C.y;
      float div = 0.5 * (R - L + T - B);
      fragColor = vec4(div, 0.0, 0.0, 1.0);
    }
  `;

  const curlShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uVelocity;
    void main() {
      float L = texture(uVelocity, vL).y;
      float R = texture(uVelocity, vR).y;
      float T = texture(uVelocity, vT).x;
      float B = texture(uVelocity, vB).x;
      float vorticity = R - L - T + B;
      fragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
    }
  `;

  const vorticityShader = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uVelocity;
    uniform sampler2D uCurl;
    uniform float curl;
    uniform float dt;
    void main() {
      float L = texture(uCurl, vL).x;
      float R = texture(uCurl, vR).x;
      float T = texture(uCurl, vT).x;
      float B = texture(uCurl, vB).x;
      float C = texture(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 0.0001;
      force *= curl * C;
      force.y *= -1.0;
      vec2 vel = texture(uVelocity, vUv).xy;
      vel += force * dt;
      vel = clamp(vel, -1000.0, 1000.0);
      fragColor = vec4(vel, 0.0, 1.0);
    }
  `;

  const pressureShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uPressure;
    uniform sampler2D uDivergence;
    void main() {
      float L = texture(uPressure, vL).x;
      float R = texture(uPressure, vR).x;
      float T = texture(uPressure, vT).x;
      float B = texture(uPressure, vB).x;
      float div = texture(uDivergence, vUv).x;
      float p = (L + R + B + T - div) * 0.25;
      fragColor = vec4(p, 0.0, 0.0, 1.0);
    }
  `;

  const gradientSubtractShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uPressure;
    uniform sampler2D uVelocity;
    void main() {
      float L = texture(uPressure, vL).x;
      float R = texture(uPressure, vR).x;
      float T = texture(uPressure, vT).x;
      float B = texture(uPressure, vB).x;
      vec2 vel = texture(uVelocity, vUv).xy;
      vel.xy -= vec2(R - L, T - B);
      fragColor = vec4(vel, 0.0, 1.0);
    }
  `;

  const bloomPrefilterShader = `#version 300 es
    precision mediump float;
    in vec2 vUv;
    out vec4 fragColor;
    uniform sampler2D uTexture;
    uniform vec3 curve;
    uniform float threshold;
    void main() {
      vec3 c = texture(uTexture, vUv).rgb;
      float br = max(c.r, max(c.g, c.b));
      float rq = clamp(br - curve.x, 0.0, curve.y);
      rq = curve.z * rq * rq;
      c *= max(rq, br - threshold) / max(br, 0.0001);
      fragColor = vec4(c, 0.0);
    }
  `;

  const bloomBlurShader = `#version 300 es
    precision mediump float;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uTexture;
    void main() {
      vec4 sum = vec4(0.0);
      sum += texture(uTexture, vL);
      sum += texture(uTexture, vR);
      sum += texture(uTexture, vT);
      sum += texture(uTexture, vB);
      fragColor = sum * 0.25;
    }
  `;

  const bloomFinalShader = `#version 300 es
    precision mediump float;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uTexture;
    uniform float intensity;
    void main() {
      vec4 sum = vec4(0.0);
      sum += texture(uTexture, vL);
      sum += texture(uTexture, vR);
      sum += texture(uTexture, vT);
      sum += texture(uTexture, vB);
      fragColor = sum * 0.25 * intensity;
    }
  `;

  const displayShader = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec2 vL;
    in vec2 vR;
    in vec2 vT;
    in vec2 vB;
    out vec4 fragColor;
    uniform sampler2D uTexture;
    uniform sampler2D uBloom;
    uniform int uShading;
    uniform int uBloomEnabled;

    vec3 linearToGamma(vec3 color) {
      color = max(color, vec3(0.0));
      return max(1.055 * pow(color, vec3(0.416666667)) - 0.055, vec3(0.0));
    }

    void main() {
      vec3 c = texture(uTexture, vUv).rgb;

      if (uShading == 1) {
        vec3 lc = texture(uTexture, vL).rgb;
        vec3 rc = texture(uTexture, vR).rgb;
        vec3 tc = texture(uTexture, vT).rgb;
        vec3 bc = texture(uTexture, vB).rgb;

        float dx = length(rc) - length(lc);
        float dy = length(tc) - length(bc);

        vec3 n = normalize(vec3(dx, dy, 0.015));
        vec3 l = vec3(0.0, 0.0, 1.0);
        float diffuse = clamp(dot(n, l) + 0.7, 0.7, 1.0);
        c *= diffuse;
      }

      if (uBloomEnabled == 1) {
        vec3 bloom = texture(uBloom, vUv).rgb;
        bloom = linearToGamma(bloom);
        c += bloom;
      }

      float a = max(c.r, max(c.g, c.b));
      fragColor = vec4(c, a);
    }
  `;

  const clearProgram = createProgram(baseVertexShader, clearShader);
  const splatProgram = createProgram(baseVertexShader, splatShader);
  const advectionProgram = createProgram(baseVertexShader, advectionShader);
  const divergenceProgram = createProgram(baseVertexShader, divergenceShader);
  const curlProgram = createProgram(baseVertexShader, curlShader);
  const vorticityProgram = createProgram(baseVertexShader, vorticityShader);
  const pressureProgram = createProgram(baseVertexShader, pressureShader);
  const gradSubProgram = createProgram(baseVertexShader, gradientSubtractShader);
  const bloomPrefilterProgram = createProgram(baseVertexShader, bloomPrefilterShader);
  const bloomBlurProgram = createProgram(baseVertexShader, bloomBlurShader);
  const bloomFinalProgram = createProgram(baseVertexShader, bloomFinalShader);
  const displayProgram = createProgram(baseVertexShader, displayShader);

  // ---------- Framebuffer Objects ----------
  function createFBO(w, h, internalFormat, format, type, filter) {
    gl.activeTexture(gl.TEXTURE0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);

    return {
      texture,
      fbo,
      width: w,
      height: h,
      texelSizeX: 1 / w,
      texelSizeY: 1 / h,
      attach(id) {
        gl.activeTexture(gl.TEXTURE0 + id);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return id;
      },
    };
  }

  function createDoubleFBO(w, h, internalFormat, format, type, filter) {
    let fbo1 = createFBO(w, h, internalFormat, format, type, filter);
    let fbo2 = createFBO(w, h, internalFormat, format, type, filter);
    return {
      width: w,
      height: h,
      texelSizeX: fbo1.texelSizeX,
      texelSizeY: fbo1.texelSizeY,
      get read() {
        return fbo1;
      },
      get write() {
        return fbo2;
      },
      swap() {
        const tmp = fbo1;
        fbo1 = fbo2;
        fbo2 = tmp;
      },
    };
  }

  function getResolution(resolution) {
    let aspectRatio = gl.drawingBufferWidth / Math.max(gl.drawingBufferHeight, 1);
    if (aspectRatio < 1) aspectRatio = 1 / aspectRatio;
    const min = Math.round(resolution);
    const max = Math.round(resolution * aspectRatio);
    return gl.drawingBufferWidth > gl.drawingBufferHeight
      ? { width: max, height: min }
      : { width: min, height: max };
  }

  let dye, velocity, divergence, curl, pressure, bloom;
  const bloomFramebuffers = [];

  function initFramebuffers() {
    const simRes = getResolution(config.SIM_RESOLUTION);
    const dyeRes = getResolution(config.DYE_RESOLUTION);

    dye = createDoubleFBO(dyeRes.width, dyeRes.height, formatRGBA.internalFormat, formatRGBA.format, halfFloat, filtering);
    velocity = createDoubleFBO(simRes.width, simRes.height, formatRG.internalFormat, formatRG.format, halfFloat, filtering);
    divergence = createFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloat, gl.NEAREST);
    curl = createFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloat, gl.NEAREST);
    pressure = createDoubleFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloat, gl.NEAREST);

    const bloomRes = getResolution(config.BLOOM_RESOLUTION);
    bloom = createFBO(bloomRes.width, bloomRes.height, formatRGBA.internalFormat, formatRGBA.format, halfFloat, filtering);
    bloomFramebuffers.length = 0;
    for (let i = 0; i < config.BLOOM_ITERATIONS; i++) {
      const w = bloomRes.width >> (i + 1);
      const h = bloomRes.height >> (i + 1);
      if (w < 2 || h < 2) break;
      bloomFramebuffers.push(createFBO(w, h, formatRGBA.internalFormat, formatRGBA.format, halfFloat, filtering));
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      initFramebuffers();
      return true;
    }
    return false;
  }

  resizeCanvas();

  // ---------- Color & Splat Helpers ----------
  function HSVtoRGB(h, s, v) {
    let r, g, b;
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    switch (i % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      case 5: r = v; g = p; b = q; break;
    }
    return { r, g, b };
  }

  function generateColor() {
    const c = HSVtoRGB(Math.random(), 1.0, 1.0);
    c.r *= 0.16;
    c.g *= 0.16;
    c.b *= 0.16;
    return c;
  }

  function correctRadius(radius) {
    const aspectRatio = canvas.width / Math.max(canvas.height, 1);
    return aspectRatio > 1 ? radius * aspectRatio : radius;
  }

  function splat(x, y, dx, dy, color) {
    gl.useProgram(splatProgram.program);
    gl.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
    gl.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / Math.max(canvas.height, 1));
    gl.uniform2f(splatProgram.uniforms.point, x, y);
    gl.uniform3f(splatProgram.uniforms.color, dx, dy, 0.0);
    gl.uniform1f(splatProgram.uniforms.radius, correctRadius(config.SPLAT_RADIUS / 100.0));
    blit(velocity.write);
    velocity.swap();

    gl.uniform1i(splatProgram.uniforms.uTarget, dye.read.attach(0));
    gl.uniform3f(splatProgram.uniforms.color, color.r, color.g, color.b);
    blit(dye.write);
    dye.swap();
  }

  function multipleSplats(amount) {
    for (let i = 0; i < amount; i++) {
      const color = generateColor();
      color.r *= 10.0;
      color.g *= 10.0;
      color.b *= 10.0;
      const x = Math.random();
      const y = Math.random();
      const dx = 1000 * (Math.random() - 0.5);
      const dy = 1000 * (Math.random() - 0.5);
      splat(x, y, dx, dy, color);
    }
  }

  // ---------- Pointer / Multi-Touch Interaction ----------
  const pointers = new Map();

  function createPointer(id, x, y) {
    return {
      id,
      texcoordX: x / window.innerWidth,
      texcoordY: 1 - y / window.innerHeight,
      prevTexcoordX: x / window.innerWidth,
      prevTexcoordY: 1 - y / window.innerHeight,
      deltaX: 0,
      deltaY: 0,
      down: true,
      moved: false,
      color: generateColor(),
    };
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = createPointer(e.pointerId, e.clientX, e.clientY);
    const c = generateColor();
    c.r *= 6.0;
    c.g *= 6.0;
    c.b *= 6.0;
    p.color = c;
    pointers.set(e.pointerId, p);
  });

  canvas.addEventListener("pointermove", (e) => {
    let p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType !== "mouse") return;
      p = createPointer(e.pointerId, e.clientX, e.clientY);
      p.down = false;
      pointers.set(e.pointerId, p);
    }
    p.prevTexcoordX = p.texcoordX;
    p.prevTexcoordY = p.texcoordY;
    p.texcoordX = e.clientX / window.innerWidth;
    p.texcoordY = 1 - e.clientY / window.innerHeight;
    const aspect = canvas.width / Math.max(canvas.height, 1);
    p.deltaX = (p.texcoordX - p.prevTexcoordX) * (aspect < 1 ? aspect : 1);
    p.deltaY = (p.texcoordY - p.prevTexcoordY) * (aspect > 1 ? 1 / aspect : 1);
    p.moved = Math.abs(p.deltaX) > 0 || Math.abs(p.deltaY) > 0;
  });

  const endPointer = (e) => {
    const p = pointers.get(e.pointerId);
    if (p) p.down = false;
    if (e.pointerType !== "mouse") pointers.delete(e.pointerId);
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      multipleSplats(parseInt(Math.random() * 14, 10) + 5);
    } else if (e.key === "p" || e.key === "P") {
      config.PAUSED = !config.PAUSED;
      document.getElementById("paused").checked = config.PAUSED;
    }
  });

  // ---------- Simulation Step & Bloom ----------
  function step(dt) {
    gl.disable(gl.BLEND);

    // 1. Curl
    gl.useProgram(curlProgram.program);
    gl.uniform2f(curlProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(curlProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(curl);

    // 2. Vorticity confinement
    gl.useProgram(vorticityProgram.program);
    gl.uniform2f(vorticityProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(vorticityProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(vorticityProgram.uniforms.uCurl, curl.attach(1));
    gl.uniform1f(vorticityProgram.uniforms.curl, config.CURL);
    gl.uniform1f(vorticityProgram.uniforms.dt, dt);
    blit(velocity.write);
    velocity.swap();

    // 3. Divergence
    gl.useProgram(divergenceProgram.program);
    gl.uniform2f(divergenceProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(divergenceProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(divergence);

    // 4. Clear pressure
    gl.useProgram(clearProgram.program);
    gl.uniform1i(clearProgram.uniforms.uTexture, pressure.read.attach(0));
    gl.uniform1f(clearProgram.uniforms.value, config.PRESSURE);
    blit(pressure.write);
    pressure.swap();

    // 5. Jacobi Pressure solve
    gl.useProgram(pressureProgram.program);
    gl.uniform2f(pressureProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(pressureProgram.uniforms.uDivergence, divergence.attach(0));
    for (let i = 0; i < config.PRESSURE_ITERATIONS; i++) {
      gl.uniform1i(pressureProgram.uniforms.uPressure, pressure.read.attach(1));
      blit(pressure.write);
      pressure.swap();
    }

    // 6. Gradient subtract
    gl.useProgram(gradSubProgram.program);
    gl.uniform2f(gradSubProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(gradSubProgram.uniforms.uPressure, pressure.read.attach(0));
    gl.uniform1i(gradSubProgram.uniforms.uVelocity, velocity.read.attach(1));
    blit(velocity.write);
    velocity.swap();

    // 7. Advect velocity
    gl.useProgram(advectionProgram.program);
    gl.uniform2f(advectionProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    const velId = velocity.read.attach(0);
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velId);
    gl.uniform1i(advectionProgram.uniforms.uSource, velId);
    gl.uniform1f(advectionProgram.uniforms.dt, dt);
    gl.uniform1f(advectionProgram.uniforms.dissipation, config.VELOCITY_DISSIPATION);
    blit(velocity.write);
    velocity.swap();

    // 8. Advect dye
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(advectionProgram.uniforms.uSource, dye.read.attach(1));
    gl.uniform1f(advectionProgram.uniforms.dissipation, config.DENSITY_DISSIPATION);
    blit(dye.write);
    dye.swap();
  }

  function applyBloom(source, destination) {
    if (bloomFramebuffers.length < 2) return;
    let last = destination;

    gl.disable(gl.BLEND);
    gl.useProgram(bloomPrefilterProgram.program);
    const knee = config.BLOOM_THRESHOLD * config.BLOOM_SOFT_KNEE + 0.0001;
    gl.uniform3f(
      bloomPrefilterProgram.uniforms.curve,
      config.BLOOM_THRESHOLD - knee,
      knee * 2,
      0.25 / knee
    );
    gl.uniform1f(bloomPrefilterProgram.uniforms.threshold, config.BLOOM_THRESHOLD);
    gl.uniform1i(bloomPrefilterProgram.uniforms.uTexture, source.attach(0));
    blit(last);

    gl.useProgram(bloomBlurProgram.program);
    for (let i = 0; i < bloomFramebuffers.length; i++) {
      const dest = bloomFramebuffers[i];
      gl.uniform2f(bloomBlurProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
      gl.uniform1i(bloomBlurProgram.uniforms.uTexture, last.attach(0));
      blit(dest);
      last = dest;
    }

    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.BLEND);
    for (let i = bloomFramebuffers.length - 2; i >= 0; i--) {
      const baseTex = bloomFramebuffers[i];
      gl.uniform2f(bloomBlurProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
      gl.uniform1i(bloomBlurProgram.uniforms.uTexture, last.attach(0));
      gl.viewport(0, 0, baseTex.width, baseTex.height);
      blit(baseTex);
      last = baseTex;
    }

    gl.disable(gl.BLEND);
    gl.useProgram(bloomFinalProgram.program);
    gl.uniform2f(bloomFinalProgram.uniforms.texelSize, last.texelSizeX, last.texelSizeY);
    gl.uniform1i(bloomFinalProgram.uniforms.uTexture, last.attach(0));
    gl.uniform1f(bloomFinalProgram.uniforms.intensity, config.BLOOM_INTENSITY);
    blit(destination);
  }

  function render() {
    if (config.BLOOM) {
      applyBloom(dye.read, bloom);
    }

    gl.disable(gl.BLEND);
    gl.useProgram(displayProgram.program);
    gl.uniform2f(
      displayProgram.uniforms.texelSize,
      1 / Math.max(gl.drawingBufferWidth, 1),
      1 / Math.max(gl.drawingBufferHeight, 1)
    );
    gl.uniform1i(displayProgram.uniforms.uTexture, dye.read.attach(0));
    gl.uniform1i(displayProgram.uniforms.uBloom, bloom.attach(1));
    gl.uniform1i(displayProgram.uniforms.uShading, config.SHADING ? 1 : 0);
    gl.uniform1i(displayProgram.uniforms.uBloomEnabled, config.BLOOM ? 1 : 0);
    blit(null, true);
  }

  // ---------- Controls Wiring ----------
  const toggleBtn = document.getElementById("toggle-panel");
  const panelBody = document.getElementById("panel-body");
  toggleBtn.addEventListener("click", () => {
    const isHidden = panelBody.hasAttribute("hidden");
    if (isHidden) {
      panelBody.removeAttribute("hidden");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      panelBody.setAttribute("hidden", "");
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

  bindRange("density", "densityVal", 2, (v) => (config.DENSITY_DISSIPATION = v));
  bindRange("velocity", "velocityVal", 2, (v) => (config.VELOCITY_DISSIPATION = v));
  bindRange("pressure", "pressureVal", 2, (v) => (config.PRESSURE = v));
  bindRange("curl", "curlVal", 0, (v) => (config.CURL = v));
  bindRange("splatRadius", "splatRadiusVal", 2, (v) => (config.SPLAT_RADIUS = v));
  bindRange("bloomIntensity", "bloomIntensityVal", 2, (v) => (config.BLOOM_INTENSITY = v));

  document.getElementById("shading").addEventListener("change", (e) => (config.SHADING = e.target.checked));
  document.getElementById("bloom").addEventListener("change", (e) => (config.BLOOM = e.target.checked));
  document.getElementById("colorful").addEventListener("change", (e) => (config.COLORFUL = e.target.checked));
  document.getElementById("paused").addEventListener("change", (e) => (config.PAUSED = e.target.checked));

  document.getElementById("splat-btn").addEventListener("click", () => {
    multipleSplats(parseInt(Math.random() * 14, 10) + 6);
  });

  document.getElementById("clear-btn").addEventListener("click", () => {
    initFramebuffers();
  });

  document.getElementById("save-btn").addEventListener("click", () => {
    render();
    const link = document.createElement("a");
    link.download = "webgl-fluid.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  });

  // Initial dramatic burst of colorful fluid on load + warm-up swirl steps
  multipleSplats(parseInt(Math.random() * 8, 10) + 10);
  for (let i = 0; i < 14; i++) {
    step(0.016);
  }

  // ---------- Main Loop ----------
  let lastTime = performance.now();
  let colorUpdateTimer = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastTime) / 1000, 0.016666);
    lastTime = now;

    if (resizeCanvas()) {
      multipleSplats(8);
    }

    if (config.COLORFUL) {
      colorUpdateTimer += dt * config.COLOR_UPDATE_SPEED;
      if (colorUpdateTimer >= 1) {
        colorUpdateTimer = colorUpdateTimer % 1;
        pointers.forEach((p) => {
          const c = generateColor();
          c.r *= 5.5;
          c.g *= 5.5;
          c.b *= 5.5;
          p.color = c;
        });
      }
    }

    pointers.forEach((p) => {
      if (p.moved) {
        p.moved = false;
        splat(
          p.texcoordX,
          p.texcoordY,
          p.deltaX * config.SPLAT_FORCE,
          p.deltaY * config.SPLAT_FORCE,
          p.color
        );
      }
    });

    if (!config.PAUSED) {
      step(dt);
    }
    render();
  }

  requestAnimationFrame(loop);
})();
