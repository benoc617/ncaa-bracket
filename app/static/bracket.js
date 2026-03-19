/**
 * NCAA Bracket UI v2 — manual picks + simulate remaining
 */

// ─── Constants ────────────────────────────────────────────────────────────────
const REGIONS = ["East", "West", "Midwest", "South"];
const SEED_ORDER = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15];
const ROUND_KEYS   = ["r64", "r32", "s16", "e8"];
const ROUND_LABELS = { r64: "R64", r32: "R32", s16: "S16", e8: "E8" };
const ROUND_COUNTS = { r64: 8, r32: 4, s16: 2, e8: 1 };
const ROUND_NAMES  = { r64: "Round of 64", r32: "Round of 32", s16: "Sweet 16", e8: "Elite Eight" };

// Final Four: [leftRegion, rightRegion] — leftRegion → team1, rightRegion → team2
const FF_PAIRS = [["East", "West"], ["Midwest", "South"]];
const CHAMP_ID = "champ";

// No seed weight table — using the same algorithm as bracket.py:
// Standard: P(t1 wins) = s2 / (s1 + s2)  [draw in [1,s1+s2], win if > s1]
// Insane:   sqrt-reduce seeds + random offsets, then same draw

const LS_KEY = "ncaaBracket2026v2";

// ─── State ────────────────────────────────────────────────────────────────────
let state = {
  teamNames:   {},   // "East-1" → "Duke"  (R64 name overrides)
  mode:        "standard",
  gameResults: {},   // gameId → { team1, team2, winner, manual }
};

// ─── Game ID helpers ──────────────────────────────────────────────────────────
const rgid  = (region, rk, i) => `${region}-${rk}-${i}`;
const ffgid  = i => `ff-${i}`;

function parseGameId(gid) {
  if (gid === CHAMP_ID)        return { type: "champ" };
  if (gid.startsWith("ff-"))   return { type: "ff", idx: parseInt(gid.slice(3)) };
  const parts = gid.split("-");
  return { type: "regional", region: parts[0], rk: parts[1], idx: parseInt(parts[2]) };
}

function getNextRef(gameId) {
  const p = parseGameId(gameId);
  if (p.type === "champ") return null;
  if (p.type === "ff")    return { gameId: CHAMP_ID, isTeam1: p.idx === 0 };
  const ri = ROUND_KEYS.indexOf(p.rk);
  if (ri < ROUND_KEYS.length - 1) {
    return { gameId: rgid(p.region, ROUND_KEYS[ri + 1], Math.floor(p.idx / 2)), isTeam1: p.idx % 2 === 0 };
  }
  // e8 → Final Four
  const ffIdx = FF_PAIRS.findIndex(pair => pair.includes(p.region));
  return { gameId: ffgid(ffIdx), isTeam1: FF_PAIRS[ffIdx][0] === p.region };
}

// ─── LocalStorage ─────────────────────────────────────────────────────────────
function saveState() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      teamNames:   state.teamNames,
      mode:        state.mode,
      gameResults: state.gameResults,
    }));
  } catch(e) {}
}

function loadState() {
  try {
    const s = localStorage.getItem(LS_KEY);
    if (s) {
      const p = JSON.parse(s);
      state.teamNames   = p.teamNames   || {};
      state.mode        = p.mode        || "standard";
      state.gameResults = p.gameResults || {};
    }
  } catch(e) {}
}

// ─── Team name helpers ────────────────────────────────────────────────────────
function teamName(region, seed) {
  return state.teamNames[`${region}-${seed}`]
      || (window.INITIAL_TEAMS[region] || {})[String(seed)]
      || "";
}

// ─── Game results init ────────────────────────────────────────────────────────
function initGameResults() {
  state.gameResults = {};
  for (const region of REGIONS) {
    for (const rk of ROUND_KEYS) {
      for (let i = 0; i < ROUND_COUNTS[rk]; i++) {
        state.gameResults[rgid(region, rk, i)] = { team1: null, team2: null, winner: null, manual: false };
      }
    }
  }
  for (let i = 0; i < 2; i++) state.gameResults[ffgid(i)] = { team1: null, team2: null, winner: null, manual: false };
  state.gameResults[CHAMP_ID] = { team1: null, team2: null, winner: null, manual: false };
  populateR64();
}

function populateR64() {
  for (const region of REGIONS) {
    for (let gi = 0; gi < 8; gi++) {
      const gid = rgid(region, "r64", gi);
      const g = state.gameResults[gid];
      if (!g) continue;
      const s1 = SEED_ORDER[gi * 2], s2 = SEED_ORDER[gi * 2 + 1];
      g.team1 = { seed: s1, name: teamName(region, s1), region };
      g.team2 = { seed: s2, name: teamName(region, s2), region };
    }
  }
}

// Refresh R64 names after INITIAL_TEAMS or teamNames change (preserves picks)
function refreshR64Names() {
  for (const region of REGIONS) {
    for (let gi = 0; gi < 8; gi++) {
      const gid = rgid(region, "r64", gi);
      const g = state.gameResults[gid];
      if (!g) continue;
      const s1 = SEED_ORDER[gi * 2], s2 = SEED_ORDER[gi * 2 + 1];
      if (g.team1) g.team1.name = teamName(region, s1);
      if (g.team2) g.team2.name = teamName(region, s2);
    }
  }
}

// ─── Pick logic ───────────────────────────────────────────────────────────────
function sameTeam(a, b) {
  return a && b && a.seed === b.seed && a.region === b.region;
}

function clearDownstream(gameId) {
  const g = state.gameResults[gameId];
  if (!g || !g.winner) return;
  const prev = g.winner;
  g.winner = null;
  g.manual = false;
  const next = getNextRef(gameId);
  if (!next) return;
  const ng = state.gameResults[next.gameId];
  if (!ng) return;
  const slot = next.isTeam1 ? "team1" : "team2";
  if (sameTeam(ng[slot], prev)) {
    ng[slot] = null;
    if (ng.winner) clearDownstream(next.gameId);
    ng.winner = null;
    ng.manual = false;
  }
}

function setWinner(gameId, winner, isManual) {
  const g = state.gameResults[gameId];
  if (!g) return;
  if (g.winner && !sameTeam(g.winner, winner)) clearDownstream(gameId);
  g.winner = winner;
  g.manual = isManual;
  const next = getNextRef(gameId);
  if (next) {
    const ng = state.gameResults[next.gameId];
    if (ng) { if (next.isTeam1) ng.team1 = winner; else ng.team2 = winner; }
  }
}

function handlePick(gameId, isTeam1) {
  const g = state.gameResults[gameId];
  if (!g || !g.team1 || !g.team2) return;
  const clicked = isTeam1 ? g.team1 : g.team2;
  // Un-pick if clicking current manual winner
  if (g.manual && sameTeam(g.winner, clicked)) {
    clearDownstream(gameId);
  } else {
    setWinner(gameId, clicked, true);
  }
  renderAllSlots();
  updateButtons();
  saveState();
}

// ─── Client-side simulation ───────────────────────────────────────────────────
// randint(1, n) — integer in [1, n] inclusive
function randInt(n) { return Math.floor(Math.random() * n) + 1; }

function clientPick(t1, t2) {
  const s1 = t1.seed, s2 = t2.seed;
  if (state.mode === "insane") {
    const adj1 = Math.max(1, Math.floor(Math.sqrt(s1)));
    const adj2 = Math.max(1, Math.floor(Math.sqrt(s2)));
    const f1 = adj1 + randInt(adj2);
    const f2 = adj2 + randInt(adj1);
    return randInt(f1 + f2) > f1 ? t1 : t2;
  }
  return randInt(s1 + s2) > s1 ? t1 : t2;
}

function simulateRemaining() {
  let count = 0;
  const process = gid => {
    const g = state.gameResults[gid];
    if (g && !g.winner && g.team1 && g.team2) {
      setWinner(gid, clientPick(g.team1, g.team2), false);
      count++;
    }
  };
  for (const region of REGIONS)
    for (const rk of ROUND_KEYS)
      for (let i = 0; i < ROUND_COUNTS[rk]; i++) process(rgid(region, rk, i));
  for (let i = 0; i < 2; i++) process(ffgid(i));
  process(CHAMP_ID);

  renderAllSlots();
  updateButtons();
  saveState();
  const champ = state.gameResults[CHAMP_ID]?.winner;
  if (champ) {
    setChampionDisplay(champ);
    enableExports();
    setStatus(count > 0 ? "Simulation complete!" : "All games already picked.", "success");
  } else {
    setStatus("Some games still need teams — check bracket.", "");
  }
}

// ─── Server simulation (re-simulate all) ─────────────────────────────────────
async function resimulateAll() {
  const btn = document.getElementById("btn-resim");
  if (btn) btn.disabled = true;
  setStatus("Simulating…", "");

  const picks = {};
  for (const region of REGIONS)
    for (const seed of SEED_ORDER)
      picks[`${region}-${seed}`] = teamName(region, seed);

  try {
    const resp = await fetch("/bracket/api/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: await getRecaptchaToken(), picks, mode: state.mode }),
    });
    if (!resp.ok) {
      const e = await resp.json().catch(() => ({}));
      throw new Error(e.error || `HTTP ${resp.status}`);
    }
    const result = await resp.json();
    loadServerResult(result);
    renderAllSlots();
    updateButtons();
    saveState();
    const champ = state.gameResults[CHAMP_ID]?.winner;
    if (champ) { setChampionDisplay(champ); enableExports(); }
    setStatus("Simulation complete!", "success");
  } catch(err) {
    setStatus(`Error: ${err.message}`, "error");
    updateButtons();
  }
}

function loadServerResult(result) {
  initGameResults(); // reset to clean R64
  const rkMap = { "Round of 64":"r64","Round of 32":"r32","Sweet 16":"s16","Elite Eight":"e8" };
  for (const round of result.rounds) {
    const rk = rkMap[round.name];
    if (rk) {
      const byRegion = {};
      for (const game of round.games) {
        if (!byRegion[game.region]) byRegion[game.region] = [];
        byRegion[game.region].push(game);
      }
      for (const [region, games] of Object.entries(byRegion))
        games.forEach((game, i) => setWinner(rgid(region, rk, i), game.winner, false));
    } else if (round.name === "Final Four") {
      round.games.forEach((game, i) => setWinner(ffgid(i), game.winner, false));
    } else if (round.name === "Championship") {
      setWinner(CHAMP_ID, round.games[0].winner, false);
    }
  }
}

// ─── DOM Building ─────────────────────────────────────────────────────────────
function buildBracket() {
  const container = document.getElementById("bracket-container");
  if (!container) return;

  const left = el("div", "bracket-left");
  left.appendChild(buildRegion("East"));
  left.appendChild(buildRegion("Midwest"));

  const right = el("div", "bracket-right");
  right.appendChild(buildRegion("West"));
  right.appendChild(buildRegion("South"));

  container.appendChild(left);
  container.appendChild(buildCenter());
  container.appendChild(right);
}

function buildRegion(region) {
  const block = el("div", "region-block");
  block.id = `region-${region}`;
  const title = el("div", "region-title");
  title.textContent = region;
  block.appendChild(title);
  const rounds = el("div", "region-rounds");
  for (const rk of ROUND_KEYS) rounds.appendChild(buildRoundCol(region, rk));
  block.appendChild(rounds);
  return block;
}

function buildRoundCol(region, rk) {
  const col = el("div", "round-col");
  const hdr = el("div", "round-header");
  hdr.textContent = ROUND_LABELS[rk];
  col.appendChild(hdr);
  const gamesDiv = el("div", "round-games");
  for (let i = 0; i < ROUND_COUNTS[rk]; i++) gamesDiv.appendChild(buildGameDiv(region, rk, i));
  col.appendChild(gamesDiv);
  return col;
}

function buildGameDiv(region, rk, gi) {
  const gid = rgid(region, rk, gi);
  const div = el("div", "game");
  div.id = `game-${gid}`;

  if (rk === "r64") {
    const s1 = SEED_ORDER[gi * 2], s2 = SEED_ORDER[gi * 2 + 1];
    div.appendChild(buildR64Slot(region, s1, gid, true));
    div.appendChild(divider());
    div.appendChild(buildR64Slot(region, s2, gid, false));
  } else {
    div.appendChild(buildPickSlot(`${gid}-top`, gid, true));
    div.appendChild(divider());
    div.appendChild(buildPickSlot(`${gid}-bot`, gid, false));
  }
  return div;
}

function buildCenter() {
  const center = el("div", "bracket-center");
  center.appendChild(buildCenterGame("Final Four", "ff-0"));
  center.appendChild(buildCenterGame("Championship", CHAMP_ID));

  const champBox = el("div", "champion-slot");
  champBox.id = "champion-slot";
  champBox.innerHTML = `<div class="champion-label">🏆 Champion</div><div class="champion-name" id="champion-name">–</div>`;
  center.appendChild(champBox);
  center.appendChild(buildCenterGame("Final Four", "ff-1"));
  return center;
}

function buildCenterGame(title, gameId) {
  const section = el("div", "center-section");
  const titleDiv = el("div", "center-title");
  titleDiv.textContent = title;
  section.appendChild(titleDiv);
  const gameDiv = el("div", "center-game game");
  gameDiv.id = `game-${gameId}`;
  gameDiv.appendChild(buildPickSlot(`${gameId}-top`, gameId, true));
  gameDiv.appendChild(divider());
  gameDiv.appendChild(buildPickSlot(`${gameId}-bot`, gameId, false));
  section.appendChild(gameDiv);
  return section;
}

// R64 slot: editable name + badge click to pick
function buildR64Slot(region, seed, gameId, isTeam1) {
  const slot = el("div", "team-slot");
  slot.id = `slot-${region}-${seed}`;

  const badge = el("span", "seed-badge");
  badge.textContent = seed;
  badge.title = "Click to pick winner";
  badge.addEventListener("click", () => handlePick(gameId, isTeam1));
  slot.appendChild(badge);

  const input = document.createElement("input");
  input.type = "text";
  input.className = "team-name";
  input.value = teamName(region, seed);
  input.placeholder = `Seed ${seed}`;
  input.addEventListener("input", () => {
    state.teamNames[`${region}-${seed}`] = input.value;
    // Update team name in gameResults too
    const g = state.gameResults[rgid(region, "r64", Math.floor(SEED_ORDER.indexOf(seed) / 2))];
    if (g) {
      const isT1 = SEED_ORDER.indexOf(seed) % 2 === 0;
      if (isT1 && g.team1) g.team1.name = input.value;
      else if (!isT1 && g.team2) g.team2.name = input.value;
    }
    saveState();
  });
  slot.appendChild(input);
  return slot;
}

// Later-round slot: whole slot is clickable to pick
function buildPickSlot(slotId, gameId, isTeam1) {
  const slot = el("div", "team-slot");
  slot.id = `slot-${slotId}`;
  const badge = el("span", "seed-badge");
  slot.appendChild(badge);
  const input = document.createElement("input");
  input.type = "text";
  input.className = "team-name";
  input.readOnly = true;
  input.placeholder = "–";
  slot.appendChild(input);
  slot.addEventListener("click", () => handlePick(gameId, isTeam1));
  return slot;
}

function divider() { return el("div", "game-divider"); }
function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

// ─── Render ───────────────────────────────────────────────────────────────────
function renderAllSlots() {
  for (const region of REGIONS) {
    // R64
    for (let gi = 0; gi < 8; gi++) {
      const gid = rgid(region, "r64", gi);
      const g = state.gameResults[gid];
      if (!g) continue;
      renderR64Slot(region, SEED_ORDER[gi*2],   g.team1, g);
      renderR64Slot(region, SEED_ORDER[gi*2+1], g.team2, g);
    }
    // R32+
    for (let ri = 1; ri < ROUND_KEYS.length; ri++) {
      const rk = ROUND_KEYS[ri];
      for (let i = 0; i < ROUND_COUNTS[rk]; i++) renderGameSlots(rgid(region, rk, i));
    }
  }
  for (let i = 0; i < 2; i++) renderGameSlots(ffgid(i));
  renderGameSlots(CHAMP_ID);

  const champ = state.gameResults[CHAMP_ID]?.winner;
  setChampionDisplay(champ || null);
  document.querySelectorAll(".btn-export").forEach(b => b.toggleAttribute("disabled", !champ));
}

function renderR64Slot(region, seed, team, game) {
  const slot = document.getElementById(`slot-${region}-${seed}`);
  if (!slot) return;
  slot.classList.remove("winner", "loser", "manual");
  if (team && game.winner) {
    const win = sameTeam(game.winner, team);
    slot.classList.add(win ? "winner" : "loser");
    if (win && game.manual) slot.classList.add("manual");
  }
  // Update input value (in case teamNames changed externally)
  const inp = slot.querySelector("input");
  if (inp && document.activeElement !== inp) inp.value = team?.name || "";
}

function renderGameSlots(gameId) {
  const g = state.gameResults[gameId];
  const topSlot = document.getElementById(`slot-${gameId}-top`);
  const botSlot = document.getElementById(`slot-${gameId}-bot`);
  if (!topSlot || !botSlot) return;

  [[topSlot, g?.team1], [botSlot, g?.team2]].forEach(([slot, team]) => {
    slot.classList.remove("winner", "loser", "manual", "pickable");
    const badge = slot.querySelector(".seed-badge");
    const input = slot.querySelector("input");

    if (team) {
      if (badge) badge.textContent = team.seed;
      if (input) input.value = team.name;
      // Pickable if both teams present
      if (g?.team1 && g?.team2) slot.classList.add("pickable");
      if (g?.winner) {
        const win = sameTeam(g.winner, team);
        slot.classList.add(win ? "winner" : "loser");
        if (win && g.manual) slot.classList.add("manual");
      }
    } else {
      if (badge) badge.textContent = "";
      if (input) input.value = "";
    }
  });
}

function setChampionDisplay(team) {
  const el = document.getElementById("champion-name");
  if (el) el.textContent = team ? `${team.name} (${team.seed})` : "–";
}

function enableExports() {
  document.querySelectorAll(".btn-export").forEach(b => b.removeAttribute("disabled"));
}

// ─── Button state ─────────────────────────────────────────────────────────────
function updateButtons() {
  const resimBtn = document.getElementById("btn-resim");
  if (resimBtn) resimBtn.disabled = false;

  const remainBtn = document.getElementById("btn-sim-remaining");
  if (remainBtn) remainBtn.disabled = false;
}

// ─── reCAPTCHA v3 ─────────────────────────────────────────────────────────────
async function getRecaptchaToken() {
  if (!window.RECAPTCHA_SITE_KEY || !window.grecaptcha) return "";
  return new Promise((resolve, reject) => {
    grecaptcha.ready(() => {
      grecaptcha.execute(window.RECAPTCHA_SITE_KEY, { action: "simulate" })
        .then(resolve).catch(reject);
    });
  });
}

// ─── Mode toggle ──────────────────────────────────────────────────────────────
function setupModeToggle() {
  const t = document.getElementById("insane-mode");
  if (!t) return;
  t.checked = state.mode === "insane";
  t.addEventListener("change", () => { state.mode = t.checked ? "insane" : "standard"; saveState(); });
}

// ─── Export ───────────────────────────────────────────────────────────────────
function buildExportRows() {
  const rows = [["Round","Region","Team 1","Seed 1","Team 2","Seed 2","Winner","Winner Seed","Pick Type"]];
  const rnOrder = [
    ...ROUND_KEYS.map(rk => ({ name: ROUND_NAMES[rk], gids: REGIONS.flatMap(r => Array.from({length: ROUND_COUNTS[rk]}, (_,i) => rgid(r, rk, i))) })),
    { name: "Final Four",   gids: [ffgid(0), ffgid(1)] },
    { name: "Championship", gids: [CHAMP_ID] },
  ];
  for (const { name, gids } of rnOrder) {
    for (const gid of gids) {
      const g = state.gameResults[gid];
      if (!g?.winner) continue;
      const region = parseGameId(gid).type === "regional" ? parseGameId(gid).region : parseGameId(gid).type === "ff" ? "Final Four" : "Championship";
      rows.push([name, region, g.team1.name, g.team1.seed, g.team2.name, g.team2.seed, g.winner.name, g.winner.seed, g.manual ? "manual" : "simulated"]);
    }
  }
  return rows;
}

function exportCSV() {
  const rows = buildExportRows();
  if (rows.length <= 1) return;
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
  downloadBlob(new Blob([csv], {type:"text/csv"}), "bracket-2026.csv");
}

function bracketSnapshot() {
  // Clone the bracket and replace <input> elements with <div>s so html2canvas
  // renders text at the correct vertical position (inputs misalign in canvas).
  const src = document.getElementById("bracket-container");
  if (!src) return null;
  const clone = src.cloneNode(true);
  clone.querySelectorAll("input").forEach(inp => {
    const div = document.createElement("div");
    div.textContent = inp.value;
    div.className = inp.className;
    // Copy computed styles that affect layout
    const cs = getComputedStyle(inp);
    div.style.cssText = [
      `width:${cs.width}`, `height:${cs.height}`, `font:${cs.font}`,
      `color:${cs.color}`, `background:${cs.backgroundColor}`,
      `border:${cs.border}`, `padding:${cs.padding}`,
      `box-sizing:${cs.boxSizing}`, `display:flex`,
      `align-items:center`, `overflow:hidden`, `white-space:nowrap`,
    ].join(";");
    inp.replaceWith(div);
  });
  // Attach off-screen so html2canvas can measure it
  clone.style.position = "fixed";
  clone.style.top = "-9999px";
  clone.style.left = "-9999px";
  document.body.appendChild(clone);
  return clone;
}

function exportPNG() {
  if (!window.html2canvas) { setStatus("html2canvas not loaded","error"); return; }
  setStatus("Generating PNG…","");
  const clone = bracketSnapshot();
  if (!clone) { setStatus("Nothing to export","error"); return; }
  html2canvas(clone, {backgroundColor:"#0d1117", scale:2, useCORS:true, logging:false})
    .then(c => {
      document.body.removeChild(clone);
      c.toBlob(b => { downloadBlob(b,"bracket-2026.png"); setStatus("PNG downloaded.","success"); });
    })
    .catch(err => { document.body.removeChild(clone); setStatus(`PNG failed: ${err.message}`,"error"); });
}

function exportPDF() {
  if (!window.html2canvas || !window.jspdf) { setStatus("PDF libraries not loaded","error"); return; }
  setStatus("Generating PDF…","");
  const clone = bracketSnapshot();
  if (!clone) { setStatus("Nothing to export","error"); return; }
  html2canvas(clone, {backgroundColor:"#0d1117", scale:2, useCORS:true, logging:false}).then(c => {
    document.body.removeChild(clone);
    const {jsPDF} = window.jspdf;
    const pdf = new jsPDF({orientation:"landscape", unit:"px", format:[c.width, c.height]});
    pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, c.width, c.height);
    pdf.save("bracket-2026.pdf");
    setStatus("PDF downloaded.","success");
  }).catch(err => { document.body.removeChild(clone); setStatus(`PDF failed: ${err.message}`,"error"); });
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

// ─── Status / reset ───────────────────────────────────────────────────────────
function setStatus(msg, type) {
  const e = document.getElementById("status-msg");
  if (e) { e.textContent = msg; e.className = "status-msg" + (type ? ` ${type}` : ""); }
}

function resetBracket() {
  state.teamNames = {}; state.gameResults = {};
  saveState(); location.reload();
}

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  loadState();

  if (!state.gameResults || Object.keys(state.gameResults).length === 0) {
    initGameResults();
  } else {
    refreshR64Names();
  }

  buildBracket();
  setupModeToggle();
  updateButtons();
  renderAllSlots();

  document.getElementById("btn-resim")?.addEventListener("click", resimulateAll);
  document.getElementById("btn-sim-remaining")?.addEventListener("click", simulateRemaining);
  document.getElementById("btn-reset")?.addEventListener("click", resetBracket);
  document.getElementById("btn-csv")?.addEventListener("click", exportCSV);
  document.getElementById("btn-png")?.addEventListener("click", exportPNG);
  document.getElementById("btn-pdf")?.addEventListener("click", exportPDF);
});
