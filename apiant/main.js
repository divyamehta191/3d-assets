const run = document.querySelector(".film-run");
const video = document.querySelector(".cinematic-video");
const chapters = Array.from(document.querySelectorAll(".chapter"));
const chapterButtons = Array.from(document.querySelectorAll(".chapter-button"));
const progressFill = document.querySelector(".film-progress-fill");

let duration = 0;
let ready = false;
let failed = false;
let primed = false;
let scrollProgress = 0;
let progress = 0;
let lastTick = 0;
let failTimer = 0;

function distance() {
  return Math.max(1, run.offsetHeight - window.innerHeight);
}

function readProgress() {
  const value = (window.scrollY - run.offsetTop) / distance();
  return Math.min(1, Math.max(0, value));
}

function scrollToProgress(value) {
  window.scrollTo({ top: run.offsetTop + distance() * value, behavior: "smooth" });
}

function revealFrame() {
  run.dataset.frame = "true";
}

function enterFallback() {
  if (failed) return;
  failed = true;
  ready = true;
  clearTimeout(failTimer);
  video.pause();
  run.dataset.ready = "true";
  run.dataset.frame = "true";
}

function prime() {
  if (primed || failed || !ready) return;
  primed = true;
  video.muted = true;
  const attempt = video.play();
  if (!attempt) {
    revealFrame();
    return;
  }
  attempt.then(revealFrame).catch(() => {
    primed = false;
  });
}

function targetTime() {
  return progress * Math.max(0, duration - 1 / 24);
}

function syncVideo() {
  if (!ready || failed || !duration || video.seeking) return;
  const diff = targetTime() - video.currentTime;
  const playing = !video.paused;

  if (diff > 5.5 || diff < -0.7) {
    if (playing) video.pause();
    video.currentTime = targetTime();
    return;
  }

  if (diff > (playing ? 0.025 : 0.08)) {
    const rate = Math.max(0.5, Math.min(4, diff / 0.18));
    if (Math.abs(video.playbackRate - rate) > 0.08) video.playbackRate = rate;
    if (!playing) video.play().then(revealFrame).catch(() => {});
    return;
  }

  if (diff < -0.16) {
    if (playing) video.pause();
    video.currentTime = Math.max(0, targetTime());
    return;
  }

  if (playing) video.pause();
  revealFrame();
}

function render() {
  if (failed) return;
  const chapter = progress < 0.22 ? 1 : progress < 0.46 ? 2 : progress < 0.66 ? 3 : 4;
  run.dataset.chapter = String(chapter);
  progressFill.style.transform = `scaleX(${progress})`;

  chapters.forEach((item, index) => {
    const on = index === chapter - 1;
    item.classList.toggle("is-on", on);
    item.setAttribute("aria-hidden", String(!on));
  });

  chapterButtons.forEach((button, index) => {
    if (index === chapter - 1) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });

  syncVideo();
}

function tick(now) {
  requestAnimationFrame(tick);
  if (failed) return;
  const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 0.016;
  lastTick = now;
  scrollProgress = readProgress();
  if (Math.abs(scrollProgress - progress) > 0.42) progress = scrollProgress;
  else progress += (scrollProgress - progress) * (1 - Math.exp(-dt / 0.36));
  if (Math.abs(scrollProgress - progress) < 0.0005) progress = scrollProgress;
  render();
}

function markReady() {
  if (failed || !Number.isFinite(video.duration) || video.duration <= 0) return;
  clearTimeout(failTimer);
  duration = video.duration;
  ready = true;
  run.dataset.ready = "true";
  render();
  prime();
}

video.addEventListener("loadeddata", markReady);
video.addEventListener("canplay", markReady);
video.addEventListener("seeked", revealFrame);
video.addEventListener("error", enterFallback);
["pointerdown", "wheel", "keydown", "touchstart"].forEach((type) => {
  window.addEventListener(type, prime, { passive: true });
});

failTimer = window.setTimeout(enterFallback, 14000);
if (video.readyState >= 2) markReady();

chapterButtons.forEach((button) => {
  button.addEventListener("click", () => scrollToProgress(Number(button.dataset.progress)));
});

document.querySelectorAll("[data-progress]").forEach((link) => {
  if (link.classList.contains("chapter-button")) return;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    scrollToProgress(Number(link.dataset.progress));
  });
});

document.querySelector(".scroll-cue").addEventListener("click", () => {
  scrollToProgress(Math.min(1, scrollProgress + 0.12));
});

requestAnimationFrame(tick);
