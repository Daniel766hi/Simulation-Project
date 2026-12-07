  // ================================================================== ARRIVALS AND PAINTED BATTLE BACKDROPS
  // Two more uses for salt-road/art, both optional. Entering a major region, its name banner shows a strip of that
  // region's picture. And in the places that suit one (the flats and dunes, the coast, the grove, the Spire road, the
  // Rime, the Deep and the cistern), a battle is fought in front of a painted backdrop, a few layers that drift a little
  // apart for depth. The backdrop sits under the hour, the weather and the fighters, and over the drawn backdrop, whose
  // ground stays where the fighters stand. Without the folder, or with Illustrations off, both stay as they were.
  const ARRIVAL_ART = {
    "Kessa": "home", "The Well of Nine": "ch2_well", "The Drowned Grove": "ch3_grove", "The Salt Cathedral": "ch4_cathedral",
    "Gates of Oru": "ch7_city", "Oru": "ch7_city", "The Guild Hall": "ch7_city",
    "Reedholm": "ch8_marsh", "The Bog Heart": "ch8_marsh", "The Drowning Marsh": "ch8_marsh", "The Wreck Coast": "ch9_coast",
    "The Storm Spire": "ch11_spire", "The Storm Road": "arr_stormroad",
    "The Deep": "ch12_king", "The Salt Galleries": "ch12_king", "The Sluice Works": "ch12_king", "Corvin's Vault": "ch12_king",
    "The Glass Flats": "arr_flats", "The Bone Orchard": "arr_orchard",
    "Tamar's Rest": "drysea", "The Dry Sea": "drysea", "The Dune Sea": "drysea", "The Salt Pans": "arr_saltpans",
    "Kelda": "arr_kelda", "The Rime": "rime", "The Frozen Lake": "rime", "The Long Cold": "rime",
    "Lowwater": "arr_lowwater", "The Old Riverbed": "arr_lowwater", "The Weir": "weir", "The Company Yard": "weir",
    "The Lampkeepers' Alcove": "cistern", "The Cistern": "cistern", "The Tank Hall": "cistern",
  };
  const arrivalStyle = document.createElement("style");
  arrivalStyle.textContent = `.banner.art { padding: 20px clamp(24px, 5vw, 48px) 16px; min-width: min(520px, 84vw); border-radius: 10px; background-size: cover; background-position: center;
    box-shadow: 0 10px 34px rgba(6,4,16,.55), inset 0 0 0 1px rgba(255,255,255,.08); }`;
  document.head.appendChild(arrivalStyle);
  function arrivalArt() {
    const bn = $("banner"); if (!bn) return;
    const key = ARRIVAL_ART[$("bannerText").textContent], url = !bn.hidden && artOn() && key ? artUrl(key) : null;
    if (url) { bn.style.backgroundImage = `linear-gradient(rgba(10,8,22,.5), rgba(10,8,22,.72)), url("${url}")`; bn.classList.add("art"); bn.dataset.art = key; }
    else if (bn.classList.contains("art")) { bn.style.backgroundImage = ""; bn.classList.remove("art"); bn.dataset.art = ""; }
  }
  try { new MutationObserver(arrivalArt).observe($("banner"), { attributes: true, attributeFilter: ["hidden"] }); } catch { /* no observer: plain banners */ }

  // battle backdrops: the manifest lists each area's layers (far to near); they load the first time they are wanted
  const BD = { list: {}, imgs: {} };
  const BD_AREA = { flats: "flats", oasis: "dunes", dunes: "dunes", coast: "coast", grove: "grove", spire: "spire", rime: "rime", deep: "deep", cistern: "cistern" };
  const bdOn = () => artOn() && SETTINGS.backdrops !== "off";
  // Large or high-DPI screens get the 2560-wide layers where an area has them, drawn at screen resolution behind
  // the pixel buffer; everything else (phones included) gets the 704-wide layers, drawn into the buffer as before.
  // Only the set that is used is ever requested.
  function bdLayers(area) {
    const key = BD_AREA[area], m = key && BD.list[key]; if (!m || !m.layers || !m.layers.length) return null;
    const hd = artBig() && !!m.layers_hd && m.layers_hd.length === m.layers.length, id = key + (hd ? "@hd" : "");
    const imgs = BD.imgs[id] || (BD.imgs[id] = (hd ? m.layers_hd : m.layers).map(f => { const im = new Image(); im.src = ART.base + f; return im; }));
    if (!imgs.every(im => im.complete && im.naturalWidth)) return null;   // all of them or none, so a half-loaded scene never shows
    imgs.hd = hd; return imgs;
  }
  // a gentle drift apart for depth; none with reduced motion or with Settings > Effects: Light
  const bdDriftOn = () => !REDUCED && SETTINGS.effects !== "light";
  const bdDrift = depth => bdDriftOn() ? Math.sin(time * 0.09) * 12 * depth : 0;
  const BD_GROUND = 114, BD_W = 352, BD_H = 120;
  let bdHi = null, bdDriftMax = 0;
  function drawBackdrop(g2, area) {
    const L = bdOn() && bdLayers(area); if (!L) return false;
    bdDriftMax = 0;
    const at = L.map((im, i) => { const depth = L.length > 1 ? i / (L.length - 1) : 0.5, d = bdDrift(depth); bdDriftMax = Math.max(bdDriftMax, Math.abs(d)); return -16 + d; });
    if (L.hd) {   // leave a hole in the buffer; the layers go onto the screen canvas under it (see renderBattle below)
      const tr = g2.getTransform(); g2.clearRect(-16, BD_GROUND - BD_H, BD_W, BD_H); bdHi = { L, at, dx: tr.e, dy: tr.f };
    } else {
      const smooth = g2.imageSmoothingEnabled; g2.imageSmoothingEnabled = true;
      L.forEach((im, i) => g2.drawImage(im, Math.round(at[i]), BD_GROUND - BD_H, BD_W, BD_H));
      g2.imageSmoothingEnabled = smooth;
    }
    const fade = g2.createLinearGradient(0, BD_GROUND - 16, 0, BD_GROUND + 2);   // settle the painting onto the drawn ground
    fade.addColorStop(0, "rgba(10,8,22,0)"); fade.addColorStop(1, "rgba(10,8,22,.45)");
    g2.fillStyle = fade; g2.fillRect(-10, BD_GROUND - 16, VIEW_W + 20, 18);
    return true;
  }
  // Something to draw under the pixel buffer this frame (the HD backdrop, or a cutscene's painting in 0909): it goes on
  // the screen canvas just before the buffer, in the same rectangle (inset above a covering panel, see 0820).
  let underBuf = null;
  const _drawImageUnder = ctx.drawImage;
  ctx.drawImage = function (img, ...a) {
    if (img === buf && underBuf && (a.length === 4 || a.length === 8)) {
      const u = underBuf, d0 = a.length === 4 ? a : a.slice(4);
      underBuf = null;
      if (d0[0] === 0 && d0[1] === 0 && d0[2] === canvas.width && d0[3] === canvas.height) {
        let d = [0, 0, canvas.width, canvas.height];
        if (VP.inset) { ctx.fillStyle = "#0b0916"; ctx.fillRect(0, 0, canvas.width, canvas.height); d = [VP.ox, VP.oy, VIEW_W * VP.k, VIEW_H * VP.k]; }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
        ctx.beginPath(); ctx.rect(...d); ctx.clip(); u(...d); ctx.restore();
        return a.length === 4 ? _drawImageUnder.call(ctx, img, ...d) : _drawImageUnder.call(ctx, img, a[0], a[1], a[2], a[3], ...d);
      }
    }
    return _drawImageUnder.call(ctx, img, ...a);
  };
  const _renderBattleBd = renderBattle;
  renderBattle = function () {
    bdHi = null; _renderBattleBd();
    if (!bdHi) return;
    const { L, at, dx, dy } = bdHi;
    underBuf = (x, y, w, h) => {
      const k = w / VIEW_W; ctx.fillStyle = "#0a0816"; ctx.fillRect(x, y, w, h);
      L.forEach((im, i) => ctx.drawImage(im, x + (at[i] + dx) * k, y + (BD_GROUND - BD_H + dy) * k, BD_W * k, BD_H * k));
    };
  };
  let bdShown = null;
  const _battleSkyFxBd = battleSkyFx;
  battleSkyFx = function (g2, area) { bdShown = drawBackdrop(g2, area) ? BD_AREA[area] : null; _battleSkyFxBd(g2, area); };
  try {
    if (location.protocol !== "file:") fetch(ART.base + "manifest.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(m => { if (m && m.backdrops) BD.list = m.backdrops; }).catch(() => {});
  } catch { /* no fetch */ }
  // Settings: a switch for the painted backdrops under Illustrations, and their painters in the credits
  const _showSettingsBd = showSettings;
  showSettings = function (focusKey) {
    _showSettingsBd(focusKey);
    if (!ART.ready || !Object.keys(BD.list).length) return;
    const panel = $("pausePanel"), anchor = panel && panel.querySelector('[data-set="illustrations"]'); if (!anchor) return;
    const row = document.createElement("div"), on = SETTINGS.backdrops !== "off";
    row.innerHTML = `<div class="setrow"><span>Battle backdrops</span><div class="seg"><button type="button" data-set="backdrops" data-v="on" class="${on ? "on" : ""}">Painted</button><button type="button" data-set="backdrops" data-v="off" class="${on ? "" : "on"}">Drawn</button></div><span></span></div>`;
    anchor.closest(".setrow").parentNode.after(row);
    const ul = panel.querySelector("details.credits ul");
    if (ul) ul.insertAdjacentHTML("beforeend", Object.entries(BD.list).flatMap(([k, m]) => (m.credits || []).map(c =>
      `<li>Battle backdrop, ${escRec(k)}: "${escRec(c.title)}" by ${escRec(c.author)}, ${escRec(c.license)}${c.url ? ` (<a href="${escRec(c.url)}" target="_blank" rel="noopener">source</a>)` : ""}</li>`)).join(""));
    if (focusKey === "backdrops") { const f = panel.querySelector('[data-set="backdrops"].on'); if (f) f.focus({ preventScroll: true }); }
  };
  setTimeout(() => Object.assign(window.__saltRoad || (window.__saltRoad = {}), {
    backdrops: () => ({ list: Object.keys(BD.list), shown: bdShown, hd: !!bdHi, drift: bdDriftOn(), driftNow: bdDriftMax, layers: bdShown && BD.list[bdShown] ? BD.list[bdShown].layers.length : 0,
      loaded: Object.keys(BD.imgs).filter(k => BD.imgs[k].every(im => im.complete && im.naturalWidth)).map(k => k.replace("@hd", "")) }),
    arrival: () => ({ art: $("banner").dataset.art || null, cls: $("banner").classList.contains("art") }),
    arrivalKey: name => ARRIVAL_ART[name] || null,
  }), 0);
