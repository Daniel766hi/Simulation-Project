  // ================================================================== THE RECORDED SCORE: FREE-LICENSED MUSIC AND SOUND
  // Next to the page sits salt-road/audio: recorded music and sound effects under free licences (CC0, public domain
  // and CC-BY), listed with their authors in salt-road/audio/manifest.json and CREDITS.md. When the folder is there,
  // Settings > Music style offers "Recorded", and the sound effects can be recorded too. When it isn't (the page
  // opened on its own, or offline), nothing changes: the synthesised score plays as before.
  const REC = { base: "salt-road/audio/", music: {}, sfx: {}, ready: false };
  const RecPlay = { els: {}, cur: null, bufs: {}, loading: {} };
  const REC_GAIN = 0.3, REC_SFX_GAIN = 0.7;
  // the score's own keys for each region, boss and scene; any missing in the folder falls back to the synthesised score
  // some places and fights have a recording of their own when the folder has it: Act III's regions and bosses, the
  // three hidden foes, the title screen, and a nocturne for the open country at night
  const REGION_REC = { rime: "region_rime", weir: "region_weir", cistern: "region_cistern" };
  const BOSS_REC = { isolde: "boss_isolde", merrow: "boss_merrow", vane: "boss_vane", hart: "boss_hidden", silt: "boss_hidden", firstclerk: "boss_hidden" };
  const NIGHT_OVER = new Set(["flats", "coast", "marsh", "grove", "village", "oru"]);
  // so the same few recordings do not come round every time: each ordinary fight and boss draws one of several,
  // the towns have tunes of their own by day (Kessa two, taking turns visit by visit), each night picks one of three
  // nocturnes, and the Dry Sea and the Bone Orchard have their own. Whatever the folder lacks is simply left out.
  const BATTLE_POOL = ["battle", "battle_2", "battle_3", "battle_4", "battle_5"], BOSS_POOL = ["boss", "boss_2"], NIGHT_POOL = ["night", "night_2", "night_3"];
  const TOWN_REC = { "Kessa": ["village", "town_kessa"], "Kelda": ["town_kelda"], "Lowwater": ["town_lowwater"], "The Lampkeepers' Alcove": ["town_alcove"], "Tamar's Rest": ["town_tamar"] };
  const PLACE_REC = { "The Dry Sea": "region_drysea", "The Salt Pans": "region_drysea", "The Dune Sea": "region_drysea", "The Bone Orchard": "region_orchard" };
  const recHave = list => list.filter(k => REC.music[k]);
  const recPick = list => { const have = recHave(list); return have.length ? have[Math.floor(Math.random() * have.length)] : null; };
  const placeName = (tx, ty) => { const r = REGIONS.find(r => tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1); return r ? r.name : ""; };
  const RecVar = { place: null, visits: {}, night: false, nightKey: null };
  const recSpecific = k => {
    if (mode === "title" && REC.music.title) return "title";
    if (battle) {
      const id = battle.opts && battle.opts.boss;
      if (id && (k === "boss" || k === "battle") && REC.music[BOSS_REC[id]]) return BOSS_REC[id];
      if (k !== "battle" && k !== "boss") return null;
      if (!battle.recPick || battle.recPick.k !== k) battle.recPick = { k, rec: recPick(k === "boss" ? BOSS_POOL : BATTLE_POOL) };   // one draw per fight
      return battle.recPick.rec;
    }
    if (!G || /^cine_|^ending$|^final$/.test(k) || k === "boss" || k === "battle") return null;
    const tx = Math.floor(G.px / TILE), ty = Math.floor(G.py / TILE), place = placeName(tx, ty), night = typeof isNight === "function" && isNight();
    if (place !== RecVar.place) { RecVar.place = place; if (TOWN_REC[place]) RecVar.visits[place] = (RecVar.visits[place] || 0) + 1; }
    if (night !== RecVar.night) { RecVar.night = night; RecVar.nightKey = night ? recPick(NIGHT_POOL) : null; }
    const town = TOWN_REC[place] && recHave(TOWN_REC[place]);
    if (town && town.length && !night && (k === "village" || k === "oru")) return town[(RecVar.visits[place] - 1) % town.length];
    const reg = regionOf(tx, ty);
    if (REGION_REC[reg] && REC.music[REGION_REC[reg]]) return REGION_REC[reg];
    if (NIGHT_OVER.has(k) && night && RecVar.nightKey) return RecVar.nightKey;
    if (PLACE_REC[place] && REC.music[PLACE_REC[place]]) return PLACE_REC[place];
    return null;
  };
  const recKey = name => {
    if (!name) return null;
    let k = name;
    if (typeof CLASSIC_OF !== "undefined" && CLASSIC_OF[k]) k = CLASSIC_OF[k];
    if (/^mb_/.test(k)) k = "boss";
    if (k === "cine_deep" && !REC.music.cine_deep) k = "deep";
    const own = recSpecific(k); if (own) return own;
    return REC.music[k] ? k : null;
  };
  // each track has two players: near the end of one, the other starts from the top and they cross-fade, so a full
  // recording loops without the gap a plain loop leaves
  const REC_XF = 3;
  function recEl(k) {
    let e = RecPlay.els[k]; if (e) return e;
    const pair = [];
    for (let i = 0; i < 2; i++) {
      const a = new Audio(REC.base + REC.music[k].file); a.loop = true; a.preload = i ? "none" : "auto";
      const g = Music.ctx.createGain(); g.gain.value = 0;
      try { Music.ctx.createMediaElementSource(a).connect(g); g.connect(Music.bus); } catch { return null; }
      pair.push({ a, g });
    }
    return (RecPlay.els[k] = { pair, i: 0 });
  }
  const recLevel = k => REC.music[k].gain || REC_GAIN;
  function recFadeOut(k) {
    const o = RecPlay.els[k]; if (!o) return;
    for (const p of o.pair) p.g.gain.setTargetAtTime(0, Music.ctx.currentTime, 0.35);
    setTimeout(() => { if (RecPlay.cur !== k) for (const p of o.pair) p.a.pause(); }, 2200);
  }
  const recPlayEl = a => { const p = a.play(); if (p && p.catch) p.catch(() => { /* the browser wants a gesture first; the next play() will start it */ }); };
  function recStart(k) {
    if (RecPlay.cur === k) return true;
    const e = recEl(k); if (!e) return false;
    if (RecPlay.cur) recFadeOut(RecPlay.cur);
    RecPlay.cur = k;
    const p = e.pair[e.i];
    try { p.a.currentTime = 0; } catch { /* not loaded yet */ }
    recPlayEl(p.a);
    p.g.gain.setTargetAtTime(recLevel(k), Music.ctx.currentTime, 0.25);
    return true;
  }
  setInterval(() => {   // the cross-fade at the end of each pass
    const k = RecPlay.cur, e = k && RecPlay.els[k]; if (!e || !Music.ctx) return;
    const cur = e.pair[e.i], d = cur.a.duration;
    if (!d || !isFinite(d) || d < REC_XF * 4 || cur.a.paused || cur.a.currentTime < d - REC_XF) return;
    const nxt = e.pair[1 - e.i], t = Music.ctx.currentTime;
    try { nxt.a.currentTime = 0; } catch { /* not loaded yet */ }
    recPlayEl(nxt.a);
    nxt.g.gain.cancelScheduledValues(t); nxt.g.gain.setValueAtTime(0, t); nxt.g.gain.linearRampToValueAtTime(recLevel(k), t + REC_XF);
    cur.g.gain.cancelScheduledValues(t); cur.g.gain.setValueAtTime(cur.g.gain.value, t); cur.g.gain.linearRampToValueAtTime(0, t + REC_XF);
    const old = cur.a; setTimeout(() => old.pause(), REC_XF * 1000 + 200);
    e.i = 1 - e.i;
  }, 200);
  function recStop() { if (!RecPlay.cur) return; const k = RecPlay.cur; RecPlay.cur = null; recFadeOut(k); }
  const recOn = () => REC.ready && SETTINGS.musicStyle === "recorded";
  const _playRec = Music.play;
  Music.play = function (name) {
    if (recOn()) {
      const k = recKey(name);
      if (k) {
        this.wanted = name;
        if (!this.ctx) { this.pending = name; return; }
        if (this.ctx.state === "suspended") this.ctx.resume();
        if (recStart(k)) { this.track = "rec:" + k; this.volumes(); return; }
      }
      // nothing recorded for this one: the classic synthesised track, which sits with the recordings better than the modern ones
      recStop();
      const keep = SETTINGS.musicStyle; SETTINGS.musicStyle = "classic";
      try { _playRec.call(this, name); } finally { SETTINGS.musicStyle = keep; this.wanted = name; }
      return;
    }
    recStop();
    return _playRec.call(this, name);
  };
  const _nowPlayingRec = Music.nowPlaying;
  Music.nowPlaying = () => { const k = RecPlay.cur; if (k && REC.music[k]) { const m = REC.music[k]; return { key: "rec:" + k, title: m.title, author: m.author }; } return _nowPlayingRec(); };
  // recorded sound effects: each of the game's sounds can have a recording; the rest stay synthesised
  const SFX_OF = { hit: ["sword-hit", "hit"], crit: ["critical-hit", "heavy-hit"], heal: ["heal"], click: ["menu-move", "click"], miss: ["miss", "whoosh"], step: ["footstep-1", "footstep-2"],
    item: ["item-pickup", "coin"], bleed: ["debuff"], dash: ["whoosh"], guard: ["guard", "block"], buff: ["buff"], magic: ["magic-cast", "magic"], levelup: ["level-up"], death: ["enemy-death"], door: ["door"], chest: ["chest-open"], back: ["menu-back"], confirm: ["menu-confirm"] };
  // some recordings have takes of their own, picked at random so a long fight does not ring the same blade every swing
  const SFX_ALT = { "sword-hit": ["sword-hit-2", "sword-hit-3"], "footstep-1": ["footstep-3", "footstep-5"], "footstep-2": ["footstep-4", "footstep-6"], door: ["door-2"], "chest-open": ["chest-open-2"], coin: ["coin-2"] };
  SFX_OF.boss = ["boss-roar"];
  const sfxRecOn = () => REC.ready && SETTINGS.sfxStyle !== "synth";
  function recBuf(name) {
    if (RecPlay.bufs[name] || RecPlay.loading[name] || !REC.sfx[name] || !Music.ctx) return RecPlay.bufs[name] || null;
    RecPlay.loading[name] = fetch(REC.base + REC.sfx[name].file).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => Music.ctx.decodeAudioData(b, res, rej)))
      .then(buf => { RecPlay.bufs[name] = buf; }).catch(() => { REC.sfx[name] = null; });
    return null;
  }
  const _soundRec = Music.sound.bind(Music);
  Music.sound = function (kind) {
    if (!this.ctx || !this.on) return;
    if (sfxRecOn()) {
      const names = (SFX_OF[kind] || []).filter(n => REC.sfx[n]);
      if (names.length) {
        const first = names.length > 1 && kind === "step" ? names[Math.floor(Math.random() * names.length)] : names[0];
        const alts = (SFX_ALT[first] || []).filter(a => REC.sfx[a] && RecPlay.bufs[a]), n = alts.length && Math.random() < alts.length / (alts.length + 1) ? alts[Math.floor(Math.random() * alts.length)] : first;
        const buf = recBuf(n) || recBuf(first);
        if (buf) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = buf; g.gain.value = REC_SFX_GAIN; s.connect(g); g.connect(this.sfx); s.start(); return; }
      }
    }
    return _soundRec(kind);
  };
  // a recording for a foe falling and for a level gained (the synthesised score has no sound for these)
  const _damageRec = damage;
  damage = function (target, amount, o) {
    const was = target && !target.dead, r = _damageRec.apply(this, arguments);
    if (was && target.dead && target.side !== "hero" && !SIM.fast) Music.sound("death");
    return r;
  };
  let recLevelT = 0;
  const _levelUpRec = levelUp;
  levelUp = function (h) { const r = _levelUpRec.apply(this, arguments); if (battle && !SIM.fast && performance.now() - recLevelT > 1500) { recLevelT = performance.now(); Music.sound("levelup"); } return r; };
  // load the folder's list; the first time it is there, the recorded score becomes the default (Settings can switch back)
  try {
    if (location.protocol !== "file:") fetch(REC.base + "manifest.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(m => {
      if (!m || !m.music) return;
      REC.music = m.music || {}; REC.sfx = m.sfx || {}; REC.ready = Object.keys(REC.music).length > 0;
      if (!REC.ready) return;
      if (!SETTINGS.recordedOffered) { SETTINGS.recordedOffered = true; SETTINGS.musicStyle = "recorded"; saveSettings(); }
      if (Music.wanted && recOn()) { Music.track = null; Music.play(Music.wanted); }
      if (Music.ctx) for (const n of Object.keys(REC.sfx)) recBuf(n);
    }).catch(() => { /* no folder: the synthesised score it is */ });
  } catch { /* fetch unavailable */ }
  const _initRec = Music.init.bind(Music);
  Music.init = function () { _initRec(); if (REC.ready && this.ctx) for (const n of Object.keys(REC.sfx)) recBuf(n); };
  // Settings: "Recorded" next to Modern and Classic, a choice for the sound effects, and who made what
  const escRec = s => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const _showSettingsRec = showSettings;
  showSettings = function (focusKey) {
    _showSettingsRec(focusKey);
    if (!REC.ready) return;
    const panel = $("pausePanel"), modern = panel && panel.querySelector('[data-set="musicStyle"][data-v="modern"]'); if (!modern) return;
    const seg = modern.parentNode, on = SETTINGS.musicStyle === "recorded";
    if (on) seg.querySelectorAll("button").forEach(b => b.classList.remove("on"));
    seg.insertAdjacentHTML("afterbegin", `<button type="button" data-set="musicStyle" data-v="recorded" class="${on ? "on" : ""}">Recorded</button>`);
    const row = seg.closest(".setrow"), np = Music.nowPlaying(), note = row && row.nextElementSibling;
    if (note && note.tagName === "P") note.textContent = on ? (np.title ? `Now playing: "${np.title}" by ${np.author}.` : "Recorded: orchestral and ambient music under free licences, credited below. Where a scene has no recording, the classic score plays.") : note.textContent;
    const sfxRow = document.createElement("div");
    sfxRow.innerHTML = `<div class="setrow"><span>Sound effects</span><div class="seg"><button type="button" data-set="sfxStyle" data-v="recorded" class="${SETTINGS.sfxStyle !== "synth" ? "on" : ""}">Recorded</button><button type="button" data-set="sfxStyle" data-v="synth" class="${SETTINGS.sfxStyle === "synth" ? "on" : ""}">Synth</button></div><span></span></div>`;
    (note || row).after(sfxRow);
    const all = [...Object.entries(REC.music).map(([k, m]) => ["Music", k, m]), ...Object.entries(REC.sfx).filter(([, m]) => m).map(([k, m]) => ["Sound", k, m])];
    const cr = document.createElement("details"); cr.className = "credits"; cr.style.margin = "4px 0 10px";
    cr.innerHTML = `<summary>Music room and credits (${all.length})</summary><ul class="dim" style="font-size:12px;margin:6px 0 0;padding-left:18px">${all.map(([kind, k, m]) =>
      `<li>${kind === "Music" ? `<button type="button" class="recplay" data-recplay="${escRec(k)}" aria-label="Listen to ${escRec(m.title)}" style="min-width:0;padding:0 6px;margin-right:4px">${RecPlay.cur === k ? "■" : "▶"}</button>` : ""}${kind}, ${escRec(k)}: "${escRec(m.title)}" by ${escRec(m.author)}, ${escRec(m.license)}${m.url ? ` (<a href="${escRec(m.url)}" target="_blank" rel="noopener">source</a>)` : ""}</li>`).join("")}</ul>`;
    sfxRow.after(cr);
    if (focusKey === "musicStyle" || focusKey === "sfxStyle") { const f = panel.querySelector(`[data-set="${focusKey}"].on`); if (f) f.focus({ preventScroll: true }); }
  };
  // the Music Room: any recording in the credits can be played from the pause menu; the scene's own music comes back
  // when the game goes on
  let recPreview = false;
  document.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-recplay]"); if (!b || !REC.ready || !Music.ctx) return;
    const k = b.dataset.recplay; if (!REC.music[k]) return;
    if (RecPlay.cur === k && recPreview) { recPreview = false; Music.track = null; Music.play(Music.wanted); }
    else { if (Music.ctx.state === "suspended") Music.ctx.resume(); recStart(k); Music.track = "rec:" + k; recPreview = true; Music.volumes(); }
    const open = b.closest("details"); showSettings(); const d = $("pausePanel") && $("pausePanel").querySelector("details.credits"); if (d && open) d.open = true;
  });
  const _volumesRec = Music.volumes;
  Music.volumes = function () { _volumesRec.call(this); if (recPreview && this.ctx) this.bus.gain.setTargetAtTime(0.5 * SETTINGS.music, this.ctx.currentTime, 0.05); };
  setInterval(() => { if (recPreview && !paused) { recPreview = false; Music.track = null; Music.play(Music.wanted); } }, 300);
  // night falls, the courier crosses into a region with its own recording, the title gives way to the game: the score follows
  setInterval(() => {
    if (!recOn() || recPreview || !Music.ctx || !Music.wanted) return;
    const k = recKey(Music.wanted); if (k && k !== RecPlay.cur) { Music.track = null; Music.play(Music.wanted); }
  }, 1500);
  setTimeout(() => Object.assign(window.__saltRoad || (window.__saltRoad = {}), { recSeekEnd: secs => { const e = RecPlay.els[RecPlay.cur]; if (!e) return null; const a = e.pair[e.i].a; if (!a.duration || !isFinite(a.duration)) return null; a.currentTime = Math.max(0, a.duration - secs); return e.i; }, recPass: () => { const e = RecPlay.els[RecPlay.cur]; return e ? e.i : null; }, recKeyFor: name => recKey(name), recorded: () => ({ ready: REC.ready, music: Object.keys(REC.music), sfx: Object.keys(REC.sfx).filter(k => REC.sfx[k]), playing: RecPlay.cur, style: SETTINGS.musicStyle }) }), 0);
