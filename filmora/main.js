const runs = [...document.querySelectorAll(".film-run")].map((run) => {
  const video = run.querySelector(".cinematic-video");
  const fill = run.querySelector(".film-progress-fill");
  return {
    run,
    video,
    fill,
    duration: 0,
    ready: false,
    failed: false,
    primed: false,
    scrollProgress: 0,
    progress: 0,
    failTimer: 0,
  };
});

const navLinks = [...document.querySelectorAll(".sections a")];
let lastTick = 0;
let activeId = runs[0].run.id;

function openSection(id) {
  const run = document.getElementById(id);
  if (!run) return;
  window.scrollTo({ top: run.offsetTop, behavior: "smooth" });
}

function distance(run) {
  return Math.max(1, run.offsetHeight - window.innerHeight);
}

function readProgress(run) {
  const value = (window.scrollY - run.offsetTop) / distance(run);
  return Math.min(1, Math.max(0, value));
}

function revealFrame(item) {
  item.run.dataset.frame = "true";
}

function enterFallback(item) {
  if (item.failed) return;
  item.failed = true;
  item.ready = true;
  clearTimeout(item.failTimer);
  item.video.pause();
  item.run.dataset.ready = "true";
  item.run.dataset.frame = "true";
}

function prime(item) {
  if (item.primed || item.failed || !item.ready) return;
  item.primed = true;
  item.video.muted = true;
  const attempt = item.video.play();
  if (!attempt) {
    revealFrame(item);
    return;
  }
  attempt.then(() => revealFrame(item)).catch(() => {
    item.primed = false;
  });
}

function targetTime(item) {
  return item.progress * Math.max(0, item.duration - 1 / 24);
}

function syncVideo(item) {
  const video = item.video;
  if (!item.ready || item.failed || !item.duration || video.seeking) return;
  const diff = targetTime(item) - video.currentTime;
  const playing = !video.paused;

  if (diff > 5.5 || diff < -0.7) {
    if (playing) video.pause();
    video.currentTime = targetTime(item);
    return;
  }

  if (diff > (playing ? 0.025 : 0.08)) {
    const rate = Math.max(0.5, Math.min(4, diff / 0.18));
    if (Math.abs(video.playbackRate - rate) > 0.08) video.playbackRate = rate;
    if (!playing) video.play().then(() => revealFrame(item)).catch(() => {});
    return;
  }

  if (diff < -0.16) {
    if (playing) video.pause();
    video.currentTime = Math.max(0, targetTime(item));
    return;
  }

  if (playing) video.pause();
  revealFrame(item);
}

function render(item) {
  if (item.failed) return;
  item.fill.style.transform = `scaleX(${item.progress})`;
  item.run.classList.toggle("is-moving", item.progress > 0.04);
  syncVideo(item);
}

function markReady(item) {
  if (item.failed || !Number.isFinite(item.video.duration) || item.video.duration <= 0) return;
  clearTimeout(item.failTimer);
  item.duration = item.video.duration;
  item.ready = true;
  item.run.dataset.ready = "true";
  render(item);
  if (readProgress(item.run) < 0.98) prime(item);
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 0.016;
  lastTick = now;
  const mid = window.innerHeight / 2;

  runs.forEach((item) => {
    if (item.failed) return;
    item.scrollProgress = readProgress(item.run);
    if (Math.abs(item.scrollProgress - item.progress) > 0.42) item.progress = item.scrollProgress;
    else item.progress += (item.scrollProgress - item.progress) * (1 - Math.exp(-dt / 0.36));
    if (Math.abs(item.scrollProgress - item.progress) < 0.0005) item.progress = item.scrollProgress;
    render(item);

    const box = item.run.getBoundingClientRect();
    if (box.top <= mid && box.bottom >= mid) activeId = item.run.id;
  });

  navLinks.forEach((link) => {
    if (link.getAttribute("href") === `#${activeId}`) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
}

runs.forEach((item) => {
  item.video.addEventListener("loadeddata", () => markReady(item));
  item.video.addEventListener("canplay", () => markReady(item));
  item.video.addEventListener("seeked", () => revealFrame(item));
  item.video.addEventListener("error", () => enterFallback(item));
  item.failTimer = window.setTimeout(() => enterFallback(item), 14000);
  if (item.video.readyState >= 2) markReady(item);

  item.run.querySelector(".scroll-cue").addEventListener("click", () => {
    const next = item.run.nextElementSibling;
    if (next && next.classList.contains("film-run")) {
      window.scrollTo({ top: next.offsetTop, behavior: "smooth" });
      return;
    }
    window.scrollTo({
      top: item.run.offsetTop + distance(item.run) * Math.min(1, item.scrollProgress + 0.2),
      behavior: "smooth",
    });
  });
});

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openSection(link.getAttribute("href").slice(1));
  });
});

["pointerdown", "wheel", "keydown", "touchstart"].forEach((type) => {
  window.addEventListener(type, () => runs.forEach(prime), { passive: true });
});

if (location.pathname !== "/filmora/" && location.pathname !== "/filmora") {
  history.replaceState(null, "", "/filmora/");
}
requestAnimationFrame(tick);
