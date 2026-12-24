// Live Interactive Auto-Layout Plate Previewer with Presets & SVG Export
const PRESETS = {
  hangtag: { pW: 450, pH: 320, aW: 50, aH: 90, bleed: 3 },
  carelabel: { pW: 450, pH: 320, aW: 35, aH: 70, bleed: 2 },
  sticker: { pW: 450, pH: 320, aW: 60, aH: 60, bleed: 3 },
  card: { pW: 480, pH: 330, aW: 85, aH: 55, bleed: 3 }
};

export function initPlateSandbox(getLang, onToast) {
  const inputs = {
    plateW: document.getElementById("sbPlateW"),
    plateH: document.getElementById("sbPlateH"),
    artW: document.getElementById("sbArtW"),
    artH: document.getElementById("sbArtH"),
    bleed: document.getElementById("sbBleed"),
    crop: document.getElementById("sbCrop"),
    mirror: document.getElementById("sbMirror"),
    spotUv: document.getElementById("sbSpotUv")
  };
  const svg = document.getElementById("plateSvg");
  const stats = document.getElementById("sandboxStats");
  const exportBtn = document.getElementById("sbExportBtn");
  if (!svg || !inputs.plateW) return { render: () => {} };

  function render() {
    const lang = typeof getLang === "function" ? getLang() : "en";
    const bn = lang === "bn";
    const fields = [inputs.plateW, inputs.plateH, inputs.artW, inputs.artH, inputs.bleed];
    const valid = fields.every((el) => el.value.trim() !== "" && Number.isFinite(Number(el.value)) && el.validity.valid);
    fields.forEach((el) => el.setAttribute("aria-invalid", String(el.value.trim() === "" || !el.validity.valid)));
    if (!valid) {
      svg.replaceChildren();
      stats.textContent = bn ? "সঠিক সীমার মধ্যে সব মাপ দিন। মোট আপস: ০ পিস।" : "Enter valid dimensions within the allowed ranges. Total Ups: 0 pcs.";
      exportBtn.disabled = true;
      return;
    }
    const [pW, pH, aW, aH, bleed] = fields.map((el) => Number(el.value));
    const showCrop = inputs.crop.checked;
    const isMirror = inputs.mirror.checked;
    const isUv = inputs.spotUv.checked;

    const margin = 12;
    const cellW = aW + bleed * 2;
    const cellH = aH + bleed * 2;
    const cols = Math.max(0, Math.floor((pW - margin * 2) / cellW));
    const rows = Math.max(0, Math.floor((pH - margin * 2) / cellH));
    const totalUps = cols * rows;
    exportBtn.disabled = totalUps === 0;

    const usedW = cols * cellW;
    const usedH = rows * cellH;
    const startX = (pW - usedW) / 2;
    const startY = (pH - usedH) / 2;
    const util = Math.min(100, Math.round(((totalUps * aW * aH) / (pW * pH)) * 100));

    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("width", `${pW}mm`);
    svg.setAttribute("height", `${pH}mm`);
    svg.setAttribute("viewBox", `0 0 ${pW} ${pH}`);

    let markup = `
      <rect x="0" y="0" width="${pW}" height="${pH}" rx="4" fill="#101016" stroke="#3f3f46" stroke-width="1.8"/>
      <rect x="${margin}" y="${margin}" width="${pW - margin * 2}" height="${pH - margin * 2}" fill="none" stroke="#27272a" stroke-dasharray="4 4" stroke-width="1"/>
    `;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = startX + c * cellW + bleed;
        const y = startY + r * cellH + bleed;
        const fill = isUv ? "rgba(168, 85, 247, 0.24)" : "rgba(99, 102, 241, 0.16)";
        const stroke = isUv ? "#c084fc" : "#818cf8";
        const label = "NOA";
        const mirrorTransform = isMirror ? ` transform="translate(${2 * x + aW} 0) scale(-1 1)"` : "";

        markup += `
          <rect x="${x - bleed}" y="${y - bleed}" width="${cellW}" height="${cellH}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="0.7"/>
          <rect x="${x}" y="${y}" width="${aW}" height="${aH}" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>
          <text${mirrorTransform} x="${x + aW / 2}" y="${y + aH / 2 + 3}" text-anchor="middle" fill="#e4e4e7" font-size="${Math.max(6.5, Math.min(11, aW / 6))}" font-family="JetBrains Mono, monospace">${label}</text>
        `;

        if (showCrop) {
          const cl = 4;
          markup += `
            <path d="M${x - cl} ${y} H${x} M${x} ${y - cl} V${y}
                     M${x + aW} ${y} H${x + aW + cl} M${x + aW} ${y - cl} V${y}
                     M${x - cl} ${y + aH} H${x} M${x} ${y + aH} V${y + aH + cl}
                     M${x + aW} ${y + aH} H${x + aW + cl} M${x + aW} ${y + aH} V${y + aH + cl}"
                  stroke="#10b981" stroke-width="0.9"/>
          `;
        }
      }
    }

    svg.innerHTML = markup;

    if (totalUps === 0) {
      stats.textContent = bn ? "আর্টওয়ার্ক ও ব্লিড প্লেটে ধরছে না। মোট আপস: ০ পিস।" : "Artwork and bleed do not fit the usable plate. Total Ups: 0 pcs.";
      return;
    }
    const layerTxt = isUv
      ? (lang === "bn" ? "স্পট UV / ফয়েল" : "Spot UV / Foil")
      : isMirror
        ? (lang === "bn" ? "ব্যাক মিরর প্লেট" : "Back Mirror Plate")
        : (lang === "bn" ? "CMYK প্রিন্ট + ডাই" : "CMYK Print + Die");

    stats.innerHTML = lang === "bn"
      ? `<span>গ্রিড: <strong>${cols} × ${rows}</strong></span>
         <span>মোট আপস: <strong>${totalUps} পিস</strong></span>
         <span>প্লেট ব্যবহার: <strong>${util}%</strong></span>
         <span>লেয়ার: <strong>${layerTxt}</strong></span>`
      : `<span>Grid: <strong>${cols} × ${rows}</strong></span>
         <span>Total Ups: <strong>${totalUps} pcs</strong></span>
         <span>Plate Usage: <strong>${util}%</strong></span>
         <span>Layer: <strong>${layerTxt}</strong></span>`;
  }

  Object.values(inputs).forEach((el) => el?.addEventListener("input", render));

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const p = PRESETS[chip.dataset.preset];
      if (!p) return;
      document.querySelectorAll(".preset-chip").forEach((c) => c.classList.toggle("active", c === chip));
      inputs.plateW.value = p.pW;
      inputs.plateH.value = p.pH;
      inputs.artW.value = p.aW;
      inputs.artH.value = p.aH;
      inputs.bleed.value = p.bleed;
      render();
    });
  });

  exportBtn?.addEventListener("click", () => {
    if (exportBtn.disabled) return;
    const svgCode = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgCode], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `NOA-Plate-${inputs.artW.value}x${inputs.artH.value}mm.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const lang = typeof getLang === "function" ? getLang() : "en";
    onToast?.(lang === "bn" ? "ভেক্টর SVG ডাই-লাইন ডাউনলোড হয়েছে!" : "Vector SVG die-line exported!");
  });

  render();
  return { render };
}
