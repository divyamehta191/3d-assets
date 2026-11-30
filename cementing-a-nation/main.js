const run = document.querySelector(".film-run");
const video = document.querySelector(".cinematic-video");
const chapters = Array.from(document.querySelectorAll(".chapter"));
const chapterButtons = Array.from(document.querySelectorAll(".chapter-button"));
const finale = document.querySelector(".cinematic-finale");
const progressFill = document.querySelector(".film-progress-fill");
const loading = document.querySelector(".film-loading");
const parallax = document.querySelector(".opening-parallax");
const menu = document.querySelector("#main-menu");
const menuToggle = document.querySelector(".menu-toggle");
const filmDialog = document.querySelector(".film-dialog");
const filmPlayer = filmDialog.querySelector("video");

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(min-width: 768px) and (pointer: fine)");

let duration = 0;
let ready = false;
let failed = false;
let primed = false;
let scrollProgress = 0;
let progress = 0;
let failTimer = 0;
let lastTick = 0;

function distance() {
  return Math.max(1, run.offsetHeight - window.innerHeight);
}

function scrollToProgress(value) {
  const top = run.offsetTop + distance() * value;
  window.scrollTo({ top, behavior: "smooth" });
}

function enterFallback() {
  if (failed) return;
  failed = true;
  ready = true;
  clearTimeout(failTimer);
  video.pause();
  run.dataset.mode = "fallback";
  run.dataset.ready = "true";
  run.classList.add("is-finale", "is-opening-gone");
  chapters.forEach((chapter) => {
    chapter.classList.remove("is-on");
    chapter.setAttribute("aria-hidden", "true");
  });
  finale.setAttribute("aria-hidden", "false");
  loading.setAttribute("aria-hidden", "true");
}

function revealFrame() {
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
  return Math.min(progress / 0.84, 1) * Math.max(0, duration - 1 / 24);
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

  const chapter = progress < 0.3 ? 1 : progress < 0.61 ? 2 : 3;
  const showFinale = progress >= 0.82;
  run.dataset.chapter = String(chapter);
  run.classList.toggle("is-finale", showFinale);
  run.classList.toggle("is-opening-gone", progress > 0.07);
  progressFill.style.transform = `scaleX(${progress})`;

  chapters.forEach((item, index) => {
    const on = !showFinale && index === chapter - 1;
    item.classList.toggle("is-on", on);
    item.setAttribute("aria-hidden", String(!on));
  });

  chapterButtons.forEach((button, index) => {
    if (!showFinale && index === chapter - 1) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });

  finale.setAttribute("aria-hidden", String(!showFinale));
  if ("inert" in finale) finale.inert = !showFinale;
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

function readProgress() {
  const value = (window.scrollY - run.offsetTop) / distance();
  return Math.min(1, Math.max(0, value));
}

function markReady() {
  if (failed || !Number.isFinite(video.duration) || video.duration <= 0) return;
  clearTimeout(failTimer);
  duration = video.duration;
  ready = true;
  run.dataset.ready = "true";
  run.dataset.duration = duration.toFixed(3);
  loading.setAttribute("aria-hidden", "true");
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

if (reduceMotion.matches || video.error || video.canPlayType("video/mp4") === "") {
  enterFallback();
}

window.addEventListener("resize", () => {
  scrollProgress = readProgress();
});
requestAnimationFrame(tick);

chapterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (failed || scrollProgress >= 0.8) return;
    scrollToProgress(Number(button.dataset.progress));
  });
});

document.querySelector(".scroll-cue").addEventListener("click", () => {
  scrollToProgress(Math.min(1, scrollProgress + 0.12));
});

document.querySelectorAll("[data-progress]").forEach((link) => {
  if (link.classList.contains("chapter-button")) return;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    scrollToProgress(Number(link.dataset.progress));
  });
});

window.addEventListener(
  "pointermove",
  (event) => {
    if (scrollProgress > 0.13 || !finePointer.matches || event.pointerType !== "mouse") return;
    if (document.querySelector("dialog[open]")) return;
    const x = event.clientX / window.innerWidth - 0.5;
    const y = event.clientY / window.innerHeight - 0.5;
    parallax.style.transform = `perspective(1100px) translate3d(${24 * x}px, ${14 * y}px, 0) rotateX(${6 - 4 * y}deg) rotateY(${-8 + 9 * x}deg)`;
  },
  { passive: true }
);

document.documentElement.addEventListener("pointerleave", () => {
  parallax.style.transform = "";
});

menuToggle.addEventListener("click", () => {
  menu.showModal();
  menuToggle.setAttribute("aria-expanded", "true");
});

menu.addEventListener("close", () => {
  menuToggle.setAttribute("aria-expanded", "false");
});

document.querySelectorAll("[data-close-menu]").forEach((control) => {
  control.addEventListener("click", () => {
    if (menu.open) menu.close();
  });
});

document.querySelector(".finale-link").addEventListener("click", (event) => {
  event.preventDefault();
  if (!failed && scrollProgress < 0.9) scrollToProgress(0.92);
});

document.querySelector(".watch-film").addEventListener("click", () => {
  if (!filmPlayer.getAttribute("src")) {
    filmPlayer.src = "cementing-a-nation-v3-720p.mp4";
  }
  filmDialog.showModal();
  filmPlayer.play().catch(() => {});
});

document.querySelector("[data-close-film]").addEventListener("click", () => {
  filmPlayer.pause();
  filmDialog.close();
});

filmDialog.addEventListener("close", () => filmPlayer.pause());
