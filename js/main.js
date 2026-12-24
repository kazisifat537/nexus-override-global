import { applyTranslations, t } from "./i18n.js";
import { initRouter, navigateTo, refreshRevealObserver } from "./router.js";
import { initPlateSandbox } from "./sandbox.js";

let appData = null;
function getStored(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function setStored(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function getVotes() {
  try { const votes = JSON.parse(getStored("nog_votes", "[]")); return new Set(Array.isArray(votes) ? votes : []); } catch { return new Set(); }
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
}
let currentLang = getStored("nog_lang", "en") === "bn" ? "bn" : "en";
let activeProdFilter = "all";
let activeDivFilter = "all";
let activeFeatureTab = "plate";
let activeDeviceMode = "desktop";
let activeDocTab = "doc-install";
let heroSlideIndex = 0;
let heroTimer = null;
let cmdSelectedIndex = 0;
let filteredCommands = [];
let sandboxApi = null;

const ICONS = {
  layers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  cpu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`,
  flask: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6.5L4.5 19A2 2 0 0 0 6.2 22h11.6a2 2 0 0 0 1.7-3L14 9.5V3"/></svg>`
};

const toastEl = document.getElementById("toast");
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2700);
}

function detectOS() {
  const ua = navigator.userAgent || "";
  return /Android/i.test(ua) ? "android" : /Windows/i.test(ua) ? "windows" : "other";
}

let versionObserverStarted = false;

function syncVersionInDom(ver, root = document.body) {
  if (!ver || !root) return;
  const target = `v${ver}`;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest("#noaChangelog, script, style, textarea, input")) continue;
    const next = node.nodeValue.replace(/\bv\d+\.\d+(?:\.\d+)?(?!\+)\b/gi, target);
    if (next !== node.nodeValue) node.nodeValue = next;
  }
}

function enableAutoVersionSync(data) {
  const ver = data?.noa?.version;
  if (!ver) return;
  syncVersionInDom(ver, document.body);
  if (versionObserverStarted) return;
  versionObserverStarted = true;
  const observer = new MutationObserver((mutations) => {
    const currentVer = appData?.noa?.version;
    if (!currentVer) return;
    mutations.forEach((m) => {
      if (m.target && m.target.nodeType === Node.ELEMENT_NODE) {
        syncVersionInDom(currentVer, m.target);
      }
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

/* Live GitHub Releases Auto-Sync (Version, Sizes, Links & Changelog) */
async function syncGitHubRelease(data) {
  const repo = data?.company?.githubRepo;
  if (!repo || repo.includes("YOUR_USERNAME")) {
    enableAutoVersionSync(data);
    return;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return;
    const rel = await res.json();

    if (typeof rel.tag_name !== "string" || !/^v?\d+\.\d+\.\d+$/i.test(rel.tag_name)) return;
    const releaseTag = rel.tag_name;
    const compare = (a, b) => {
      const aa = String(a).replace(/^v/i, "").split(".").map(Number);
      const bb = String(b).replace(/^v/i, "").split(".").map(Number);
      for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] - bb[i];
      return 0;
    };
    if (compare(releaseTag, data.noa.version) < 0) return;
    const assetPrefix = `https://github.com/${repo}/releases/download/${releaseTag}/`;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const selectAsset = (ext) => assets.find((a) => typeof a.name === "string" && a.name.toLowerCase().endsWith(ext)
      && typeof a.browser_download_url === "string" && a.browser_download_url.startsWith(assetPrefix)
      && Number.isFinite(a.size) && a.size > 0 && /^sha256:[a-f0-9]{64}$/i.test(a.digest || ""));
    const exe = selectAsset(".exe");
    const apk = selectAsset(".apk");
    // Keep the last pinned complete release when the latest release lacks either validated digest.
    if (!exe || !apk) return;
    if (rel.tag_name) {
      const ver = rel.tag_name.replace(/^v/i, "");
      const tagLabel = `v${ver}`;
      data.noa.version = ver;

      if (Array.isArray(data.divisions)) {
        const noaDiv = data.divisions.find((d) => d.id === "apparel-tech" || d.status === "active");
        if (noaDiv) noaDiv.version = tagLabel;
      }

      if (Array.isArray(data.products)) {
        const noaProd = data.products.find((p) => p.id === "noa" || p.status === "active");
        if (noaProd) {
          noaProd.version = tagLabel;
          if (noaProd.badge_en) noaProd.badge_en = noaProd.badge_en.replace(/\bv\d+\.\d+\.\d+\b/gi, tagLabel);
          if (noaProd.badge_bn) noaProd.badge_bn = noaProd.badge_bn.replace(/\bv\d+\.\d+\.\d+\b/gi, tagLabel);
        }
      }

      if (Array.isArray(data.noa?.changelog)) {
        const exists = data.noa.changelog.some((c) => c.version.toLowerCase() === tagLabel.toLowerCase());
        if (!exists) {
          const dt = rel.published_at
            ? new Date(rel.published_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })
            : "Latest";
          const notes = (rel.body || "")
            .split(/\r?\n/)
            .map((line) => line.replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean);
          data.noa.changelog.unshift({
            version: tagLabel,
            date: dt,
            notes_en: notes.length ? notes : [`Latest Windows (.exe) and Android (.apk) release (${tagLabel}).`],
            notes_bn: notes.length ? notes : [`Windows (.exe) ও Android (.apk)-এর সর্বশেষ রিলিজ (${tagLabel})।`]
          });
        }
      }
    }

    for (const [platform, asset] of [["windows", exe], ["android", apk]]) {
      const info = data.noa.downloads[platform];
      info.url = asset.browser_download_url;
      info.size = `${(asset.size / 1048576).toFixed(1)} MB`;
      info.sha256 = asset.digest.slice(7).toLowerCase();
      info.virustotal = `https://www.virustotal.com/gui/file/${info.sha256}`;
    }
  } catch {
    // Gracefully keep products.json defaults
  } finally {
    enableAutoVersionSync(data);
  }
}
/* 1. Auto-Cycling Multi-Product Company Showcase Window */
function getHeroSlides() {
  const bn = currentLang === "bn";
  return [
    {
      title: bn ? "Nexus Override Global — ইকোসিস্টেম হাব" : "Nexus Override Global — Ecosystem Hub",
      tag: bn ? "৪টি ডিভিশন" : "4 Divisions",
      ctaRoute: "products",
      ctaText: bn ? "সব প্রোডাক্ট →" : "All Products →",
      html: `
        <div class="mock-kpi-row">
          <div class="mock-kpi"><small>${bn ? "সক্রিয় অ্যাপ" : "Active Apps"}</small><strong>NOA v${(appData?.noa?.version || "1.2.0").replace(/^v/i, "")}</strong></div>
          <div class="mock-kpi"><small>${bn ? "পাইপলাইন" : "In Pipeline"}</small><strong>AI &amp; Cloud</strong></div>
          <div class="mock-kpi"><small>${bn ? "রোডম্যাপ" : "Roadmap"}</small><strong>5 Phases</strong></div>
        </div>
        <div class="mock-row"><span><strong>Nexus Apparel Tech</strong> · NOA (Win &amp; Android)</span><span class="badge badge-active">${bn ? "লাইভ" : "Live"}</span></div>
        <div class="mock-row"><span><strong>Nexus AI</strong> · Automation &amp; Copilots</span><span class="badge badge-rd">R&amp;D</span></div>
        <div class="mock-row"><span><strong>Nexus Cloud &amp; Labs</strong> · SaaS &amp; Tools</span><span class="badge badge-planned">${bn ? "আপকামিং" : "Upcoming"}</span></div>
      `
    },
    {
      title: bn ? "ফ্ল্যাগশিপ #০১ — NOA অপারেশন ড্যাশবোর্ড" : "Flagship #01 — NOA Operations Suite",
      tag: "Windows & Android",
      ctaRoute: "noa",
      ctaText: bn ? "NOA দেখুন →" : "Open NOA →",
      html: `
        <div class="mock-kpi-row">
          <div class="mock-kpi"><small>${bn ? "চলমান জব" : "Active Jobs"}</small><strong>48</strong></div>
          <div class="mock-kpi"><small>${bn ? "পেন্ডিং চালান" : "Ready Challans"}</small><strong>12</strong></div>
          <div class="mock-kpi"><small>${bn ? "প্লেট এক্সপোর্ট" : "Plates Exported"}</small><strong>126</strong></div>
        </div>
        <div class="mock-row"><span><strong>PO #8841</strong> · Multi-Style Hangtag (350 GSM)</span><span class="badge badge-active">PI Ready</span></div>
        <div class="mock-row"><span><strong>CH-2026-109</strong> · Delivery Challan &amp; Mushak 6.3</span><span class="badge badge-rd">PDF Verified</span></div>
      `
    },
    {
      title: bn ? "ফ্ল্যাগশিপ #০১ — Auto-Layout ভেক্টর ইঞ্জিন" : "Flagship #01 — Auto-Layout Plate Engine",
      tag: "Illustrator SVG",
      ctaRoute: "noa",
      ctaText: bn ? "স্যান্ডবক্স টেস্ট →" : "Try Sandbox →",
      html: `
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:12px;background:#07070b;border:1px solid var(--border);border-radius:10px;margin-bottom:12px">
          ${Array.from({ length: 8 }).map(() => `<div style="height:48px;border:1px solid #818cf8;background:rgba(99,102,241,0.16);border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:0.65rem;color:#c7d2fe" class="mono">50×90</div>`).join("")}
        </div>
        <div class="mock-row"><span>${bn ? "ব্লিড + ক্রপ মার্ক + স্পট UV লেয়ার" : "Bleed 3mm · Crop Marks · Spot UV"}</span><span class="mono" style="color:#6ee7b7">1:1 mm SVG</span></div>
        <div class="mock-row"><span>${bn ? "ফ্রন্ট-ব্যাক অটো মিরর প্লেট" : "Front-Back Auto Mirror Plate"}</span><span class="badge badge-rd">PDF + SVG</span></div>
      `
    }
  ];
}

function renderHeroShowcase() {
  const slides = getHeroSlides();
  const s = slides[heroSlideIndex % slides.length];
  const titleEl = document.getElementById("heroWinTitle");
  const tagEl = document.getElementById("heroWinTag");
  const bodyEl = document.getElementById("heroWinBody");
  const dotsEl = document.getElementById("heroSlideDots");
  const ctaEl = document.getElementById("heroWinCta");
  if (!bodyEl) return;

  titleEl.textContent = s.title;
  tagEl.textContent = s.tag;
  bodyEl.innerHTML = s.html;
  if (ctaEl) {
    ctaEl.dataset.route = s.ctaRoute;
    ctaEl.textContent = s.ctaText;
  }
  dotsEl.innerHTML = slides.map((_, i) => `
    <button class="slide-dot ${i === heroSlideIndex ? "active" : ""}" data-slide="${i}" aria-label="Slide ${i + 1}"></button>
  `).join("");
}

function startHeroCycle() {
  clearInterval(heroTimer);
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  heroTimer = setInterval(() => {
    heroSlideIndex = (heroSlideIndex + 1) % 3;
    renderHeroShowcase();
  }, 4400);
}

/* 2. Home Asymmetric Bento Grid */
function renderHomeBento() {
  if (!appData) return;
  const wrap = document.getElementById("homeBentoGrid");
  if (!wrap) return;
  const bn = currentLang === "bn";
  const [noaDiv, aiDiv, cloudDiv, labsDiv] = appData.divisions;

  wrap.innerHTML = `
    <article class="card spotlight-card bento-span-7 reveal">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <span class="card-icon">${ICONS[noaDiv.icon]}</span>
        <span class="badge badge-active">${bn ? noaDiv.badge_bn : noaDiv.badge_en} · ${noaDiv.version}</span>
      </div>
      <h3>${noaDiv.name} — ${noaDiv.productName}</h3>
      <p>${bn ? noaDiv.summary_bn : noaDiv.summary_en}</p>
      <div class="mock-kpi-row" style="margin-top:18px">
        <div class="mock-kpi"><small>${bn ? "ডকুমেন্টেশন" : "Compliance"}</small><strong>PI · Challan · 6.3</strong></div>
        <div class="mock-kpi"><small>${bn ? "প্রিপ্রেস" : "Prepress"}</small><strong>Plate PDF &amp; SVG</strong></div>
        <div class="mock-kpi"><small>${bn ? "প্ল্যাটফর্ম" : "Platforms"}</small><strong>Win · Android</strong></div>
      </div>
      <div class="btn-group" style="margin-top:16px">
        <button class="btn btn-accent btn-sm" data-route="noa">${bn ? "NOA বিস্তারিত দেখুন →" : "Open NOA Flagship →"}</button>
        <button class="btn btn-secondary btn-sm" data-open-modal="downloadModal">${bn ? "ডাউনলোড v" + appData.noa.version : "Download v" + appData.noa.version}</button>
      </div>
    </article>

    <article class="card spotlight-card bento-span-5 reveal">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span class="card-icon">${ICONS[aiDiv.icon]}</span>
        <span class="badge badge-rd">${bn ? aiDiv.badge_bn : aiDiv.badge_en}</span>
      </div>
      <h3>${aiDiv.name}</h3>
      <div class="mono" style="font-size:0.76rem;color:#a5b4fc;margin-top:4px">${aiDiv.productName}</div>
      <p>${bn ? aiDiv.summary_bn : aiDiv.summary_en}</p>
      <button class="btn btn-secondary btn-sm open-notify-btn" style="margin-top:18px" data-div="${aiDiv.name}">${bn ? "আর্লি অ্যাক্সেস নোটিফাই" : "Notify Me"}</button>
    </article>

    <article class="card spotlight-card bento-span-6 reveal">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span class="card-icon">${ICONS[cloudDiv.icon]}</span>
        <span class="badge badge-planned">${bn ? cloudDiv.badge_bn : cloudDiv.badge_en}</span>
      </div>
      <h3>${cloudDiv.name}</h3>
      <p>${bn ? cloudDiv.summary_bn : cloudDiv.summary_en}</p>
    </article>

    <article class="card spotlight-card bento-span-6 reveal">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span class="card-icon">${ICONS[labsDiv.icon]}</span>
        <span class="badge badge-planned">${bn ? labsDiv.badge_bn : labsDiv.badge_en}</span>
      </div>
      <h3>${labsDiv.name}</h3>
      <p>${bn ? labsDiv.summary_bn : labsDiv.summary_en}</p>
    </article>
  `;
}

/* 3. Scalable Multi-Product Catalog Page */
function renderProductsPage() {
  if (!appData) return;
  const grid = document.getElementById("productsGrid");
  if (!grid) return;
  const bn = currentLang === "bn";
  const items = appData.products.filter((p) => activeProdFilter === "all" || p.status === activeProdFilter);

  grid.innerHTML = items.map((prod) => {
    const badgeCls = prod.status === "available" ? "badge-active" : prod.status === "development" ? "badge-rd" : "badge-planned";
    const actions = prod.route
      ? `<div class="btn-group" style="margin-top:18px">
           <button class="btn btn-accent btn-sm" data-route="${prod.route}">${bn ? "প্রোডাক্ট বিস্তারিত →" : "Product Details →"}</button>
           <button class="btn btn-secondary btn-sm" data-open-modal="downloadModal">${bn ? "ডাউনলোড" : "Download"}</button>
         </div>`
      : `<div style="margin-top:18px">
           <button class="btn btn-secondary btn-sm open-notify-btn" data-div="${prod.name}">${bn ? "লঞ্চ নোটিফাই করুন" : "Notify Me on Launch"}</button>
         </div>`;

    return `
      <article class="card spotlight-card reveal visible">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <span class="card-icon">${ICONS[prod.icon]}</span>
          <span class="badge ${badgeCls}">${bn ? prod.badge_bn : prod.badge_en}</span>
        </div>
        <h3>${prod.name}</h3>
        <div class="mono" style="font-size:0.76rem;color:#a5b4fc;margin-top:4px">${prod.division}</div>
        <div style="font-size:0.79rem;color:var(--text-subtle);margin-top:3px">${bn ? prod.platforms_bn : prod.platforms_en}</div>
        <p>${bn ? prod.summary_bn : prod.summary_en}</p>
        ${actions}
      </article>
    `;
  }).join("");
}

/* 4. Divisions Page */
function renderDivisionsPage() {
  if (!appData) return;
  const grid = document.getElementById("divisionsGrid");
  if (!grid) return;
  const bn = currentLang === "bn";
  const items = appData.divisions.filter((d) => activeDivFilter === "all" || d.status === activeDivFilter);

  grid.innerHTML = items.map((div) => {
    const badgeCls = div.status === "active" ? "badge-active" : div.status === "rd" ? "badge-rd" : "badge-planned";
    const action = div.status === "active"
      ? `<button class="btn btn-accent btn-sm" data-route="noa">${bn ? "NOA ফ্ল্যাগশিপ দেখুন →" : "Explore NOA Flagship →"}</button>`
      : `<button class="btn btn-secondary btn-sm open-notify-btn" data-div="${div.name}">${bn ? "আপডেট নোটিফাই করুন" : "Notify Me"}</button>`;

    return `
      <article class="card spotlight-card reveal visible">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <span class="card-icon">${ICONS[div.icon]}</span>
          <span class="badge ${badgeCls}">${bn ? div.badge_bn : div.badge_en}</span>
        </div>
        <h3>${div.name}</h3>
        <div class="mono" style="font-size:0.78rem;color:#a5b4fc;margin-top:4px">${div.productName} · ${div.version}</div>
        <div style="font-size:0.8rem;color:var(--text-subtle);margin-top:4px">${bn ? div.market_bn : div.market_en}</div>
        <p>${bn ? div.summary_bn : div.summary_en}</p>
        <div style="margin-top:18px">${action}</div>
      </article>
    `;
  }).join("");
}

/* 5. NOA Flagship Detail Page */
function updateNoaSmartCta() {
  const btn = document.getElementById("noaSmartDownloadBtn");
  if (!btn || !appData) return;
  const os = detectOS();
  const ver = appData.noa.version;
  if (currentLang === "bn") {
    btn.textContent = os === "android"
      ? `Android (.apk) ডাউনলোড — v${ver}`
      : os === "windows" ? `Windows (.exe) ডাউনলোড — v${ver}` : `NOA ডাউনলোড — v${ver}`;
  } else {
    btn.textContent = os === "android"
      ? `Download for Android (.apk) — v${ver}`
      : os === "windows" ? `Download for Windows (.exe) — v${ver}` : `Download NOA — v${ver}`;
  }
}

function getFeatureSpecs() {
  const bn = currentLang === "bn";
  return {
    plate: {
      tab: bn ? "অটো প্লেট ও ভেক্টর SVG" : "Auto Plate & Vector SVG",
      title: bn ? "প্রিন্ট-রেডি প্লেট ও Adobe Illustrator SVG এক্সপোর্ট" : "Print-Ready Plate Layouts & Illustrator SVG",
      desc: bn
        ? "ব্লিড, ক্রপ মার্ক, ডাই-লাইন, ফ্রন্ট-ব্যাক অটো মিরর এবং স্পট UV/ফয়েল সেপারেশনসহ সর্বোচ্চ আপস হিসাব করে প্রিন্ট-রেডি PDF ও ভেক্টর SVG তৈরি করুন।"
        : "Auto-calculate optimal ups per sheet with bleed, crop marks, front-back auto mirror, Spot UV/Foil separation layers, and exact 1:1 vector SVG files for Adobe Illustrator.",
      bullets: bn
        ? ["ব্লিড, ক্রপ ও ডাই-লাইন অটোমেশন", "ফ্রন্ট-ব্যাক মিরর এবং স্পট UV / ফয়েল প্লেট", "Illustrator ও Affinity ১:১ ভেক্টর SVG"]
        : ["Automatic bleed, crop & die marks", "Front-back auto mirror & Spot UV / Foil plates", "Direct 1:1 mm SVG export for Illustrator & Affinity"],
      mockTitle: "NOA · Auto-Layout Studio",
      mockBody: `
        <div class="mock-row"><span>Sheet: 450×320mm · Hangtag 50×90</span><span class="badge badge-active">21 Ups</span></div>
        <div class="mock-row"><span>Layers: CMYK + Die + Spot UV</span><span class="mono" style="color:#c084fc">3 Plates</span></div>
        <div class="mock-row"><span>Output: Vector SVG + Print PDF</span><span class="badge badge-rd">Ready</span></div>
      `
    },
    challan: {
      tab: bn ? "চালান ও মূসক ৬.৩" : "Challan & Mushak 6.3",
      title: bn ? "তাৎক্ষণিক PDF ডেলিভারি চালান ও মূসক ৬.৩" : "Instant PDF Delivery Challan & Mushak 6.3",
      desc: bn
        ? "অ্যাক্টিভ অর্ডার থেকে এক ক্লিকে ডেলিভারি চালান এবং ভ্যাট কমপ্লায়েন্ট মূসক ৬.৩ PDF তৈরি ও প্রিন্ট করুন—কোনো ম্যানুয়াল ভুল ছাড়াই।"
        : "Generate structured delivery challans and VAT-compliant Mushak 6.3 forms directly from active jobs—ready to print or share via WhatsApp in seconds.",
      bullets: bn
        ? ["সিঙ্গেল-আইটেম ফ্যাক্টরি স্ট্যান্ডার্ড চালান", "ভ্যাট কমপ্লায়েন্ট মূসক ৬.৩ PDF জেনারেটর", "এক ক্লিকে প্রিন্ট ও শেয়ার"]
        : ["Clean single-item factory-standard delivery challans", "Automated VAT Mushak 6.3 PDF layout", "Direct print & share from PC or Android"],
      mockTitle: "NOA · Dispatch & Compliance",
      mockBody: `
        <div class="mock-row"><span>Challan #CH-2026-214</span><span class="badge badge-active">PDF Ready</span></div>
        <div class="mock-row"><span>Mushak 6.3 · VAT 15% Auto-Calc</span><span class="mono" style="color:#6ee7b7">Verified</span></div>
        <div class="mock-row"><span>Qty: 25,000 pcs · 14 Cartons</span><span class="badge badge-planned">Signed</span></div>
      `
    },
    pi: {
      tab: bn ? "অটোমেটিক PI ও মাল্টি-স্টাইল" : "Automatic PI & Multi-Style",
      title: bn ? "মাল্টি-স্টাইল অর্ডার ও অটোমেটিক প্রোফর্মা ইনভয়েস" : "Multi-Style Jobs & Automated Proforma Invoices",
      desc: bn
        ? "একই জবে একাধিক স্টাইল, কালার-ওয়াইজ সাইজ, PO নম্বর, GSM ও ডজন/পিস রেট সংরক্ষণ করে নির্ভুল PI তৈরি করুন।"
        : "Track PO numbers, multiple styles, color-wise size breakdowns, GSM specs, and dozen/piece pricing inside one job—then generate accurate PIs instantly.",
      bullets: bn
        ? ["মাল্টি-স্টাইল ও কালার-ওয়াইজ সাইজ ব্রেকডাউন", "ডজন, পিস ও GSM ইউনিট সাপোর্ট", "যেকোনো সময় অর্ডার এডিট ও রিভিশন"]
        : ["Multi-style & color-wise size matrices", "Dozen, piece, and GSM unit calculations", "Full order editing with instant PI recalculation"],
      mockTitle: "NOA · Proforma Invoice Engine",
      mockBody: `
        <div class="mock-row"><span>PO #8841 · 4 Styles · 350 GSM</span><span class="mono" style="color:#a5b4fc">$3,450</span></div>
        <div class="mock-row"><span>Rate Unit: Per Dozen &amp; Per 1,000 pcs</span><span class="badge badge-active">Auto Sum</span></div>
        <div class="mock-row"><span>Buyer Approval Copy (PDF)</span><span class="badge badge-rd">Exported</span></div>
      `
    },
    sync: {
      tab: bn ? "মাল্টি-ইউজার ও PC–ফোন সিঙ্ক" : "Multi-User & PC–Phone Sync",
      title: bn ? "কোম্পানি ওয়ার্কস্পেস লগইন ও ক্রস-ডিভাইস সিঙ্ক" : "Company Login & Real-Time PC–Phone Sync",
      desc: bn
        ? "অফিসের Windows পিসিতে কাজ করুন আর বাইরে থেকে Android ফোনে সাথে সাথে আপডেট দেখুন—অফলাইন-ফার্স্ট স্টোরেজ ও ক্লাউড সিঙ্কসহ।"
        : "Stay productive across office Windows desktops and Android phones with offline-first local storage, company user login, and live cloud synchronization.",
      bullets: bn
        ? ["মাল্টি-ইউজার কোম্পানি লগইন", "অফলাইন লোকাল ডেটাবেস + ক্লাউড সিঙ্ক", "ইংরেজি ও বাংলা ইন্টারফেস সুইচ"]
        : ["Role-based company workspace login", "Offline-first storage with cloud sync", "Built-in English & বাংলা interface toggle"],
      mockTitle: "NOA · Cloud Workspace Sync",
      mockBody: `
        <div class="mock-row"><span>Office Windows PC (v1.1.0)</span><span class="badge badge-active">Online</span></div>
        <div class="mock-row"><span>Merchandiser Android App</span><span class="badge badge-active">Synced 2s ago</span></div>
        <div class="mock-row"><span>Offline Cache · 142 Records</span><span class="mono" style="color:#6ee7b7">Protected</span></div>
      `
    }
  };
}

function renderNoaFeatures() {
  const specs = getFeatureSpecs();
  const tabsBar = document.getElementById("noaFeatureTabs");
  const stage = document.getElementById("noaFeatureStage");
  if (!tabsBar || !stage) return;

  tabsBar.innerHTML = Object.entries(specs).map(([key, item]) => `
    <button class="tab-btn ${key === activeFeatureTab ? "active" : ""}" data-feat-tab="${key}">${item.tab}</button>
  `).join("");

  const cur = specs[activeFeatureTab] || specs.plate;
  const bn = currentLang === "bn";
  stage.innerHTML = `
    <div>
      <h3 style="margin-top:0;font-size:1.3rem">${cur.title}</h3>
      <p style="margin-top:10px">${cur.desc}</p>
      <ul style="margin-top:16px;padding-left:18px;color:#d4d4d8;font-size:0.9rem;display:grid;gap:8px">
        ${cur.bullets.map((b) => `<li>${b}</li>`).join("")}
      </ul>
    </div>
    <div>
      <div style="display:flex;justify-content:flex-end;margin-bottom:10px">
        <div class="device-toggle">
          <button class="device-btn ${activeDeviceMode === "desktop" ? "active" : ""}" data-dev-mode="desktop">${bn ? "ডেক্সটপ" : "Desktop"}</button>
          <button class="device-btn ${activeDeviceMode === "mobile" ? "active" : ""}" data-dev-mode="mobile">${bn ? "মোবাইল" : "Mobile"}</button>
        </div>
      </div>
      <div class="app-window mockup-frame ${activeDeviceMode === "mobile" ? "mobile-mode" : ""}">
        <div class="app-window-bar">
          <div class="win-dots"><span></span><span></span><span></span></div>
          <span class="mono">${cur.mockTitle}</span>
        </div>
        <div style="padding:16px">${cur.mockBody}</div>
      </div>
    </div>
  `;
}

function renderQuickDocs() {
  if (!appData) return;
  const tabsWrap = document.getElementById("noaDocsTabs");
  const bodyWrap = document.getElementById("noaDocsBody");
  if (!tabsWrap || !bodyWrap) return;
  const bn = currentLang === "bn";

  tabsWrap.innerHTML = appData.noa.docs.map((d) => `
    <button class="tab-btn ${d.id === activeDocTab ? "active" : ""}" data-doc-tab="${d.id}">${bn ? d.tab_bn : d.tab_en}</button>
  `).join("");

  const cur = appData.noa.docs.find((d) => d.id === activeDocTab) || appData.noa.docs[0];
  const steps = bn ? cur.steps_bn : cur.steps_en;
  bodyWrap.innerHTML = `
    <h3 style="margin-top:0">${bn ? cur.title_bn : cur.title_en}</h3>
    <ol style="margin-top:14px;padding-left:20px;color:var(--text-muted);font-size:0.93rem;display:grid;gap:10px">
      ${steps.map((s) => `<li>${s}</li>`).join("")}
    </ol>
  `;
}

function renderSysReq() {
  if (!appData) return;
  const tbody = document.getElementById("sysReqBody");
  if (!tbody) return;
  const bn = currentLang === "bn";
  tbody.innerHTML = appData.noa.sysReq.map((r) => `
    <tr>
      <td><strong>${bn ? r.spec_bn : r.spec_en}</strong></td>
      <td style="color:var(--text-muted)">${r.win}</td>
      <td style="color:var(--text-muted)">${r.android}</td>
    </tr>
  `).join("");
}

function renderChangelog() {
  if (!appData) return;
  const wrap = document.getElementById("noaChangelog");
  if (!wrap) return;
  const key = currentLang === "bn" ? "notes_bn" : "notes_en";
  wrap.innerHTML = appData.noa.changelog.map((rel) => `
    <div class="card reveal visible">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <strong class="mono" style="color:#a5b4fc">${rel.version}</strong>
        <span class="mono" style="font-size:0.8rem;color:var(--text-subtle)">${rel.date}</span>
      </div>
      <ul style="margin-top:12px;padding-left:18px;color:var(--text-muted);font-size:0.9rem;display:grid;gap:7px">
        ${rel[key].map((n) => `<li>${escapeHtml(n)}</li>`).join("")}
      </ul>
    </div>
  `).join("");
}

/* 6. 5-Phase Roadmap 3-Column Board + Progress Bar */
function renderRoadmap() {
  if (!appData) return;
  const board = document.getElementById("roadmapBoard");
  const fill = document.getElementById("roadmapProgressFill");
  const pctEl = document.getElementById("roadmapProgressPct");
  if (!board) return;

  const pct = Math.min(100, Math.max(0, Number(appData.company.overallProgress) || 0));
  if (fill) fill.style.width = `${pct}%`;
  if (pctEl) pctEl.textContent = `${pct}%`;

  const bn = currentLang === "bn";
  const votedSet = getVotes();

  const cols = [
    { key: "completed", title: t(currentLang, "rm_col_done"), badge: "badge-active" },
    { key: "in-progress", title: t(currentLang, "rm_col_prog"), badge: "badge-rd" },
    { key: "planned", title: t(currentLang, "rm_col_plan"), badge: "badge-planned" }
  ];

  board.innerHTML = cols.map((col) => {
    const items = appData.roadmap.filter((r) => r.status === col.key);
    return `
      <div class="board-col">
        <div class="board-col-head">
          <span>${col.title}</span>
          <span class="badge ${col.badge}">${items.length}</span>
        </div>
        ${items.map((item) => {
          const voted = votedSet.has(item.id);
          return `
            <div class="card roadmap-card spotlight-card">
              <div class="mono" style="font-size:0.74rem;color:#a5b4fc">PHASE ${item.step}</div>
              <h3 style="font-size:1.02rem;margin-top:6px">${bn ? item.title_bn : item.title_en}</h3>
              <p style="font-size:0.86rem">${bn ? item.desc_bn : item.desc_en}</p>
              <button class="upvote-btn ${voted ? "voted" : ""}" data-upvote="${item.id}" aria-pressed="${voted}">
                <span>▲</span>
                <span>${voted ? (bn ? "আগ্রহ সংরক্ষিত" : "Interest saved") : (bn ? "আগ্রহ জানান" : "Mark interest")}</span>
              </button>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }).join("");
}

/* 7. FAQs */
function renderFaqs() {
  if (!appData) return;
  const wrap = document.getElementById("faqList");
  if (!wrap) return;
  const bn = currentLang === "bn";
  wrap.innerHTML = appData.faqs.map((item) => `
    <div class="faq-item">
      <button class="faq-q" aria-expanded="false">
        <span>${bn ? item.q_bn : item.q_en}</span>
        <span class="faq-plus">+</span>
      </button>
      <div class="faq-a">${bn ? item.a_bn : item.a_en}</div>
    </div>
  `).join("");
}

/* 8. Download Modal */
function renderDownloadModal() {
  if (!appData) return;
  const body = document.getElementById("downloadModalBody");
  if (!body) return;
  const os = detectOS();
  const bn = currentLang === "bn";
  const { windows, android } = appData.noa.downloads;

  const card = (info, isPrimary) => `
    <div class="card" style="margin-bottom:14px;padding:18px;${isPrimary ? "border-color:var(--accent)" : ""}">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>
          <strong>${bn ? info.label_bn : info.label_en}</strong>
          ${isPrimary ? `<span class="badge badge-rd" style="margin-left:8px">${bn ? "আপনার ডিভাইসের জন্য" : "Recommended"}</span>` : ""}
          <div style="font-size:0.8rem;color:var(--text-subtle);margin-top:3px">${info.req} · ${info.size} · v${appData.noa.version}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <a class="btn btn-secondary btn-sm" href="${info.virustotal}" target="_blank" rel="noopener">${bn ? "VirusTotal স্ক্যান" : "VirusTotal"}</a>
          <a class="btn ${isPrimary ? "btn-accent" : "btn-primary"} btn-sm" href="${info.url}" target="_blank" rel="noopener">${bn ? "ডাউনলোড" : "Download"}</a>
        </div>
      </div>
      <div class="code-box" style="margin-top:12px">
        <span>SHA-256: ${info.sha256}</span>
        <button class="btn btn-secondary btn-sm copy-sha" data-sha="${info.sha256}">${bn ? "কপি" : "Copy"}</button>
      </div>
    </div>
  `;

  body.innerHTML = `
    ${os === "android" ? card(android, true) + card(windows, false) : card(windows, os === "windows") + card(android, false)}
    <div style="margin-top:16px;font-size:0.84rem;color:var(--text-muted)">
      <strong style="color:var(--text)">${bn ? "৩ ধাপের ইনস্টলেশন গাইড:" : "3-Step Install Guide:"}</strong>
      <ol style="margin-top:8px;padding-left:18px;display:grid;gap:5px">
        ${bn ? `
          <li>ওপরের বাটন থেকে আপনার অপারেটিং সিস্টেম অনুযায়ী ইনস্টলার ডাউনলোড করুন।</li>
          <li>ইনস্টলের আগে ফাইলের SHA-256 মিলিয়ে VirusTotal রিপোর্ট দেখুন। একটি স্ক্যান নিরাপত্তার নিশ্চয়তা নয়।</li>
          <li>নিরাপত্তা সতর্কতা এলে ইনস্টল থামিয়ে সহায়তার জন্য যোগাযোগ করুন। যাচাই সম্পন্ন হলে NOA চালু করুন।</li>
        ` : `
          <li>Download the installer matching your operating system above.</li>
          <li>Before installation, compare the file's SHA-256 and review its VirusTotal report. A scan is not a guarantee of safety.</li>
          <li>If your device shows a security warning, stop and contact support. Launch NOA only after verification.</li>
        `}
      </ol>
    </div>
  `;
}

/* 9. Command Palette */
function getCommands() {
  const bn = currentLang === "bn";
  return [
    { label: bn ? "হোম পেজে যান" : "Go to Home", hint: "Page", action: () => navigateTo("home") },
    { label: bn ? "সব প্রোডাক্ট দেখুন" : "Browse All Products", hint: "Page", action: () => navigateTo("products") },
    { label: bn ? "বিজনেস ডিভিশনগুলো দেখুন" : "View Business Divisions", hint: "Page", action: () => navigateTo("divisions") },
    { label: bn ? "Nexus Override Apparel (NOA) খুলুন" : "Open Nexus Override Apparel (NOA)", hint: "Flagship", action: () => navigateTo("noa") },
    { label: bn ? `NOA v${appData?.noa?.version || "1.2.0"} ডাউনলোড করুন (.exe / .apk)` : `Download NOA v${appData?.noa?.version || "1.2.0"} (.exe / .apk)`, hint: "Action", action: () => openModal("downloadModal") },
    { label: bn ? "৫-ধাপের গ্রোথ রোডম্যাপ দেখুন" : "View 5-Phase Growth Roadmap", hint: "Page", action: () => navigateTo("roadmap") },
    { label: bn ? "Nexus Override Global সম্পর্কে জানুন" : "About Nexus Override Global", hint: "Page", action: () => navigateTo("about") },
    { label: bn ? "যোগাযোগ করুন" : "Contact Us", hint: "Page", action: () => navigateTo("contact") },
    { label: bn ? "প্রাইভেসি পলিসি পড়ুন" : "Read Privacy Policy", hint: "Legal", action: () => openModal("privacyModal") },
    { label: bn ? "ব্যবহারের শর্তাবলী পড়ুন" : "Read Terms of Use", hint: "Legal", action: () => openModal("termsModal") },
    { label: bn ? "ভাষা পরিবর্তন: English / বাংলা" : "Switch Language: English / বাংলা", hint: "Toggle", action: () => setLanguage(currentLang === "en" ? "bn" : "en") }
  ];
}

function renderCommandList(query = "") {
  const list = document.getElementById("cmdList");
  const all = getCommands();
  const term = query.trim().toLowerCase();
  filteredCommands = all.filter((c) => c.label.toLowerCase().includes(term));
  if (cmdSelectedIndex >= filteredCommands.length) cmdSelectedIndex = 0;

  if (!filteredCommands.length) {
    list.innerHTML = `<div style="padding:14px;color:var(--text-subtle);font-size:0.86rem">${currentLang === "bn" ? "কোনো কমান্ড পাওয়া যায়নি।" : "No matching commands."}</div>`;
    return;
  }

  list.innerHTML = filteredCommands.map((c, idx) => `
    <button class="cmd-item ${idx === cmdSelectedIndex ? "selected" : ""}" data-cmd-idx="${idx}">
      <span>${c.label}</span>
      <span class="mono" style="font-size:0.74rem;color:var(--text-subtle)">${c.hint}</span>
    </button>
  `).join("");
}

let overlayReturnFocus = null;
function closeAllOverlays(restoreFocus = true) {
  const overlays = document.querySelectorAll(".modal-backdrop, #navDrawer");
  const wasOpen = [...overlays].some((el) => el.classList.contains("open"));
  overlays.forEach((el) => {
    el.classList.remove("open");
    el.inert = true;
    el.setAttribute("aria-hidden", "true");
  });
  document.getElementById("drawerBackdrop")?.classList.remove("open");
  document.getElementById("openDrawerBtn")?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("no-scroll");
  if (wasOpen && restoreFocus === true && overlayReturnFocus?.isConnected) overlayReturnFocus.focus({ preventScroll: true });
  if (restoreFocus === true) overlayReturnFocus = null;
}

function activateOverlay(modal) {
  if (!modal) return;
  if (!document.querySelector(".modal-backdrop.open, #navDrawer.open")) overlayReturnFocus = document.activeElement;
  closeAllOverlays(false);
  modal.inert = false;
  modal.removeAttribute("aria-hidden");
  modal.classList.add("open");
  document.body.classList.add("no-scroll");
  if (modal.id === "navDrawer") {
    document.getElementById("drawerBackdrop").classList.add("open");
    document.getElementById("openDrawerBtn").setAttribute("aria-expanded", "true");
  }
  const focusTarget = modal.querySelector("input:not([type=hidden]), [data-close-modal], #closeDrawerBtn, button");
  focusTarget?.focus({ preventScroll: true });
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  activateOverlay(modal);
  if (id === "cmdModal") {
    cmdSelectedIndex = 0;
    const input = document.getElementById("cmdInput");
    input.value = "";
    renderCommandList("");
    input.focus({ preventScroll: true });
  }
}
function setLanguage(lang) {
  currentLang = lang === "bn" ? "bn" : "en";
  lang = currentLang;
  setStored("nog_lang", lang);
  applyTranslations(lang);
  renderHeroShowcase();
  renderHomeBento();
  renderProductsPage();
  renderDivisionsPage();
  updateNoaSmartCta();
  renderNoaFeatures();
  renderQuickDocs();
  renderSysReq();
  renderChangelog();
  renderRoadmap();
  renderFaqs();
  renderDownloadModal();
  sandboxApi?.render();
  if (appData) syncVersionInDom(appData.noa.version);
  refreshRevealObserver();
}

async function submitToWeb3Forms(form, successMsgLive) {
  const bn = currentLang === "bn";
  const button = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector(".form-feedback");
  if (button.disabled) return false;
  const report = (msg) => { if (feedback) feedback.textContent = msg; showToast(msg); };
  const key = appData?.company?.web3formsKey;
  if (!key || key === "YOUR_WEB3FORMS_ACCESS_KEY") {
    report(bn ? "ফর্মটি এখন সংযুক্ত নেই। কোনো তথ্য পাঠানো হয়নি।" : "This form is not connected yet. Nothing was sent.");
    return false;
  }
  button.disabled = true;
  form.setAttribute("aria-busy", "true");
  if (feedback) feedback.textContent = bn ? "পাঠানো হচ্ছে…" : "Sending…";
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.access_key = key;
  if (form.id === "notifyForm") payload.subject = "NOA / Nexus launch update request";
  try {
    const res = await fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
    const result = await res.json();
    if (res.ok && result.success === true) {
      form.reset();
      report(successMsgLive);
      return true;
    }
  } catch { /* Keep the form values so the visitor can retry. */ }
  finally {
    button.disabled = false;
    form.removeAttribute("aria-busy");
  }
  report(bn ? "পাঠানো নিশ্চিত হয়নি। আবার চেষ্টা করুন।" : "Submission was not confirmed. Please try again.");
  return false;
}

async function copyChecksum(button) {
  const sha = button.dataset.sha;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(sha);
    showToast(currentLang === "bn" ? "SHA-256 কপি করা হয়েছে" : "SHA-256 copied to clipboard");
  } catch {
    showToast(currentLang === "bn" ? "কপি করা যায়নি। সম্পূর্ণ হ্যাশটি নির্বাচন করে কপি করুন।" : "Clipboard unavailable. Select and copy the full hash manually.");
  }
}

function bindEvents() {
  const heroWin = document.getElementById("heroShowcaseWindow");
  heroWin?.addEventListener("mouseenter", () => clearInterval(heroTimer));
  heroWin?.addEventListener("mouseleave", startHeroCycle);

  // Unified Side Navigation Drawer (Works on BOTH Desktop/Web & Mobile)
  const drawer = document.getElementById("navDrawer");
  const backdrop = document.getElementById("drawerBackdrop");
  document.getElementById("openDrawerBtn")?.addEventListener("click", () => {
    activateOverlay(drawer);
  });
  document.getElementById("closeDrawerBtn")?.addEventListener("click", () => closeAllOverlays());
  backdrop?.addEventListener("click", () => closeAllOverlays());

  document.addEventListener("click", (e) => {
    const slideDot = e.target.closest("[data-slide]");
    if (slideDot) {
      heroSlideIndex = Number(slideDot.dataset.slide);
      renderHeroShowcase();
      startHeroCycle();
      return;
    }

    const modalTrigger = e.target.closest("[data-open-modal]");
    if (modalTrigger) {
      openModal(modalTrigger.dataset.openModal);
      return;
    }

    const notifyTrigger = e.target.closest(".open-notify-btn");
    if (notifyTrigger) {
      const divName = notifyTrigger.dataset.div || "Nexus Override";
      document.getElementById("notifyDivisionInput").value = divName;
      document.getElementById("notifyDivisionLabel").textContent = divName;
      openModal("notifyModal");
      return;
    }

    if (e.target.closest("[data-close-modal]") || e.target.classList.contains("modal-backdrop")) {
      closeAllOverlays();
      return;
    }

    const langBtn = e.target.closest(".lang-btn");
    if (langBtn) {
      setLanguage(langBtn.dataset.lang);
      showToast(langBtn.dataset.lang === "bn" ? "ভাষা বাংলায় পরিবর্তন হয়েছে" : "Language switched to English");
      return;
    }

    const prodFilterBtn = e.target.closest("[data-prod-filter]");
    if (prodFilterBtn) {
      activeProdFilter = prodFilterBtn.dataset.prodFilter;
      document.querySelectorAll("[data-prod-filter]").forEach((b) => b.classList.toggle("active", b === prodFilterBtn));
      renderProductsPage();
      return;
    }

    const divFilterBtn = e.target.closest("[data-div-filter]");
    if (divFilterBtn) {
      activeDivFilter = divFilterBtn.dataset.divFilter;
      document.querySelectorAll("[data-div-filter]").forEach((b) => b.classList.toggle("active", b === divFilterBtn));
      renderDivisionsPage();
      return;
    }

    const featBtn = e.target.closest("[data-feat-tab]");
    if (featBtn) {
      activeFeatureTab = featBtn.dataset.featTab;
      renderNoaFeatures();
      return;
    }

    const devBtn = e.target.closest("[data-dev-mode]");
    if (devBtn) {
      activeDeviceMode = devBtn.dataset.devMode;
      renderNoaFeatures();
      return;
    }

    const docBtn = e.target.closest("[data-doc-tab]");
    if (docBtn) {
      activeDocTab = docBtn.dataset.docTab;
      renderQuickDocs();
      return;
    }

    const upvoteBtn = e.target.closest("[data-upvote]");
    if (upvoteBtn) {
      const id = upvoteBtn.dataset.upvote;
      const set = getVotes();
      if (set.has(id)) set.delete(id); else set.add(id);
      if (!setStored("nog_votes", JSON.stringify([...set]))) {
        showToast(currentLang === "bn" ? "এই ব্রাউজারে সংরক্ষণ সম্ভব হয়নি।" : "Browser storage is unavailable.");
        return;
      }
      renderRoadmap();
      return;
    }

    const copyBtn = e.target.closest(".copy-sha");
    if (copyBtn) {
      void copyChecksum(copyBtn);
      return;
    }

    const cmdBtn = e.target.closest("[data-cmd-idx]");
    if (cmdBtn) {
      const item = filteredCommands[Number(cmdBtn.dataset.cmdIdx)];
      closeAllOverlays();
      item?.action();
      return;
    }

    const faqQ = e.target.closest(".faq-q");
    if (faqQ) {
      const item = faqQ.parentElement;
      const isOpen = item.classList.toggle("open");
      faqQ.setAttribute("aria-expanded", String(isOpen));
      const plus = faqQ.querySelector(".faq-plus");
      if (plus) plus.textContent = isOpen ? "−" : "+";
    }
  });

  document.addEventListener("keydown", (e) => {
    const cmdOpen = document.getElementById("cmdModal")?.classList.contains("open");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openModal("cmdModal");
      return;
    }
    if (e.key === "Escape") {
      closeAllOverlays();
      return;
    }
    if (e.key === "Tab") {
      const overlay = document.querySelector(".modal-backdrop.open, #navDrawer.open");
      if (overlay) {
        const focusable = [...overlay.querySelectorAll('a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), select, textarea, [tabindex="0"]')].filter(el => el.getClientRects().length);
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (first && (e.shiftKey ? document.activeElement === first || !overlay.contains(document.activeElement) : document.activeElement === last || !overlay.contains(document.activeElement))) {
          e.preventDefault(); (e.shiftKey ? last : first).focus();
        }
      }
    }
    if (cmdOpen && filteredCommands.length) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        cmdSelectedIndex = (cmdSelectedIndex + 1) % filteredCommands.length;
        renderCommandList(document.getElementById("cmdInput").value);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        cmdSelectedIndex = (cmdSelectedIndex - 1 + filteredCommands.length) % filteredCommands.length;
        renderCommandList(document.getElementById("cmdInput").value);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = filteredCommands[cmdSelectedIndex];
        closeAllOverlays();
        chosen?.action();
      }
    }
  });

  document.getElementById("cmdInput")?.addEventListener("input", (e) => {
    cmdSelectedIndex = 0;
    renderCommandList(e.target.value);
  });

  document.addEventListener("pointermove", (e) => {
    const card = e.target.closest(".spotlight-card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    card.style.setProperty("--my", `${e.clientY - rect.top}px`);
  });

  window.addEventListener("scroll", () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    document.getElementById("scrollProgress").style.width = `${max > 0 ? (doc.scrollTop / max) * 100 : 0}%`;
  }, { passive: true });

  document.getElementById("contactForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await submitToWeb3Forms(
      e.target,
      currentLang === "bn" ? "আপনার মেসেজ সফলভাবে পাঠানো হয়েছে!" : "Message sent successfully!"
    );
  });

  document.getElementById("notifyForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await submitToWeb3Forms(
      e.target,
      currentLang === "bn" ? "লঞ্চ আপডেটের অনুরোধ পাঠানো হয়েছে।" : "Launch update request sent."
    );
    // Keep feedback visible; an email request is not proof of an active subscription.
  });
}

async function boot() {
  initRouter(() => closeAllOverlays());
  bindEvents();
  sandboxApi = initPlateSandbox(() => currentLang, showToast);

  try {
    const res = await fetch("./data/products.json");
    if (!res.ok) throw new Error("Failed to load data/products.json");
    appData = await res.json();
    await syncGitHubRelease(appData);
  } catch (err) {
    console.error(err);
    showToast("Product data could not be loaded. Please refresh and try again.");
  }

  setLanguage(currentLang);
  startHeroCycle();
}

boot();
