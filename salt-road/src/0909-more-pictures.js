  // ================================================================== MORE PICTURES: CUTSCENES, THE TITLE, MORE PLACES
  // More uses for salt-road/art, all optional like the rest (without the folder, or with Illustrations off, nothing
  // changes). Cutscenes show a painting behind their pixel shots, boss entrances stand in front of a painting of their
  // place, the title screen pans slowly across a wide painting, and more regions and battle areas have pictures.
  // Nothing here is fetched up front: a picture loads when it is needed, and at idle the next likely one is fetched.

  // new arrival cards (a folder without them falls back to the older picture of the same place, or to none)
  Object.assign(ARRIVAL_ART, {
    "The Cutters' Quarry": "arr_quarry", "The Ice House": "arr_icehouse", "The Frozen Lake": "arr_frozenlake", "The Long Cold": "arr_frozenlake",
    "The Ledger Vault": "arr_ledger", "Corvin's Vault": "arr_ledger", "The Reeds": "arr_reeds", "The Reed-Boat Ruins": "arr_reeds", "Reedholm": "arr_reeds",
    "Tollhouse No. 4": "arr_oru", "Oru": "arr_oru", "Gates of Oru": "arr_oru", "The Dune Sea": "arr_dunesea", "The Old Riverbed": "arr_riverbed",
    "The Salt Galleries": "arr_galleries", "The Sluice Works": "arr_galleries",
  });
  Object.assign(ART_FALLBACK, {
    arr_quarry: "drysea", arr_icehouse: "rime", arr_frozenlake: "rime", arr_ledger: "ch12_king", arr_reeds: "ch8_marsh", arr_oru: "ch7_city",
    arr_dunesea: "drysea", arr_riverbed: "arr_lowwater", arr_galleries: "ch12_king", cine_maru: "ch11_spire", cine_deepwater: "ch12_king",
    cine_moon: "end_sleep", cine_teodor: "home", cine_night: "nightsky",
  });
  // every battle area now has a painted backdrop where the folder has one
  Object.assign(BD_AREA, { cathedral: "cathedral", gate: "gate", oru: "oru", hall: "hall", marsh: "marsh", spireIn: "spireIn", shrine: "shrine", icehouse: "icehouse", river: "river", weir: "weir", vault: "vault" });

  // ---- pictures, loaded once and only when wanted
  const PIC = new Map();
  function pic(url) {
    if (!url) return null;
    let im = PIC.get(url); if (!im) { im = new Image(); im.decoding = "async"; im.src = url; PIC.set(url, im); }
    return im;
  }
  const picReady = im => !!im && im.complete && im.naturalWidth > 0;

  // ---- cutscenes: a painting behind the shots
  // The shots are the game's own pixel art. With a painting behind them, their drawn sky and walls (PX.bands) are left
  // out, the buffer is cleared instead of filled black, and the painting is drawn underneath at screen resolution,
  // slowly closing in (held still with reduced motion). Characters, rain, light and the letterbox stay as they were.
  const CINE_ART = new Map([
    [CINE_BEFORE.maru_scene0.shots, "ch2_well"], [CINE_BEFORE.mother_scene.shots, "ch3_grove"], [CINE_BEFORE.choir_scene.shots, "ch4_cathedral"],
    [CINE_BEFORE.quill_scene.shots, "arr_ledger"], [CINE_BEFORE.maw_scene.shots, "ch9_coast"], [CINE_BEFORE.vela_scene.shots, "ch11_spire"],
    [CINE_BEFORE.corvin_scene.shots, "arr_galleries"], [CINE_BEFORE.wyrm_scene0.shots, "arr_riverbed"], [CINE_BEFORE.gulp_scene.shots, "ch8_marsh"],
    [MARU_SONG, "cine_maru"], [ROOK_LAST, "ch8_marsh"], [REN_DOOR, "cine_deepwater"], [HOLLIS_UNMASKED, "cine_moon"], [KING_RISES, "cine_deepwater"],
    [SALT_CHILD, "cine_night"], [CINE_BEFORE.hermit5_0.shots, "cine_teodor"], [CINE_BEFORE.love_h3_0.shots, "cine_moon"], [CINE_BEFORE.gulp_love0.shots, "ch8_marsh"],
    [CROWN_END, "end_crown"], [KEEPER_END, "end_keeper"],
  ]);
  let cineArt = null, cinePainting = false;
  const cinePic = () => cineArt && artOn() ? pic(artUrl(cineArt)) : null;
  const _bandsCine = PX.bands;
  PX.bands = function (...a) { if (!cinePainting) _bandsCine.apply(this, a); };
  // a boss entrance's drawn place (AREA_BG) is left out entirely when its painting is behind it
  for (const k of Object.keys(AREA_BG)) { const f = AREA_BG[k]; AREA_BG[k] = function (...a) { if (!cinePainting) f.apply(this, a); }; }
  const paintedShot = new WeakSet();
  function paintShots(shots) {
    for (const s of shots) {
      if (paintedShot.has(s) || typeof s.draw !== "function") continue;
      const draw = s.draw; paintedShot.add(s);
      s.draw = function (g2, t, k) {
        if (!(cine && picReady(cinePic()))) return draw.call(this, g2, t, k);
        g2.clearRect(-20, -20, VIEW_W + 40, VIEW_H + 40);
        cinePainting = true; try { draw.call(this, g2, t, k); } finally { cinePainting = false; }
      };
    }
  }
  for (const shots of CINE_ART.keys()) paintShots(shots);
  const _playCineArt = playCine;
  playCine = function (shots, done, ...rest) {
    cineArt = (shots && CINE_ART.get(shots)) || null;
    if (cineArt) pic(artUrl(cineArt));
    return _playCineArt(shots, done, ...rest);
  };
  const _renderCineArt = render;
  render = function () {
    underBuf = null;
    const im = cine && !battle && cine.shots[cine.i] && cinePic();
    if (picReady(im)) {   // the painting goes under the shot's buffer, which is clear where the shot drew no wall or sky
      const prog = REDUCED ? 0 : Math.min(1, (cine.i + Math.min(1, cine.t / (cine.shots[cine.i].dur || 1))) / cine.shots.length);
      underBuf = (x, y, W, H) => {
        const z = 1.02 + prog * 0.06, s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * z, dw = im.naturalWidth * s, dh = im.naturalHeight * s;
        ctx.fillStyle = "#000"; ctx.fillRect(x, y, W, H);
        ctx.drawImage(im, x + (W - dw) / 2, y + (H - dh) / 2, dw, dh);
        ctx.fillStyle = "rgba(10,8,22,.3)"; ctx.fillRect(x, y, W, H);   // a little dimmer, so the figures stand out
      };
    }
    _renderCineArt();
  };

  // ---- the title: a slow pan across a wide painting, under the title's own veil
  const titlePanStyle = document.createElement("style");
  titlePanStyle.textContent = `#title.pan { background-size: 100% 100%, auto 100% !important; background-repeat: no-repeat; animation: titlePan 70s ease-in-out infinite alternate; }
    @keyframes titlePan { from { background-position: center, 0% 50%; } to { background-position: center, 100% 50%; } }
    @media (prefers-reduced-motion: reduce) { #title.pan { animation: none; background-position: center, 50% 50%; } }`;
  document.head.appendChild(titlePanStyle);
  const TITLE_VEIL = "radial-gradient(ellipse at 50% 42%, rgba(10,8,22,.45), rgba(10,8,22,.7) 60%, rgba(10,8,22,.92))";
  titleArt = function () {
    const el = $("title"); if (!el) return;
    const t = ART.title, url = t && artOn() ? ART.base + artFile(t) : null;
    if (!url) { if (el.classList.contains("pan")) { el.style.backgroundImage = ""; el.classList.remove("pan"); } return; }
    if (el.dataset.pan === url) return;
    el.dataset.pan = url; el.style.backgroundImage = `${TITLE_VEIL}, url("${url}")`; el.classList.add("pan");
  };
  const _showSettingsTitle = showSettings;
  showSettings = function (focusKey) {
    _showSettingsTitle(focusKey);
    const panel = $("pausePanel"), ul = panel && panel.querySelector("details.credits ul"), t = ART.title;
    if (ul && t && ART.ready) ul.insertAdjacentHTML("beforeend", `<li>Title picture: "${escRec(t.title)}" by ${escRec(t.author)}, ${escRec(t.license)}${t.url ? ` (<a href="${escRec(t.url)}" target="_blank" rel="noopener">source</a>)` : ""}</li>`);
  };
  setInterval(() => { if (ART.ready) titleArt(); }, 1000);   // follows the Illustrations switch

  // ---- at idle, fetch the next likely picture: the next chapter's card, the arrival card of the region the courier is
  // walking towards, and the battle backdrop of the ground underfoot (one a time, never twice)
  const prefetched = new Set();
  function nextLikely() {
    const out = [];
    try {
      const gl = goal(), ch = String(gl.ch || ""), title = ch.split(" · ")[1] || "", k = artKey(ch.split(" · ")[0], title);
      if (k) out.push(artUrl(k));
      if (gl.x != null) { const r = REGIONS.find(r => gl.x >= r.x0 && gl.x <= r.x1 && gl.y >= r.y0 && gl.y <= r.y1); if (r && ARRIVAL_ART[r.name]) out.push(artUrl(ARRIVAL_ART[r.name])); }
      const area = BD_AREA[areaAt(Math.floor(G.px / TILE), Math.floor(G.py / TILE))], m = area && BD.list[area];
      if (m && bdOn()) out.push(...((artBig() && m.layers_hd && m.layers_hd.length === m.layers.length) ? m.layers_hd : m.layers).map(f => ART.base + f));
    } catch { /* not in play yet */ }
    return out.filter(Boolean);
  }
  const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 4000 }) : f => setTimeout(f, 500);
  function prefetchTick() {
    if (ART.ready && artOn() && mode === "play" && !battle && !cine) {
      const url = nextLikely().find(u => !prefetched.has(u));
      if (url) { prefetched.add(url); pic(url); }
    }
    setTimeout(() => idle(prefetchTick), 6000);
  }
  setTimeout(() => idle(prefetchTick), 8000);

  setTimeout(() => Object.assign(window.__saltRoad || (window.__saltRoad = {}), {
    morePics: () => ({ cineArt, cinePainted: !!(cine && picReady(cinePic())), title: $("title").classList.contains("pan") ? $("title").dataset.pan : null, prefetched: [...prefetched], fetched: [...PIC.keys()] }),
    cineArtFor: k => { const S = { butcher: CINE_BEFORE.maru_scene0.shots, maru: MARU_SONG, king: KING_RISES, salt: SALT_CHILD, crown: CROWN_END }[k]; return S ? CINE_ART.get(S) || null : null; },
  }), 0);
