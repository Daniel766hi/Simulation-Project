#!/usr/bin/env node
// Plays salt-road.html in a headless browser and checks that it still works.
//
//   node salt-road/tests/run.mjs                 every suite
//   node salt-road/tests/run.mjs saves kessa     only these
//
// Needs Playwright with a Chromium (npm i -D playwright; npx playwright install chromium). Suites drive the game
// through its test hooks (window.__saltRoad) and its real buttons, and fail on any page error.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const server = createServer((q, r) => { try {   // with byte ranges, like a real host, so audio knows its length and can seek
  const f = join(root, decodeURIComponent(q.url.split("?")[0])), body = readFileSync(f), type = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ogg": "audio/ogg" }[extname(f)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || "");
  if (m) { const s = m[1] ? +m[1] : 0, e = m[2] ? Math.min(+m[2], body.length - 1) : body.length - 1; r.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${s}-${e}/${body.length}`, "content-length": e - s + 1 }); r.end(body.subarray(s, e + 1)); }
  else { r.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": body.length }); r.end(body); }
} catch { r.writeHead(404); r.end(); } });
await new Promise(res => server.listen(0, res));
const URL = `http://localhost:${server.address().port}/salt-road.html?skipprologue`;
const browser = await chromium.launch();

async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: o.vp || { width: 1280, height: 800 }, isMobile: !!o.mobile, hasTouch: !!o.mobile, reducedMotion: o.motion ? "no-preference" : "reduce", ...(o.dpr ? { deviceScaleFactor: o.dpr } : {}) });
  if (o.blockStorage) await ctx.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }));
  if (o.init) await ctx.addInitScript(o.init);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(700);
  p.errs = async () => [...errs, ...(await p.evaluate(() => window.__saltRoadErrors || []))];
  p.clear = async () => { for (let i = 0; i < 10; i++) { await p.waitForTimeout(200); if (await p.isVisible("#cardBtn")) await p.click("#cardBtn"); else if (await p.isVisible("#dialog")) await p.evaluate(() => window.__saltRoad.closeDlg()); else if (i > 2) break; } };
  p.start = async () => { await p.click("#startBtn"); await p.waitForTimeout(400); await p.clear(); };
  p.done = () => ctx.close();
  return p;
}
const setup = (p, stage, ids = ["ilse", "maru", "rook"], lvl = 10) => p.evaluate(([stage, ids, lvl]) => {
  const R = window.__saltRoad, G = R.state(), sim = R.sim(); G.stage = stage; G.flags.intro = true; G.flags.kessaHint = true;
  for (const id of ids) if (!G.members.includes(id)) { G.party[id] = sim.makeHero(id); G.members.push(id); }
  G.active = G.members.slice(0, 4); for (const id of G.members) while (G.party[id].level < lvl) sim.levelUp(G.party[id]);
}, [stage, ids, lvl]);

let failed = 0;
const ok = (cond, what) => { console.log(`  ${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) failed++; };
const noErrors = async p => { const e = await p.errs(); ok(!e.length, `no page errors${e.length ? ": " + e.slice(0, 3).join(" | ") : ""}`); };

const SUITES = {
  async battles() {   // a fight against every monster and boss, won
    const p = await open(); await p.start();
    const r = await p.evaluate(async () => {
      const R = window.__saltRoad, M = R.sim().MONSTERS, sleep = ms => new Promise(s => setTimeout(s, ms)), bad = [];
      for (const id of R.monIds()) { R.closeDlg(); R.endCine(); R.battle(M[id].boss ? [id] : [id, id], M[id].boss ? { boss: id } : {}); await sleep(250); if (!R.forceWin()) bad.push(id); await sleep(150); R.cont(); await sleep(150); }
      return { n: R.monIds().length, bad, mode: R.mode() };
    });
    ok(r.n > 40 && !r.bad.length, `${r.n} monsters fought and beaten`); await noErrors(p); await p.done();
  },
  async scenes() {   // cutscenes and the four endings
    for (const o of [{}, { vp: { width: 390, height: 844 }, mobile: true }]) {
      const p = await open(o); await p.start();
      for (const k of ["butcher", "quill", "maw", "vela", "corvin", "mother", "maru", "rook", "ren", "hollis", "king", "salt", "teodor", "lanterns", "whistle"]) { await p.evaluate(k => { window.__saltRoad.closeDlg(); window.__saltRoad.cineTest(k); }, k); await p.waitForTimeout(500); await p.evaluate(() => window.__saltRoad.endCine()); }
      for (const k of ["ring", "crown", "keeper", "sleep"]) { await p.evaluate(k => { const G = window.__saltRoad.state(); G.flags.homecomingSeen = G.flags.endcine_crown = G.flags.endcine_keeper = true; window.__saltRoad.end(k); }, k); await p.waitForTimeout(400); await p.evaluate(() => document.getElementById("cardBtn").click()); await p.waitForTimeout(300); }
      ok(true, `15 cutscenes and 4 endings (${o.mobile ? "phone" : "desktop"})`); await noErrors(p); await p.done();
    }
  },
  async saves() {   // continue, the ending, New Game+, start over, blocked storage
    let p = await open(); await p.start(); await setup(p, 6);
    await p.evaluate(() => window.__saltRoad.rest()); await p.reload(); await p.waitForTimeout(700);
    ok((await p.textContent("#startBtn")) === "Continue" && /Chapter VI/.test(await p.textContent("#saveSum")), "a saved game continues, with its chapter on the title");
    await p.start(); await p.evaluate(() => { const R = window.__saltRoad, G = R.state(); G.stage = 12; G.flags.homecomingSeen = G.flags.endcine_keeper = true; R.end("keeper"); }); await p.waitForTimeout(3000);
    ok(!(await p.evaluate(() => localStorage.getItem("salt-road-six"))), "nothing is saved after an ending");
    await p.reload(); await p.waitForTimeout(700);
    ok(await p.isVisible("#ngBtn"), "New Game+ waits on the title after a reload");
    await p.click("#ngBtn"); await p.waitForTimeout(800); ok(await p.evaluate(() => window.__saltRoad.state().ng === 1), "New Game+ starts");
    await p.evaluate(() => { const G = window.__saltRoad.state(); G.stage = 1; window.__saltRoad.rest(); }); await p.reload(); await p.waitForTimeout(700);
    await p.click("#newBtn"); await p.waitForTimeout(200); ok(await p.isVisible("#title"), "Start over asks before erasing");
    await noErrors(p); await p.done();
    p = await open({ blockStorage: true }); ok(/won't let the game store data/.test(await p.textContent("#saveNote")), "blocked storage is explained on the title");
    await p.start(); await setup(p, 3); await p.evaluate(() => window.__saltRoad.rest()); await p.reload(); await p.waitForTimeout(800);
    ok((await p.textContent("#startBtn")) === "Continue", "with storage blocked, the game is kept with the tab"); await noErrors(p); await p.done();
  },
  async phone() {   // upright phone: HUD under the picture, tall toasts, full-screen pause
    const p = await open({ vp: { width: 390, height: 844 }, mobile: true }); await p.start(); await setup(p, 7);
    const lay = await p.evaluate(() => { const c = document.getElementById("game").getBoundingClientRect(), h = document.querySelector("#hud > div").getBoundingClientRect(); return h.top >= c.bottom; });
    ok(lay, "the HUD sits under the picture");
    for (let i = 0; i < 3; i++) { await p.evaluate(() => window.__saltRoad.battle(["jackal", "ghoul", "clerk", "eel"])); await p.waitForTimeout(1200); await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(1200); }
    await p.clear(); await p.click("#pauseBtn"); await p.waitForTimeout(300);
    ok(await p.evaluate(() => getComputedStyle(document.getElementById("pauseUI")).position === "fixed"), "pause uses the whole screen");
    await noErrors(p); await p.done();
  },
  async kessa() {   // order, wait for dawn, effects, persistence
    const p = await open(); await p.start(); await setup(p, 7);
    await p.evaluate(() => { const R = window.__saltRoad; R.state().coins = 3000; R.giveSpoils(100, 0); for (const id of ["herbs", "inn", "market", "forge", "yard", "post"]) { R.kessaProject(id); document.querySelector("#opts button").click(); } R.closeDlg(); });
    await p.clear(); await p.evaluate(() => { window.__saltRoad.state().clock = 0.9997; }); await p.waitForTimeout(3500);
    ok(await p.evaluate(() => Object.values(window.__saltRoad.kessa()).every(r => r.lv === 1)), "six places ordered and finished at dawn");
    await p.clear();
    const r = await p.evaluate(async () => { const R = window.__saltRoad; for (const id of ["herbs", "inn", "market", "forge", "yard", "post"]) R.kessaBuild(id, 2);
      const salve = R.dialogs().odo_0.choices.map(c => typeof c.t === "function" ? c.t() : c.t).find(t => /Salve/.test(t));
      R.battle(["jackal"]); await new Promise(s => setTimeout(s, 300)); const fury = document.getElementById("furyFill").style.width; R.flee(); return { salve, fury, reach: R.reach() }; });
    ok(/heal 40/.test(r.salve) && r.fury === "30%", "the garden and the yard work"); ok(!r.reach.length, "every story spot is still reachable");
    await p.reload(); await p.waitForTimeout(700); await p.start();
    ok(await p.evaluate(() => window.__saltRoad.kessa().inn.lv >= 1), "the buildings survive a reload");   // level 2 above came from the test hook, which does not save
    await noErrors(p); await p.done();
  },
  async deep() {   // the Daily Descent is the same in two browsers
    const runOnce = async () => {
      const p = await open(); await p.start(); await setup(p, 6, ["ilse", "maru", "rook"], 12);
      await p.clear(); await p.click("#pauseBtn"); await p.waitForTimeout(200); await p.click("#pauseMain [data-a=road]"); await p.waitForTimeout(200); await p.click("[data-road=deepdaily]"); await p.waitForTimeout(700);
      const floors = [];
      for (let f = 1; f <= 6; f++) {
        for (let t = 0; t < 30 && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle"; t++) await p.waitForTimeout(200);
        floors.push(await p.evaluate(() => [window.__saltRoad.battleState(), JSON.parse(window.__saltRoad.bopts()).area]));
        await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(400); await p.evaluate(() => window.__saltRoad.cont());
        for (let t = 0; t < 30 && !(await p.isVisible("#dialog")); t++) { await p.waitForTimeout(200); if (await p.isVisible("#cardBtn")) await p.click("#cardBtn"); }
        await p.click(f === 6 ? "#opts button:last-child" : "#opts button:first-child"); await p.waitForTimeout(250);
      }
      const e = await p.errs(); await p.done(); return { floors, e };
    };
    const a = await runOnce(), b = await runOnce();
    if (JSON.stringify(a.floors) !== JSON.stringify(b.floors)) console.log(JSON.stringify(a.floors), "\n", JSON.stringify(b.floors));
    ok(JSON.stringify(a.floors) === JSON.stringify(b.floors), "the Daily Descent gives everyone the same floors");
    ok(a.floors[5][1] === "marsh", "floor 6 is in the Drowned Galleries"); ok(!a.e.length && !b.e.length, "no page errors");
  },
  async comfort() {   // a controller, AZERTY keys, a rebound key
    const p = await open({ init: () => { const btn = () => ({ pressed: false, value: 0 }); window.__pad = { id: "Test Pad", mapping: "standard", buttons: Array.from({ length: 17 }, btn), axes: [0, 0, 0, 0], on: true }; navigator.getGamepads = () => window.__pad.on ? [window.__pad] : []; } });
    const pad = async fn => { await p.evaluate(fn); await p.waitForTimeout(250); };
    await pad(() => { window.__pad.buttons[0].pressed = true; }); await pad(() => { window.__pad.buttons[0].pressed = false; });
    ok((await p.evaluate(() => window.__saltRoad.mode())) !== "title", "A on a controller starts the game"); await p.clear();
    await pad(() => { window.__pad.buttons[9].pressed = true; }); await pad(() => { window.__pad.buttons[9].pressed = false; });
    ok(await p.isVisible("#pauseUI"), "Start pauses"); await pad(() => { window.__pad.buttons[1].pressed = true; }); await pad(() => { window.__pad.buttons[1].pressed = false; });
    await pad(() => { window.__pad.on = false; });
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(200); await p.click("[data-keyset=azerty]"); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    const y = await p.evaluate(() => window.__saltRoad.state().py); await p.keyboard.down("z"); await p.waitForTimeout(400); await p.keyboard.up("z");
    ok(await p.evaluate(y => window.__saltRoad.state().py < y - 8, y), "Z walks up on AZERTY");
    await noErrors(p); await p.done();
  },
  async rime() {   // Act III, part 1: the stair, Kelda, the Ice House, Saint Isolde and her choice
    const p = await open(); await p.start(); await setup(p, 10, ["ilse", "maru", "rook"], 24); await p.clear();
    await p.evaluate(() => { const R = window.__saltRoad; R.state().flags.rimeHint = true; R.tp(100, 135); R.clearField(); });
    await p.waitForTimeout(300); await p.keyboard.down("s");   // walk until the stair has taken her down (under load this takes longer)
    for (let i = 0; i < 40 && !(await p.evaluate(() => window.__saltRoad.state().py / 16 >= 141 && !!window.__saltRoad.dlg())); i++) await p.waitForTimeout(100);
    await p.keyboard.up("s"); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__saltRoad.state().py / 16 >= 141) && /white sky/.test(await p.evaluate(() => (window.__saltRoad.dlg() || {}).text || "")), "the stair from the Dry Sea leads down into the Rime");
    await p.clear();
    await p.evaluate(() => { window.__saltRoad.tp(73, 157); window.__saltRoad.open(window.__saltRoad.talkTo("hild")); }); await p.waitForTimeout(400);
    for (let i = 0; i < 14 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(200); } }
    ok(await p.evaluate(() => window.__saltRoad.rime().flags.gate && window.__saltRoad.tile(140, 175) !== 36), "Mother Hild's lullaby opens the Ice House");
    await p.evaluate(() => window.__saltRoad.tp(140, 161)); await p.waitForTimeout(500); await p.clear(); await p.keyboard.press("e"); await p.waitForTimeout(300);
    for (let i = 0; i < 10 && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle"; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(250); } }
    ok(/Saint Isolde/.test(await p.evaluate(() => window.__saltRoad.battleState() || "")), "Saint Isolde waits on her throne");
    const ph = await p.evaluate(() => window.__saltRoad.bossPhaseTest()); ok(ph && ph.after.phase2, "she becomes the Thaw at half health");
    await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(400); await p.evaluate(() => window.__saltRoad.cont()); await p.waitForTimeout(700);
    for (let i = 0; i < 8 && !(await p.isVisible("#opts button")); i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    await p.keyboard.press("2"); await p.waitForTimeout(300); for (let i = 0; i < 4; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    const r = await p.evaluate(() => ({ f: window.__saltRoad.rime().flags, relics: window.__saltRoad.state().relics || [] }));
    ok(r.f.done && r.f.choice === "keep" && r.relics.includes("rimeheart"), "the choice is kept, with Isolde's relic");
    await p.clear(); ok(!(await p.evaluate(() => window.__saltRoad.reach())).length, "every story spot is still reachable");
    await p.reload(); await p.waitForTimeout(700); await p.start();
    ok(await p.evaluate(() => window.__saltRoad.rime().flags.done), "the Rime's ending survives a reload");
    await noErrors(p); await p.done();
  },
  async weir() {   // Act III, part 2: the Rime stair down, Lowwater, Dace's gate, Provost Merrow and the wheel
    const p = await open(); await p.start(); await setup(p, 10, ["ilse", "maru", "rook"], 25); await p.clear();
    ok(await p.evaluate(() => { const R = window.__saltRoad; R.state().flags.rimeHint = true; return R.tile(100, 187) !== 10 || !R.warps().some(w => w.x === 100 && w.y === 187 && w.req && w.req()); }), "the stair below the Rime stays shut until Isolde lets go");
    await p.evaluate(() => { const R = window.__saltRoad, f = R.state().flags; f.rimeArrived = f.rimeQuest = f.rimeGate = f.rimeDone = f.isoldeDead = true; f.rimeChoice = "river"; R.tp(100, 184); R.clearField(); });
    await p.waitForTimeout(300); await p.clear(); await p.keyboard.down("s"); await p.waitForTimeout(1600); await p.keyboard.up("s"); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__saltRoad.state().py / 16 >= 191) && /wall of new stone/.test(await p.evaluate(() => (window.__saltRoad.dlg() || {}).text || "")), "the wet stair leads down to the walled-up riverbed");
    await p.clear();
    await p.evaluate(() => { window.__saltRoad.tp(46, 225); window.__saltRoad.open(window.__saltRoad.talkTo("tull")); }); await p.waitForTimeout(400);
    for (let i = 0; i < 14 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(200); } }
    ok(await p.evaluate(() => window.__saltRoad.weir().flags.quest && !window.__saltRoad.weir().flags.gate), "Gran Tull asks for Lowwater's word to be carried to the wall");
    await p.clear(); await p.evaluate(() => { window.__saltRoad.tp(92, 205); window.__saltRoad.open(window.__saltRoad.talkTo("dace")); }); await p.waitForTimeout(400);
    for (let i = 0; i < 10 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press("2"); await p.waitForTimeout(200); } }
    ok(await p.evaluate(() => window.__saltRoad.weir().flags.gate && window.__saltRoad.tile(96, 206) !== 36), "Dace opens the gate to the crest");
    await p.clear(); await p.evaluate(() => window.__saltRoad.tp(128, 206)); await p.waitForTimeout(500); await p.clear(); await p.keyboard.press("e"); await p.waitForTimeout(300);
    for (let i = 0; i < 10 && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle"; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(250); } }
    ok(/Provost Merrow/.test(await p.evaluate(() => window.__saltRoad.battleState() || "")), "Provost Merrow waits in the sluice house");
    const ph = await p.evaluate(() => window.__saltRoad.bossPhaseTest()); ok(ph && ph.after.phase2, "he opens the sluice at half health");
    await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(400); await p.evaluate(() => window.__saltRoad.cont()); await p.waitForTimeout(700);
    for (let i = 0; i < 8 && !(await p.isVisible("#opts button")); i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    await p.keyboard.press("1"); await p.waitForTimeout(300); for (let i = 0; i < 4; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    const r = await p.evaluate(() => ({ f: window.__saltRoad.weir().flags, relics: window.__saltRoad.state().relics || [], breach: window.__saltRoad.tile(128, 207), bridge: window.__saltRoad.tile(128, 224) }));
    ok(r.f.done && r.f.choice === "free" && r.relics.includes("sluicekey"), "the wheel is broken, with the Provost's key as a relic");
    ok(r.breach === 3 && r.bridge === 12, "the river runs through a breach in the wall, bridged where the road crosses");
    await p.clear(); ok(!(await p.evaluate(() => window.__saltRoad.reach())).length, "every story spot is still reachable");
    await p.reload(); await p.waitForTimeout(700); await p.start();
    ok(await p.evaluate(() => window.__saltRoad.weir().flags.done && window.__saltRoad.tile(128, 207) === 3), "the river still runs after a reload");
    await noErrors(p); await p.done();
  },
  async cistern() {   // Act III, part 3: the sinkhole, Ivo, Marta's tally key, Proprietor Vane, and the end of Act III
    const p = await open(); await p.start(); await setup(p, 10, ["ilse", "maru", "rook"], 26); await p.clear();
    await p.evaluate(() => { const R = window.__saltRoad, f = R.state().flags; f.rimeHint = f.weirHint = true; f.rimeArrived = f.rimeQuest = f.rimeGate = f.rimeDone = f.isoldeDead = true; f.rimeChoice = "river";
      f.weirArrived = f.weirQuest = f.weirGate = f.weirDone = f.merrowDead = true; f.weirChoice = "commons"; R.tp(110, 235); R.clearField(); });
    await p.waitForTimeout(300); await p.clear(); await p.keyboard.down("s"); await p.waitForTimeout(1400); await p.keyboard.up("s"); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__saltRoad.state().py / 16 >= 241) && /under the Dry Sea/.test(await p.evaluate(() => (window.__saltRoad.dlg() || {}).text || "")), "the sinkhole leads down into the cistern");
    await p.clear();
    await p.evaluate(() => { window.__saltRoad.tp(25, 254); window.__saltRoad.open(window.__saltRoad.talkTo("ivo")); }); await p.waitForTimeout(400);
    for (let i = 0; i < 14 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(200); } }
    ok(await p.evaluate(() => window.__saltRoad.cistern().flags.quest), "Old Ivo sends the courier to the surveyor");
    await p.clear(); await p.evaluate(() => { window.__saltRoad.tp(150, 249); window.__saltRoad.open(window.__saltRoad.talkTo("marta")); }); await p.waitForTimeout(400);
    for (let i = 0; i < 10 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(200); } }
    ok(await p.evaluate(() => window.__saltRoad.cistern().flags.gate && window.__saltRoad.tile(54, 272) !== 36), "Marta's tally key opens the ledger vault");
    await p.clear(); await p.evaluate(() => window.__saltRoad.tp(35, 278)); await p.waitForTimeout(500); await p.clear(); await p.keyboard.press("e"); await p.waitForTimeout(300);
    for (let i = 0; i < 10 && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle"; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); if (await p.isVisible("#opts button")) { await p.keyboard.press("1"); await p.waitForTimeout(250); } }
    ok(/Proprietor Vane/.test(await p.evaluate(() => window.__saltRoad.battleState() || "")), "Proprietor Vane waits in the ledger vault");
    const ph = await p.evaluate(() => window.__saltRoad.bossPhaseTest()); ok(ph && ph.after.phase2, "the account opens at half health");
    await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(400); await p.evaluate(() => window.__saltRoad.cont()); await p.waitForTimeout(700);
    for (let i = 0; i < 8 && !(await p.isVisible("#opts button")); i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    await p.keyboard.press("2"); await p.waitForTimeout(300); for (let i = 0; i < 4; i++) { await p.keyboard.press("e"); await p.waitForTimeout(250); }
    const r = await p.evaluate(() => ({ f: window.__saltRoad.cistern().flags, relics: window.__saltRoad.state().relics || [], ach: window.__saltRoad.ach() }));
    ok(r.f.done && r.f.choice === "trust" && r.relics.includes("abacus"), "the cistern is held in trust, with Vane's abacus as a relic");
    await p.clear(); ok(!(await p.evaluate(() => window.__saltRoad.reach())).length, "every story spot is still reachable");
    await p.reload(); await p.waitForTimeout(700); await p.start();
    ok(await p.evaluate(() => window.__saltRoad.cistern().flags.done && window.__saltRoad.state().flags.weirChoice === "commons"), "Act III's choices survive a reload");
    await noErrors(p); await p.done();
  },
  async secrets() {   // Act III's hidden foes, favours and fish
    const p = await open(); await p.start(); await setup(p, 10, ["ilse", "maru", "rook"], 28); await p.clear();
    await p.evaluate(() => { const R = window.__saltRoad, f = R.state().flags; f.rimeHint = f.weirHint = f.cisHint = true;
      for (const k of ["rimeArrived", "rimeQuest", "rimeGate", "rimeDone", "isoldeDead", "weirArrived", "weirQuest", "weirGate", "weirDone", "merrowDead", "cisArrived", "cisQuest", "cisGate", "cisDone", "vaneDead"]) f[k] = true;
      f.rimeChoice = "river"; f.weirChoice = "free"; f.cisChoice = "open"; R.clearField(); });
    const talk = async (id, x, y, pick = "1") => { await p.clear(); await p.evaluate(([id, x, y]) => { window.__saltRoad.tp(x, y); window.__saltRoad.open(window.__saltRoad.talkTo(id)); }, [id, x, y]); await p.waitForTimeout(300);
      for (let i = 0; i < 8 && await p.isVisible("#dialog"); i++) { await p.keyboard.press("e"); await p.waitForTimeout(200); if (await p.isVisible("#opts button")) { await p.keyboard.press(pick); await p.waitForTimeout(200); } } };
    const press = async (x, y) => { await p.clear(); await p.evaluate(([x, y]) => { window.__saltRoad.clearField(); window.__saltRoad.tp(x, y); }, [x, y]); await p.waitForTimeout(250); await p.keyboard.press("e"); await p.waitForTimeout(300); };
    const S = await p.evaluate(() => window.__saltRoad.act3secrets());
    ok(S.fish.length === 6, "six new fish live in Act III's waters");
    await talk("brannoc", 64, 159); await press(S.spots.pick.x + 1, S.spots.pick.y); await talk("brannoc", 64, 159);
    ok(await p.evaluate(() => window.__saltRoad.state().flags.pickDone), "Brannoc's father's pick comes home");
    await talk("pip", 58, 231); await p.evaluate(() => { const f = window.__saltRoad.state().flags; f.fishLog = { ...(f.fishLog || {}), trout: 1 }; }); await talk("pip", 58, 231);
    ok(await p.evaluate(() => window.__saltRoad.state().flags.fishDone), "Pip gets a living fish");
    await talk("wick", 33, 260); for (const [x, y] of S.spots.lamps) await press(x, y + 1); await talk("wick", 33, 260);
    ok(await p.evaluate(() => window.__saltRoad.state().flags.lampDone), "Wick's three lamps are lit");
    const fight = async (x, y, name) => {
      await press(x + 1, y); for (let i = 0; i < 12 && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle"; i++) { if (await p.isVisible("#cardBtn")) { await p.click("#cardBtn"); await press(x + 1, y); } else await p.keyboard.press("e"); await p.waitForTimeout(300); }
      const st = await p.evaluate(() => window.__saltRoad.battleState() || ""); const ph = await p.evaluate(() => window.__saltRoad.bossPhaseTest());
      await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(400); await p.evaluate(() => window.__saltRoad.cont()); await p.waitForTimeout(700); await p.clear();
      return name.test(st) && ph && ph.after.phase2;
    };
    await press(S.spots.hart.x + 1, S.spots.hart.y);
    ok(/tracks/.test(await p.evaluate(() => (window.__saltRoad.dlg() || {}).text || "")) && (await p.evaluate(() => window.__saltRoad.mode())) !== "battle", "by day the Hart leaves only tracks");
    await p.evaluate(() => { window.__saltRoad.state().clock = 0.75; });
    ok(await fight(S.spots.hart.x, S.spots.hart.y, /White Hart/), "at night the White Hart fights, and changes at half health");
    ok(await fight(S.spots.silt.x, S.spots.silt.y, /Old Silt/), "Old Silt rises in the reeds");
    ok(await fight(S.spots.clerk.x, S.spots.clerk.y, /First Clerk/), "the First Clerk waits behind the vault wall");
    const r = await p.evaluate(() => ({ relics: window.__saltRoad.state().relics || [], ach: window.__saltRoad.ach() }));
    ok(["hartcrown", "siltpearl", "firstpen"].every(k => r.relics.includes(k)), "each hidden foe leaves a relic");
    ok(await p.evaluate(() => /Iron Clerk/.test(window.__saltRoad.sim().MONSTERS.clerk.name)), "the Iron Clerk is still the Iron Clerk");
    await p.clear(); ok(!(await p.evaluate(() => window.__saltRoad.reach())).length, "every story spot is still reachable");
    await noErrors(p); await p.done();
  },
  async atmosphere() {   // footprints in the snow, the cistern's dark, warm light at night
    const p = await open(); await p.start(); await setup(p, 10, ["ilse"], 20); await p.clear();
    await p.evaluate(() => { const R = window.__saltRoad, f = R.state().flags; for (const k of ["rimeHint", "weirHint", "cisHint", "rimeArrived", "rimeDone", "weirArrived", "weirDone", "cisArrived"]) f[k] = true; R.tp(100, 166); R.clearField(); });
    await p.waitForTimeout(300); await p.clear(); await p.keyboard.down("d"); await p.waitForTimeout(700); await p.keyboard.up("d"); await p.waitForTimeout(200);
    ok((await p.evaluate(() => window.__saltRoad.atmo())).kinds.includes("snow"), "feet leave prints in the Rime's snow");
    await p.evaluate(() => { window.__saltRoad.tp(66, 258); window.__saltRoad.clearField(); }); await p.waitForTimeout(800); await p.clear();
    const c = await p.evaluate(() => window.__saltRoad.atmo()); ok(c.cave, "the cistern has its own dark, lit by its lamps");
    await p.evaluate(() => { window.__saltRoad.tp(58, 44); window.__saltRoad.clearField(); }); await p.waitForTimeout(500);
    ok((await p.evaluate(() => window.__saltRoad.edges())).cached > 0, "where grass meets a path, the grass frays over it");
    await p.keyboard.down("s"); await p.waitForTimeout(150); await p.keyboard.up("s"); await p.waitForTimeout(6500); const lv = await p.evaluate(() => window.__saltRoad.living()); ok(lv.idle > 6 && !lv.look, "with reduced motion, a courier left standing stays still");
    await p.evaluate(() => window.__saltRoad.battle(["jackal"])); await p.waitForTimeout(100);
    ok((await p.evaluate(() => window.__saltRoad.living().intro)) < 0.6, "a battle opens with its curtain of bars");
    await p.evaluate(() => { const R = window.__saltRoad; R.flee(); R.state().clock = 0.25; R.tp(30, 30); R.clearField(); }); await p.waitForTimeout(500);
    const sk = await p.evaluate(() => window.__saltRoad.skies()); ok(sk.on && sk.out && sk.day > 0.5, "out on the salt by day, the sky shows on the ground");
    await p.evaluate(() => { const R = window.__saltRoad; R.battle(["jackal"]); }); await p.waitForTimeout(600); await p.evaluate(() => window.__saltRoad.forceWin()); await p.waitForTimeout(200);
    ok((await p.evaluate(() => window.__saltRoad.polish().win)) < 1, "a win lets light down through the scene");
    await p.evaluate(() => { const R = window.__saltRoad; R.cont(); R.state().stage = 9; R.state().clock = 0.3; R.tp(120, 120); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    ok((await p.evaluate(() => window.__saltRoad.weather().place)) === "The Dune Sea", "the dunes are a place the weather knows"); await p.evaluate(() => window.__saltRoad.cont()); await p.waitForTimeout(400); await p.clear(); await p.evaluate(() => window.__saltRoad.flee());
    await p.evaluate(() => { const R = window.__saltRoad; R.state().clock = 0.3; R.tp(14, 44); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    const pd0 = await p.evaluate(() => window.__saltRoad.effects().puddles); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__saltRoad.effects().puddles)) > pd0, "in the Act II rain, puddles lie in Kessa's streets");
    await p.evaluate(() => { const R = window.__saltRoad; R.state().stage = 5; R.state().clock = 0.3; R.tp(40, 80); R.clearField(); }); await p.waitForTimeout(400); await p.clear();   // before the Act II rain
    const marsh = await p.evaluate(() => window.__saltRoad.weather().place);
    const f0 = await p.evaluate(() => window.__saltRoad.effects()); await p.waitForTimeout(300); const f1 = await p.evaluate(() => window.__saltRoad.effects());
    ok(f0.setting === "full" && f1.fog > f0.fog, `Effects are Full by default, with fog over ${marsh}`);
    ok(f1.shafts > f0.shafts, "and shafts of sun lean down through the green country by day");
    await p.evaluate(() => { const R = window.__saltRoad; R.tp(14, 99); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    const c0 = await p.evaluate(() => window.__saltRoad.effects().caustics); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__saltRoad.effects().caustics)) > c0, "the sun draws nets of light on the floor of shallow water");
    await p.evaluate(() => { const R = window.__saltRoad; R.tp(95, 84); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    const r0 = await p.evaluate(() => window.__saltRoad.effects().refl); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__saltRoad.effects().refl)) > r0, "at the shore the courier shows in the water, fading with depth");
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(300);
    await p.click('[data-set="effects"][data-v="light"]'); await p.waitForTimeout(200);
    ok(await p.isVisible('[data-set="effects"][data-v="light"].on') && JSON.parse(await p.evaluate(() => localStorage.getItem("salt-road-settings"))).effects === "light", "Settings > Effects > Light is chosen and saved");
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    const l0 = await p.evaluate(() => window.__saltRoad.effects()); await p.waitForTimeout(400); const l1 = await p.evaluate(() => window.__saltRoad.effects());
    ok(l1.light && l1.refl === l0.refl && l1.clouds === l0.clouds, "with Light, no reflections or cloud shadows are drawn");
    await p.evaluate(() => { const R = window.__saltRoad; R.tp(40, 80); R.clearField(); }); await p.waitForTimeout(300); await p.clear();
    const m0 = await p.evaluate(() => window.__saltRoad.effects()); await p.waitForTimeout(400); const m1 = await p.evaluate(() => window.__saltRoad.effects());
    ok(m1.fog === m0.fog && m1.shafts === m0.shafts, "and no fog banks or sun shafts over the marsh");
    await p.evaluate(() => { const R = window.__saltRoad; R.tp(14, 99); R.clearField(); }); await p.waitForTimeout(300); await p.clear();
    const s0 = await p.evaluate(() => window.__saltRoad.effects()); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__saltRoad.effects().caustics)) === s0.caustics, "and no light nets in the shallows");
    await p.reload(); await p.waitForTimeout(700); ok((await p.evaluate(() => window.__saltRoad.effects())).light, "Light is still chosen after a reload");
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("salt-road-settings")); delete s.effects; localStorage.setItem("salt-road-settings", JSON.stringify(s)); });
    await noErrors(p); await p.done();
  },
  async audio() {   // the recorded score from salt-road/audio: it loads, plays per scene, and the synthesised score covers the rest
    const p = await open(); await p.start(); await p.waitForTimeout(800);
    const r = await p.evaluate(() => window.__saltRoad.recorded());
    if (!r.ready) { ok(true, "no salt-road/audio folder: the synthesised score plays (nothing to check)"); await noErrors(p); await p.done(); return; }
    ok(r.style === "recorded" && r.music.length >= 10, `the recorded score is on by default (${r.music.length} tracks, ${r.sfx.length} sounds)`);
    await p.mouse.click(640, 400); await p.waitForTimeout(200);
    await p.evaluate(() => window.__saltRoad.battle(["jackal"])); await p.waitForTimeout(900);
    ok(/^rec:/.test(await p.evaluate(() => window.__saltRoad.music() || "")), "a battle plays a recording");
    await p.waitForTimeout(1500); const pass0 = await p.evaluate(() => window.__saltRoad.recSeekEnd(1)); await p.waitForTimeout(1200);
    ok(pass0 !== null && (await p.evaluate(() => window.__saltRoad.recPass())) === 1 - pass0, "at the end of a pass the track cross-fades into its next pass");
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
    if (r.music.includes("region_rime")) {
      await p.evaluate(() => { const R = window.__saltRoad, G = R.state(); G.stage = 10; G.flags.rimeHint = G.flags.rimeArrived = G.flags.intro = true; G.clock = 0.3; R.tp(100, 166); R.clearField(); }); await p.waitForTimeout(2200); await p.clear();
      ok((await p.evaluate(() => window.__saltRoad.music())) === "rec:region_rime", "the Rime has its own recording");
      const am = await p.evaluate(() => window.__saltRoad.ambience()); ok(am.list.includes("wind") && am.wants.wind > 0, "and its cold wind under the music");
      await p.evaluate(() => window.__saltRoad.battle(["isolde"], { boss: "isolde", area: "icehouse" })); await p.waitForTimeout(900);
      ok((await p.evaluate(() => window.__saltRoad.music())) === "rec:boss_isolde", "Saint Isolde fights to her own music");
      await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
      await p.evaluate(() => { const R = window.__saltRoad; R.tp(20, 46); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    }
    // less repetition: fights draw from several recordings, towns and the Dry Sea have their own, nights take turns
    if (r.music.includes("battle_2")) {
      const picks = new Set();
      for (let i = 0; i < 8; i++) { await p.evaluate(() => window.__saltRoad.battle(["jackal"])); await p.waitForTimeout(250); picks.add(await p.evaluate(() => window.__saltRoad.recKeyFor("battle"))); await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(250); await p.clear(); }
      ok(picks.size >= 2 && [...picks].every(k => /^battle(_\d)?$/.test(k)), `ordinary fights draw from several recordings (${[...picks].join(", ")})`);
      const at = (x, y, clock, name) => p.evaluate(([x, y, clock, name]) => { const R = window.__saltRoad, G = R.state(); G.stage = Math.max(G.stage, 10); G.clock = clock; R.tp(x, y); R.clearField(); return R.recKeyFor(name); }, [x, y, clock, name]);
      ok((await at(79, 114, 0.3, "village")) === "town_tamar", "Tamar's Rest has its own tune by day");
      ok((await at(70, 100, 0.3, "flats")) === "region_drysea", "the Dry Sea has its own music");
      ok(/^night(_\d)?$/.test(await at(20, 10, 0.7, "flats")), "a night on the Glass Flats plays one of the nocturnes");
      ok(r.sfx.includes("sword-hit-2") && r.sfx.includes("boss-roar") && r.sfx.includes("footstep-3"), "more recorded sounds: blade takes, footsteps and a roar for a boss");
      const am = await p.evaluate(() => { const R = window.__saltRoad; R.tp(89, 45); R.clearField(); return R.ambience(); });
      ok(["surf", "cave", "roof"].every(k => am.list.includes(k)) && am.wants.cave > 0, "new ambience loops (surf, cave, rain on roofs), and the Deep hums like a cave");
      await p.evaluate(() => { const R = window.__saltRoad, G = R.state(); G.clock = 0.3; R.tp(20, 46); R.clearField(); }); await p.waitForTimeout(400); await p.clear();
    }
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(300);
    ok(await p.isVisible('[data-set="musicStyle"][data-v="recorded"].on') && await p.isVisible("details.credits"), "Settings offers Recorded, with the credits");
    await p.click("details.credits summary"); await p.click('[data-recplay="cathedral"]'); await p.waitForTimeout(400);
    ok((await p.evaluate(() => window.__saltRoad.music())) === "rec:cathedral", "the music room plays a chosen track");
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(600);
    ok((await p.evaluate(() => window.__saltRoad.music())) !== "rec:cathedral", "the scene's own music comes back after the pause menu");
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(300);
    await p.click('[data-set="musicStyle"][data-v="classic"]'); await p.waitForTimeout(300);
    ok(!/^rec:/.test(await p.evaluate(() => window.__saltRoad.music() || "")), "Classic switches back to the synthesised score");
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
    await noErrors(p); await p.done();
  },
  async art() {   // illustrations behind the story cards, when salt-road/art is there
    const p = await open(); await p.start(); await p.waitForTimeout(800);
    const a = await p.evaluate(() => window.__saltRoad.art());
    if (!a.ready) { ok(true, "no salt-road/art folder: the cards stay plain (nothing to check)"); await noErrors(p); await p.done(); return; }
    ok(a.cards.length >= 10, `${a.cards.length} illustrations are listed`);
    await p.evaluate(() => window.__saltRoad.endingTest ? 0 : 0); await p.evaluate(() => { const R = window.__saltRoad; R.closeDlg(); });
    const k = await p.evaluate(() => window.__saltRoad.artKey("Chapter III", "The Drowned Grove")); ok(k === "ch3_grove", "a chapter card finds its picture");
    const keys = await p.evaluate(() => { const R = window.__saltRoad; return [R.artKey("Act III · The Cistern", "Springs in the Salt"), R.artKey("Act III ends", "The Water Goes Where It Was Given"), R.artKey("Welcome back", "A new day on the road"), R.artKey("The night sky", "The Heron")]; });
    ok(keys.join() === "cistern,act3_end,road,nightsky" && ["cistern", "act3_end", "end_ring", "end_crown", "end_keeper", "end_sleep", "arr_kelda", "arr_lowwater"].every(c => a.cards.includes(c)), "Act III, its end, the road and the night sky have pictures of their own");
    await p.evaluate(() => window.__saltRoad.showCard("Act III ends", "The Water Goes Where It Was Given", "test")); await p.waitForTimeout(300);
    ok((await p.evaluate(() => document.getElementById("card").dataset.art)) === "act3_end" && /act3_end\.webp/.test(await p.evaluate(() => document.getElementById("card").style.backgroundImage)), "the end of Act III shows its picture");
    await p.click("#cardBtn"); await p.waitForTimeout(200);
    // the region banner shows the region's picture when the courier crosses into it
    await p.evaluate(() => { const R = window.__saltRoad; R.state().stage = 7; R.tp(12, 42); R.clearField(); }); await p.waitForTimeout(500); await p.clear();
    await p.evaluate(() => { const R = window.__saltRoad; R.tp(36, 66); R.clearField(); }); await p.waitForTimeout(700);
    const arr = await p.evaluate(() => window.__saltRoad.arrival());
    ok(arr.cls && arr.art === (await p.evaluate(() => window.__saltRoad.arrivalKey(document.getElementById("bannerText").textContent))), `an arrival banner carries its region's picture (${arr.art})`);
    // painted battle backdrops: shown in the places that have one, the drawn backdrop elsewhere, and a switch in Settings
    await p.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "rime" })); await p.waitForTimeout(1500);
    const bd = await p.evaluate(() => window.__saltRoad.backdrops());
    ok(bd.list.length >= 6 && bd.shown === "rime", `a battle in the Rime is fought before its painted backdrop (${bd.list.length} areas)`);
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
    await p.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "hall" })); await p.waitForTimeout(1500);
    ok((await p.evaluate(() => window.__saltRoad.backdrops().shown)) === "hall", "the Guild Hall now has a painted backdrop too");
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
    await p.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "nowhere" })); await p.waitForTimeout(900);
    ok((await p.evaluate(() => window.__saltRoad.backdrops().shown)) === null, "a place without one keeps its drawn backdrop");
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(300);
    ok(await p.isVisible('[data-set="backdrops"][data-v="on"].on'), "Settings has a Battle backdrops switch");
    await p.click('[data-set="backdrops"][data-v="off"]'); await p.waitForTimeout(200); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    await p.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "rime" })); await p.waitForTimeout(900);
    ok((await p.evaluate(() => window.__saltRoad.backdrops().shown)) === null, "switched to Drawn, the Rime battle is drawn again");
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(300); await p.clear();
    // each ending shows its own picture
    await p.evaluate(() => { const R = window.__saltRoad, G = R.state(); G.stage = 12; G.flags.homecomingSeen = G.flags.endcine_ring = true; R.end("ring"); }); await p.waitForTimeout(1500);
    ok((await p.evaluate(() => document.getElementById("card").dataset.art)) === "end_ring", "an ending shows its own picture");
    await noErrors(p); await p.done();
    // on a large screen the 2560-wide version is used where there is one
    const q = await open({ vp: { width: 2560, height: 1440 } }); await q.start(); await q.waitForTimeout(800);
    const big = await q.evaluate(() => { const a = window.__saltRoad.art(); return [a.big, a.url("end_ring"), a.url("cistern")]; });
    ok(big[0] && /cards\/hd\/end_ring\.webp/.test(big[1]) && /cards\/cistern\.webp/.test(big[2]), "a large screen gets the 2560-wide pictures where they exist");
    await q.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "vault" })); await q.waitForTimeout(2500);
    const qb = await q.evaluate(() => window.__saltRoad.backdrops());
    ok(qb.shown === "vault" && qb.hd, "on a large screen the vault's backdrop is drawn from its 2560-wide layers");
    await q.evaluate(() => window.__saltRoad.flee()); await q.waitForTimeout(300);
    await noErrors(q); await q.done();
    // every new picture is listed, and each one loads
    const r = await open(); await r.waitForTimeout(800);
    const NEW = ["arr_quarry", "arr_icehouse", "arr_frozenlake", "arr_ledger", "arr_reeds", "arr_oru", "arr_dunesea", "arr_riverbed", "arr_galleries", "cine_maru", "cine_deepwater", "cine_moon", "cine_teodor", "cine_night"];
    const AREAS = ["cathedral", "gate", "oru", "hall", "marsh", "spireIn", "shrine", "icehouse", "river", "weir", "vault"];
    const lst = await r.evaluate(() => ({ cards: window.__saltRoad.art().cards, bd: window.__saltRoad.backdrops().list }));
    ok(NEW.every(k => lst.cards.includes(k)) && AREAS.every(a => lst.bd.includes(a)), `the new pictures (${NEW.length}) and backdrop areas (${AREAS.length}) are listed`);
    ok(/title_wide/.test((await r.evaluate(() => window.__saltRoad.morePics().title)) || ""), "the title screen pans across its wide picture");
    const early = await r.evaluate(() => performance.getEntriesByType("resource").map(e => e.name).filter(n => /\/art\/(cards|battle)\//.test(n) && !/title_wide/.test(n) && !/[?&]t=/.test(n)));
    ok(early.length === 0, "before the game starts, no card or backdrop is fetched but the title's (art loads lazily)");
    const loads = await r.evaluate(async () => {
      const m = await (await fetch("salt-road/art/manifest.json")).json(), files = [];
      for (const c of Object.values(m.cards)) files.push(c.file, ...(c.file_hd ? [c.file_hd] : []));
      for (const b of Object.values(m.backdrops)) files.push(...b.layers, ...(b.layers_hd || []));
      if (m.title) files.push(m.title.file, m.title.file_hd);
      const bad = []; await Promise.all(files.map(f => new Promise(res => { const im = new Image(); im.onload = () => { if (!im.naturalWidth) bad.push(f); res(); }; im.onerror = () => { bad.push(f); res(); }; im.src = "salt-road/art/" + f; })));
      return { n: files.length, bad };
    });
    ok(loads.n > 100 && !loads.bad.length, `every listed picture loads (${loads.n} files${loads.bad.length ? "; broken: " + loads.bad.join(", ") : ""})`);
    await r.start(); await r.evaluate(() => window.__saltRoad.cineTest("butcher")); await r.waitForTimeout(2500);
    const mp = await r.evaluate(() => window.__saltRoad.morePics());
    ok(mp.cineArt === "ch2_well" && mp.cinePainted, "a boss entrance is played in front of the painting of its place");
    await r.keyboard.press("Escape"); await r.waitForTimeout(300);
    await r.evaluate(() => window.__saltRoad.cineTest("salt")); await r.waitForTimeout(2500);
    ok((await r.evaluate(() => window.__saltRoad.morePics().cineArt)) === "cine_night", "a story cutscene has its own painting behind it");
    await r.keyboard.press("Escape"); await r.waitForTimeout(300);
    await noErrors(r); await r.done();
    // a phone never downloads the 2560-wide files: cards, banners, battles and the title all use the standard ones
    const ph = await open({ vp: { width: 390, height: 844 }, mobile: true, dpr: 3 }); await ph.waitForTimeout(800); await ph.start();
    await ph.evaluate(() => window.__saltRoad.showCard("Chapter XII", "The Drowned King", "test")); await ph.waitForTimeout(1200); await ph.clear();
    await ph.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "spire" })); await ph.waitForTimeout(2500);
    const pb = await ph.evaluate(() => ({ big: window.__saltRoad.art().big, url: window.__saltRoad.art().url("ch12_king"), bd: window.__saltRoad.backdrops(), hd: performance.getEntriesByType("resource").map(e => e.name).filter(n => /\/hd\//.test(n)) }));
    ok(!pb.big && /cards\/ch12_king\.webp/.test(pb.url) && pb.bd.shown === "spire" && !pb.bd.hd && pb.hd.length === 0, `a phone (390x844 at 3x) gets the standard pictures and never fetches an HD file${pb.hd.length ? " (fetched: " + pb.hd.join(", ") + ")" : ""}`);
    await ph.evaluate(() => window.__saltRoad.flee()); await ph.waitForTimeout(300);
    await noErrors(ph); await ph.done();
    // parallax: the layers drift apart with motion allowed, and Settings > Effects: Light holds them still
    const mo = await open({ motion: true }); await mo.start();
    await mo.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "vault" })); await mo.waitForTimeout(2500);
    const d1 = await mo.evaluate(() => window.__saltRoad.backdrops());
    ok(d1.shown === "vault" && d1.layers > 1 && d1.drift, `the vault's ${d1.layers} layers drift apart in battle`);
    await mo.evaluate(() => window.__saltRoad.flee()); await mo.waitForTimeout(300); await mo.clear();
    await mo.keyboard.press("Escape"); await mo.click("#pauseMain [data-a=settings]"); await mo.waitForTimeout(300);
    await mo.click('[data-set="effects"][data-v="light"]'); await mo.waitForTimeout(200); await mo.keyboard.press("Escape"); await mo.keyboard.press("Escape"); await mo.waitForTimeout(300);
    await mo.evaluate(() => window.__saltRoad.battle(["jackal"], { area: "vault" })); await mo.waitForTimeout(1500);
    const d2 = await mo.evaluate(() => window.__saltRoad.backdrops());
    ok(d2.shown === "vault" && !d2.drift && d2.driftNow === 0, "with Effects: Light the layers hold still");
    await mo.evaluate(() => window.__saltRoad.flee()); await mo.waitForTimeout(300);
    await noErrors(mo); await mo.done();
  },
  async reading() {   // cutscene lines wait to be read, statuses say how long they last, the font setting
    const p = await open(); await p.start();
    const line = () => p.evaluate(() => document.querySelector("#cineBox .tx").textContent);
    await p.evaluate(() => window.__saltRoad.cineTest("butcher")); await p.waitForTimeout(6000);
    const first = await line();
    ok(/butcher's apron/.test(first) && (await p.evaluate(() => window.__saltRoad.mode())) === "cine", "a cutscene line waits for the player (6 s on, still the first line)");
    await p.keyboard.press("e"); await p.waitForTimeout(900);
    ok((await line()) !== first && (await p.evaluate(() => window.__saltRoad.mode())) === "cine", "E moves on to the next line, without skipping the cutscene");
    await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__saltRoad.mode())) !== "cine", "Esc skips the cutscene");
    await p.evaluate(() => window.__saltRoad.sceneTest()); await p.waitForTimeout(3500);
    ok(/first line/.test(await p.textContent("#banter")), "a scene line waits too");
    await p.keyboard.press("e"); await p.waitForTimeout(400); ok(/second line/.test(await p.textContent("#banter")), "E moves the scene on");
    await p.keyboard.press("e"); await p.waitForTimeout(400); ok(await p.evaluate(() => !!window.__sceneDone), "the scene ends after its last line");
    await p.evaluate(() => { const R = window.__saltRoad; R.battle(["jackal", "ghoul"]); });
    await p.waitForTimeout(1200);
    await p.evaluate(() => window.__saltRoad.setStatus("hero", 0, { bleed: { dmg: 4, turns: 3 }, weak: 3 }));
    const chips = await p.$$eval("#cards .card:first-child .chip", cs => cs.map(c => c.textContent + "|" + c.title));
    ok(chips.some(c => /^Bleed3\|.*4 health.*3 more turns/.test(c)) && chips.some(c => /^Weak2\|/.test(c)), "hero statuses show turns left, with an explanation");
    ok(await p.evaluate(() => window.__saltRoad.furyFull()) && await p.isVisible(".menu button.chain") && /Ready/.test(await p.textContent("#furyPct")), "full Fury reads Ready, with Chain Assault picked out in the menu");
    await p.evaluate(() => window.__saltRoad.flee()); await p.waitForTimeout(400); await p.clear();
    const fontOf = () => p.evaluate(() => getComputedStyle(document.querySelector(".help")).fontFamily);
    ok(/Atkinson/.test(await fontOf()), "reading text uses the easy-to-read font");
    await p.keyboard.press("Escape"); await p.click("#pauseMain [data-a=settings]"); await p.waitForTimeout(200); await p.click("[data-set=font][data-v=pixel]"); await p.waitForTimeout(200);
    ok(/Pixelify/.test(await fontOf()), "Settings can switch it to the pixel font");
    await noErrors(p); await p.done();
  },
};
const pickd = process.argv.slice(2).filter(a => SUITES[a]);
for (const name of pickd.length ? pickd : Object.keys(SUITES)) { console.log(name); try { await SUITES[name](); } catch (e) { ok(false, `${name} crashed: ${e.message.split("\n")[0]}`); } }
await browser.close(); server.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
