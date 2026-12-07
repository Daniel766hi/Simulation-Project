  // ================================================================== ILLUSTRATIONS: PICTURES BEHIND THE STORY CARDS
  // Next to the page, salt-road/art holds free-licensed illustrations (CC0 and CC-BY, credited in Settings and in
  // salt-road/art/CREDITS.md). When the folder is there, each chapter, act, arrival and ending card shows its scene
  // behind the words, under a dark veil so the text stays easy to read. (The title keeps its own pixel scene.) They
  // ease in slowly (still with reduced motion). Settings has an Illustrations switch. Without the folder, cards stay plain.
  const ART = { base: "salt-road/art/", cards: {}, ready: false };
  const ART_BY_TITLE = {
    "The Last Dry Day": "prologue", "The Stolen Bell": "prologue", "The Butcher of the Well": "ch2_well", "The Drowned Grove": "ch3_grove",
    "The Salt Cathedral": "ch4_cathedral", "The Salt-Flayed": "ch5_flayed", "The Drowned Gate": "ch6_gate", "The Open Gate": "ch7_city",
    "The Drowning Marsh": "ch8_marsh", "The Wreck Coast": "ch9_coast", "The Three Tones": "ch10_shrines", "The Storm Spire": "ch11_spire",
    "The Drowned King": "ch12_king", "The Rains": "act2_rains", "The Dry Sea": "drysea", "The Walk Home": "epilogue", "Home Again": "home", "Morning": "home",
    "The Water Goes Where It Was Given": "act3_end",
  };
  // a newer picture that the folder may not have yet falls back to an older one (or to none)
  const ART_FALLBACK = { act3_end: "ending", end_ring: "ending", end_crown: "ending", end_keeper: "ending", end_sleep: "ending", road: null, nightsky: null };
  const ENDING_ART = { ring: "end_ring", crown: "end_crown", keeper: "end_keeper", sleep: "end_sleep" };
  const artOn = () => ART.ready && SETTINGS.illustrations !== "off";
  function artKey(kicker, title) {
    const k = String(kicker || ""), t = String(title || "");
    if (ART_BY_TITLE[t]) return ART_BY_TITLE[t];
    if (/The Rime/.test(k)) return "rime"; if (/The Weir/.test(k)) return "weir"; if (/The Cistern/.test(k)) return "cistern";
    if (/^(Welcome back|Previously)$/.test(k)) return "road";
    if (k === "The night sky") return "nightsky";
    if (/ending|Ending|In memory/.test(k)) return "ending";
    return null;
  }
  // a large or high-DPI screen gets the 2560-wide version where there is one; a phone (under 600 CSS pixels on its short
  // side) always gets the 1600-wide one, however dense its pixels
  const artBig = () => Math.min(window.innerWidth, window.innerHeight) >= 600 && Math.max(window.innerWidth, window.innerHeight) * (window.devicePixelRatio || 1) > 1900;
  const artFile = m => (artBig() && m.file_hd) || m.file;
  function artUrl(key) {
    for (let k = key, n = 0; k && n < 4; k = ART_FALLBACK[k], n++) if (ART.cards[k]) return ART.base + artFile(ART.cards[k]);
    return null;
  }
  const VEIL = "linear-gradient(rgba(10,8,22,.55), rgba(10,8,22,.82) 55%, rgba(10,8,22,.94))";
  function showArt(el, url) {
    if (!el) return;
    if (!url || !artOn()) { el.style.backgroundImage = ""; el.classList.remove("art"); return; }
    el.style.backgroundImage = `${VEIL}, url("${url}")`; el.style.backgroundSize = "cover"; el.style.backgroundPosition = "center"; el.classList.add("art");
  }
  const _showNextCardArt = showNextCard;
  showNextCard = function () {
    const next = cardQueue[0];
    _showNextCardArt();
    if (next) { const key = artKey(next.kicker, next.title); showArt($("card"), artUrl(key)); $("card").dataset.art = key || ""; }
  };
  // the endings set up their card by hand (and may wait for a cutscene first), so their picture goes on when it shows
  let endArt = null;
  const _endingArt = ending;
  ending = function (kind) { endArt = ENDING_ART[kind] || "ending"; _endingArt(kind); showEndArt(); };
  function showEndArt() {
    if (!endArt || $("card").hidden || !$("cardBtn").dataset.ending) return;
    const url = artUrl(endArt); showArt($("card"), url); $("card").dataset.art = url && artOn() ? endArt : ""; endArt = null;
  }
  setInterval(showEndArt, 250);
  const artStyle = document.createElement("style");
  artStyle.textContent = `#card.art, #title.art { animation: artIn 1.6s ease-out both; } @keyframes artIn { from { background-size: cover, cover; filter: brightness(.4); } to { filter: none; } }`;
  document.head.appendChild(artStyle);
  let titleArt = () => {};   // the title's slow pan over a wide picture (0909)
  try {
    if (location.protocol !== "file:") fetch(ART.base + "manifest.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(m => {
      if (!m || !m.cards) return; ART.cards = m.cards; ART.title = m.title || null; ART.ready = Object.keys(m.cards).length > 0; titleArt();
      // nothing else is fetched up front: a picture loads when its card, banner or battle needs it, and the next
      // likely one is fetched at idle (see 0909)
    }).catch(() => {});
  } catch { /* no fetch */ }
  // Settings: the switch, and the pictures in the credits
  const _showSettingsArt = showSettings;
  showSettings = function (focusKey) {
    _showSettingsArt(focusKey);
    if (!ART.ready) return;
    const panel = $("pausePanel"), anchor = panel && (panel.querySelector('[data-set="ambience"]') || panel.querySelector('[data-set="sfxStyle"]') || panel.querySelector('[data-set="musicStyle"]')); if (!anchor) return;
    const row = document.createElement("div"), on = SETTINGS.illustrations !== "off";
    row.innerHTML = `<div class="setrow"><span>Illustrations</span><div class="seg"><button type="button" data-set="illustrations" data-v="on" class="${on ? "on" : ""}">On</button><button type="button" data-set="illustrations" data-v="off" class="${on ? "" : "on"}">Off</button></div><span></span></div>`;
    anchor.closest(".setrow").parentNode.after(row);
    const ul = panel.querySelector("details.credits ul");
    if (ul) ul.insertAdjacentHTML("beforeend", Object.entries(ART.cards).map(([k, m]) => `<li>Picture, ${escRec(k)}: "${escRec(m.title)}" by ${escRec(m.author)}, ${escRec(m.license)}${m.url ? ` (<a href="${escRec(m.url)}" target="_blank" rel="noopener">source</a>)` : ""}</li>`).join(""));
    if (focusKey === "illustrations") { const f = panel.querySelector('[data-set="illustrations"].on'); if (f) f.focus({ preventScroll: true }); }
    titleArt();
  };
  setTimeout(() => Object.assign(window.__saltRoad || (window.__saltRoad = {}), { art: () => ({ ready: ART.ready, big: artBig(), url: k => artUrl(k), cards: Object.keys(ART.cards), card: $("card").dataset.art || null, title: !!$("title").style.backgroundImage }), artKey, showCard: (k, t, text) => card(k, t, text) }), 0);
