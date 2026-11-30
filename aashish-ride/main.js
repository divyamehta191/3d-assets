/**
 * Boot shell for aashishpandey.com — uses the site's real world-v7.js
 * (procedural ride) + matching HUD. Scroll drives world.setTarget().
 */
import { createWorld } from "./assets/js/world-v7.js";

const STOPS = [
  {
    name: "Bangalore",
    client: "",
    title: "Ride out of Bangalore",
    meta: "Start of the road · dusk",
    body: "Dusk on the highway. Scroll to ride — each stop is a program that shipped.",
    stats: [],
    slug: "",
  },
  {
    name: "Liquid I.V.",
    client: "Liquid I.V. · Unilever",
    title: "Liquid I.V. Shopify rollout across 15 markets",
    meta: "via Langoor (an LS Digital company) · Dec 2025 – present · Shopify multi-store",
    body: "A Shopify rollout across 15 markets. Canada, Australia, Mexico and Brazil got their own stores. The EU markets share one backend. Nine new EU markets went live in H1 2026 while BAU ran on the markets already in production.",
    stats: [
      { v: "15", l: "markets in scope" },
      { v: "12+", l: "live on platform" },
      { v: "9", l: "new EU markets, H1 2026" },
    ],
    slug: "work-liquid-iv",
  },
  {
    name: "Talenti",
    client: "Talenti · The Magnum Ice Cream Company",
    title: "Talenti Canada website launched in 20 days",
    meta: "via Langoor · from 15 Dec 2025 · Magnum CA platform",
    body: "A new Talenti website for Canada, live before the product reached the shelves.",
    stats: [
      { v: "20 days", l: "brief to live" },
      { v: "5", l: "person team" },
      { v: "Canada", l: "new market" },
    ],
    slug: "work-talenti",
  },
  {
    name: "StoryNest",
    client: "StoryNest · Knowledge Units Solutions",
    title: "StoryNest SEO and growth, 100K to 400K users",
    meta: "Feb – Sep 2024",
    body: "Seven months as project manager, solution architect and SEO strategist while StoryNest grew from 100K to 400K users.",
    stats: [
      { v: "100K → 400K", l: "users" },
      { v: "4×", l: "growth" },
      { v: "7 mo", l: "engagement" },
    ],
    slug: "work-storynest",
  },
  {
    name: "CEAT Specialty",
    client: "CEAT Specialty · CEAT Ltd",
    title: "CEAT Specialty AEM vendor transition, zero downtime",
    meta: "via Langoor · May 2026 – present · Adobe Experience Manager 6.5",
    body: "Took over a live AEM platform from a leaving vendor. The site never went down.",
    stats: [
      { v: "Zero", l: "downtime at handover" },
      { v: "47", l: "items in ~4 months" },
      { v: "8", l: "workstreams" },
    ],
    slug: "work-ceat-specialty",
  },
  {
    name: "The turn-off",
    client: "",
    title: "Highway ends · forest trail begins",
    meta: "Biome change",
    body: "The trail thins here — dirt roads mean fewer people, better views.",
    stats: [],
    slug: "how-this-site-was-built",
  },
  {
    name: "More work",
    client: "",
    title: "More client sites",
    meta: "Portfolio logbook",
    body: "Eight more projects in the logbook — Shopify, WordPress, Webflow and beyond.",
    stats: [],
    slug: "portfolio",
  },
  {
    name: "The workshop",
    client: "",
    title: "After hours · homelab & RC",
    meta: "Workshop stop",
    body: "Custom ROMs, Raspberry Pi, and the things built after shipping.",
    stats: [],
    slug: "how-this-site-was-built",
  },
  {
    name: "Campfire",
    client: "",
    title: "End of the road",
    meta: "Résumé · contact",
    body: "Sit a while. Warm light, quiet score, and a way to get in touch.",
    stats: [],
    slug: "contact",
  },
];

const host = document.getElementById("world-host");
const hero = document.getElementById("hero");
const stopBar = document.getElementById("stopBar");
const stopLabel = document.getElementById("stopLabel");
const dots = document.getElementById("dots");
const panel = document.getElementById("panel");
const boot = document.getElementById("boot");
const bootFill = document.getElementById("bootFill");
const watchPlace = document.getElementById("watchPlace");
const watchHint = document.getElementById("watchHint");
const watchRing = document.getElementById("watchRing");

let world = null;
let auto = false;
let stopIndex = 0;
let free = false;

STOPS.forEach((_, i) => {
  const s = document.createElement("span");
  if (i === 0) s.className = "on";
  dots.appendChild(s);
});

function scrollProgress() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? scrollY / max : 0;
}

function setScrollTo(t, smooth = true) {
  const max = document.documentElement.scrollHeight - innerHeight;
  window.scrollTo({ top: Math.max(0, Math.min(1, t)) * max, behavior: smooth ? "smooth" : "auto" });
}

function nearestStop(t) {
  // 9 story segments across 0..1 (campfire near end)
  const i = Math.round(t * (STOPS.length - 1));
  return Math.max(0, Math.min(STOPS.length - 1, i));
}

function showStop(i, t) {
  stopIndex = i;
  const s = STOPS[i];
  stopLabel.textContent = `${String(i).padStart(2, "0")} · ${s.name}`;
  [...dots.children].forEach((d, di) => d.classList.toggle("on", di === i));
  watchPlace.textContent = s.name;
  watchHint.textContent = i === 0 && t < 0.02 ? "SCROLL TO RIDE" : `${Math.round(t * 100)}% · NEXT`;
  watchRing.style.background = `conic-gradient(#7ff3e1 ${t * 360}deg, rgba(255,255,255,0.06) 0deg)`;

  hero.classList.toggle("is-away", t > 0.035);
  stopBar.classList.toggle("is-on", t > 0.02);

  if (t > 0.04 && i > 0) {
    panel.hidden = false;
    document.getElementById("panelStop").textContent = `Stop ${String(i).padStart(2, "0")} / 09`;
    document.getElementById("panelKm").textContent = `KM ${String(Math.round(t * 1575)).padStart(4, "0")}`;
    document.getElementById("panelClient").textContent = s.client;
    document.getElementById("panelTitle").textContent = s.title;
    document.getElementById("panelMeta").textContent = s.meta;
    document.getElementById("panelBody").textContent = s.body;
    const stats = document.getElementById("panelStats");
    stats.innerHTML = s.stats
      .map((x) => `<div><strong>${x.v}</strong><span>${x.l}</span></div>`)
      .join("");
    const link = document.getElementById("panelLink");
    link.href = s.slug ? `https://aashishpandey.com/${s.slug}` : "https://aashishpandey.com/portfolio";
  } else {
    panel.hidden = true;
  }
}

function goStop(i) {
  i = Math.max(0, Math.min(STOPS.length - 1, i));
  auto = false;
  document.getElementById("autoBtn").textContent = "▷ Or take the 2-min auto tour";
  setScrollTo(i / (STOPS.length - 1));
}

function onScroll() {
  const t = scrollProgress();
  if (world) world.setTarget(t);
  showStop(nearestStop(t), t);
}

window.addEventListener("scroll", onScroll, { passive: true });

document.getElementById("nextBtn").onclick = () => goStop(stopIndex + 1);
document.getElementById("prevBtn").onclick = () => goStop(stopIndex - 1);
document.getElementById("crownBtn").onclick = () => goStop(stopIndex + 1);
document.getElementById("sideBtn").onclick = () => goStop(stopIndex - 1);
document.getElementById("homeBtn").onclick = () => {
  auto = false;
  setScrollTo(0);
};
document.getElementById("closePanel").onclick = () => {
  panel.hidden = true;
};
document.getElementById("autoBtn").onclick = () => {
  auto = !auto;
  document.getElementById("autoBtn").textContent = auto
    ? "■ Stop tour"
    : "▷ Or take the 2-min auto tour";
};
document.getElementById("exploreBtn").onclick = () => {
  if (!world) return;
  free = !free;
  world.setFree(free);
  document.getElementById("exploreBtn").textContent = free ? "Exit explore" : "Explore";
  if (free) {
    hero.classList.add("is-away");
    stopBar.classList.remove("is-on");
    panel.hidden = true;
  } else {
    onScroll();
  }
};
document.getElementById("settingsBtn").onclick = () => {
  alert(
    "Graphics & audio settings live on the full site.\nOpen aashishpandey.com for day cycle, weather, season and score toggles."
  );
};

function tickAuto() {
  if (auto) {
    const t = Math.min(1, scrollProgress() + 0.00055);
    setScrollTo(t, false);
    if (t >= 1) {
      auto = false;
      document.getElementById("autoBtn").textContent = "▷ Or take the 2-min auto tour";
    }
  }
  requestAnimationFrame(tickAuto);
}
requestAnimationFrame(tickAuto);

bootFill.style.width = "18%";

const mobile = matchMedia("(max-width: 820px)").matches || "ontouchstart" in window;

createWorld(host, {
  mobile,
  lowPower: mobile || (navigator.hardwareConcurrency || 8) <= 4,
  notes: [],
  onReady() {
    bootFill.style.width = "100%";
    setTimeout(() => {
      boot.classList.add("is-gone");
      if (world && world.skipIntro) world.skipIntro();
      onScroll();
    }, 400);
  },
  onError(err) {
    console.error(err);
    boot.querySelector("p").textContent = "Engine failed to start — check console";
  },
})
  .then((w) => {
    world = w;
    if (!w) return;
    bootFill.style.width = "72%";
    // nudge load progress while deferred chunks stream in
    let p = 72;
    const iv = setInterval(() => {
      p = Math.min(96, p + 2);
      bootFill.style.width = p + "%";
      if (p >= 96) clearInterval(iv);
    }, 200);
  })
  .catch((err) => {
    console.error(err);
    boot.querySelector("p").textContent = "Could not load the 3D world";
  });
