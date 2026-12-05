/* AM Electrical certificate app (MW + EICR + PAT). Offline-first; data stays on the device until "Submit". */
"use strict";
const VERSION = "1.1.0";
const W3F_KEY = "837433c2-c76f-4a66-9fac-d184d7245a86"; // same Web3Forms key as the AM Job form -> amelectricalswltd@outlook.com
const AMEND = "2026 (A4:2026)";
const TYPE_NAME = { EICR: "EICR", MW: "Minor Works", PAT: "PAT" };
const TYPE_PILL = { EICR: "EICR", MW: "MINOR WORKS", PAT: "PAT TEST" };
const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = v => String(v === undefined || v === null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const E = v => v === undefined || v === null || v === "";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad2 = n => String(n).padStart(2, "0");
const fmtD = d => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
const today = () => fmtD(new Date());
const clone = o => JSON.parse(JSON.stringify(o));
function getP(o, p) { return p.split(".").reduce((a, k) => (a === undefined || a === null) ? undefined : a[k], o); }
function setP(o, p, v) { const ks = p.split("."); let a = o; ks.slice(0, -1).forEach((k, i) => { if (a[k] === undefined || a[k] === null) a[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
function toast(msg, ms) { const t = document.createElement("div"); t.className = "toast"; t.innerHTML = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 2600); }

/* ---------------- settings (remembered defaults) ---------------- */
const DEF_SETTINGS = {
  engineers: [{ name: "TOM MARTINELLI", position: "Electrician" }, { name: "BEN ANDREW", position: "Electrician" }],
  me: 0, kit: { multifunction: "", continuity: "", insulation: "", efli: "", rcd: "", electrode: "N/A" },
  defaults: { wiring_type: "A", ref_method: "C", ocpd_bs: "BS EN 61009", ocpd_kA: "6", rcd_bs: "BS EN 61009", rcd_type: "A", rcd_idn: "30", ir_v: "500", polarity: "", disconnection: "0.4" },
  pat: { make: "", model: "", serial: "", calibrated: "", environment: "rented" }, patSug: { description: [], location: [], manufacturer: [] },
  awake: true, customObs: [], sigs: {} };
let SET = Object.assign(clone(DEF_SETTINGS), JSON.parse(localStorage.getItem("amcert_settings") || "{}"));
const saveSet = () => localStorage.setItem("amcert_settings", JSON.stringify(SET));
const me = () => SET.engineers[SET.me] || SET.engineers[0];

/* ---------------- state ---------------- */
const S = { view: "home", job: null, issues: [], flags: {}, undo: [], lastUndoAt: 0, lastUndoPath: "", dirty: false, savedAt: null, homeTab: "draft", selMode: false, sel: new Set(), kp: null, wake: null };

/* ---------------- job skeletons ---------------- */
function engRec() { const e = me(); return { name: e.name, position: e.position, date: today() }; }
function newData(type) {
  const base = { schema_version: "1.0", cert_type: type, bs7671_amended_to: AMEND, client: {}, installation: {}, inspector: engRec(), photos: [] };
  if (type === "EICR") return Object.assign(base, {
    installation: { premises: "Residential", tenure: "" }, reason: { reason: "", dates: today() }, extent: {}, summary: { overall: "", general_condition: "" },
    next_inspection: {}, supply: { earthing: "TN-C-S (PME)", ac: true, live_conductors: "1-phase, 2-wire", polarity_confirmed: true, u: "230", u0: "230", freq: "50", other_sources: false },
    particulars: { means_of_earthing: "Distributor", max_demand_unit: "A", earthing_conductor_material: "Copper", bonding_material: "Copper", earthing_conductor_verified: true, bonding_verified: true, bonded: {} },
    section_h: { continuation: "0" }, observations: [], inspection: {}, inspection_comments: {}, boards: [newBoard(0)], instruments: clone(SET.kit), authoriser: engRec() });
  if (type === "PAT") { const env = SET.pat.environment || "rented"; const t0 = new Date();
    return Object.assign(base, { pat: { date_test: today(), environment: env, interval_months: "", next_test: fmtD(PATRules.addMonths(t0, PATRules.suggestedMonths({ environment: env }))),
      tester: pick(SET.pat, ["make", "model", "serial", "calibrated"]), items: [] } }); }
  return Object.assign(base, { minor_works: { date_completed: today(), departures: "None", risk_assessment_attached: false }, earthing: { system: "TN-C-S (PME)", earthing_conductor: true, bonding: {} },
    circuit: Object.assign({ db_ref: "DB1" }, pick(SET.defaults, ["wiring_type", "ref_method", "ocpd_bs", "ocpd_kA", "rcd_bs", "rcd_type", "rcd_idn", "ir_v"]), { afdd_bs: "N/A", spd_bs: "N/A", rcd_delay: "N/A", r2: "N/A" }),
    notifiable: {}, instruments: { multifunction: SET.kit.multifunction } });
}
function pick(o, ks) { const r = {}; ks.forEach(k => { if (!E(o[k])) r[k] = o[k]; }); return r; }
function newBoard(i) { return { ref: "DB" + (i + 1), location: "", supplied_from: i === 0 ? "Origin" : "", parent: null, dist_ocpd_bs: "", dist_ocpd_type: "", dist_ocpd_rating: "", spd_types: [], spd_ok: "",
  rcd_bs: "N/A", rcd_type: "N/A", rcd_rating: "N/A", rcd_idn: "N/A", zdb: "", ipf: "", polarity_confirmed: true, phase_sequence: false,
  defaults: pick(SET.defaults, ["wiring_type", "ref_method", "ocpd_bs", "ocpd_kA", "rcd_bs", "rcd_type", "rcd_idn", "ir_v", "polarity"]), circuits: [] }; }
const TEMPLATES = {
  lighting: { label: "Lighting", description: "Lighting", live_csa: "1.5", cpc_csa: "1.0", ocpd_type: "B", ocpd_rating: "6" },
  ring: { label: "Ring", description: "Sockets (ring)", live_csa: "2.5", cpc_csa: "1.5", ocpd_type: "B", ocpd_rating: "32", ring: true },
  radial: { label: "Radial 20A", description: "Sockets (radial)", live_csa: "2.5", cpc_csa: "1.5", ocpd_type: "B", ocpd_rating: "20" },
  radial32: { label: "Radial 32A", description: "Sockets (radial)", live_csa: "4.0", cpc_csa: "1.5", ocpd_type: "B", ocpd_rating: "32" },
  cooker: { label: "Cooker", description: "Cooker", live_csa: "6.0", cpc_csa: "2.5", ocpd_type: "B", ocpd_rating: "32", points: "1" },
  shower: { label: "Shower", description: "Electric shower", live_csa: "10", cpc_csa: "4.0", ocpd_type: "B", ocpd_rating: "40", points: "1" },
  immersion: { label: "Immersion", description: "Immersion heater", live_csa: "2.5", cpc_csa: "1.5", ocpd_type: "B", ocpd_rating: "16", points: "1" },
  smoke: { label: "Smoke alarms", description: "Smoke / heat alarms", live_csa: "1.0", cpc_csa: "1.0", ocpd_type: "B", ocpd_rating: "6" },
  boiler: { label: "Boiler / FCU", description: "Boiler / central heating (FCU)", live_csa: "2.5", cpc_csa: "1.5", ocpd_type: "B", ocpd_rating: "16", points: "1" },
  ev: { label: "EV charger", description: "EV charger", live_csa: "6.0", cpc_csa: "2.5", ocpd_type: "B", ocpd_rating: "32", points: "1" },
};
function applyTemplate(c, key) { const t = TEMPLATES[key]; if (!t) return;
  ["description", "live_csa", "cpc_csa", "ocpd_type", "ocpd_rating", "points"].forEach(k => { if (t[k] !== undefined) c[k] = t[k]; });
  c.template = key; c.max_zs = ""; if (String(c.rcd_bs || "").includes("61009")) c.rcd_rating = t.ocpd_rating;
  if (!t.ring) { c.ring_r1 = c.ring_r1 || "N/A"; c.ring_rn = c.ring_rn || "N/A"; c.ring_r2 = c.ring_r2 || "N/A"; }
  else ["ring_r1", "ring_rn", "ring_r2"].forEach(k => { if (c[k] === "N/A") c[k] = ""; });
}
function newCircuit(board, key) { const c = { description: "" }; Object.assign(c, pick(board.defaults || {}, ["wiring_type", "ref_method", "ocpd_bs", "ocpd_kA", "rcd_bs", "rcd_type", "rcd_idn", "ir_v"]));
  c.r2 = "N/A"; if (key) applyTemplate(c, key); return c; }

/* ---------------- persistence, autosave, undo ---------------- */
async function saveJob() { if (!S.job) return; S.job.updated = Date.now(); await Store.put("jobs", S.job.id, S.job); S.dirty = false; S.savedAt = new Date();
  const el = $("#saved"); if (el) el.textContent = "Saved " + S.savedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  rememberClient(S.job); }
setInterval(() => { if (S.dirty) saveJob(); }, document.documentElement.classList.contains("saver") ? 10000 : 3000);
document.addEventListener("visibilitychange", () => { if (document.hidden && S.dirty) saveJob(); if (!document.hidden) { wake(); flushOutbox(); } });
window.addEventListener("pagehide", () => { if (S.dirty) saveJob(); });
function pushUndo(path) { const now = Date.now(); if (path !== S.lastUndoPath || now - S.lastUndoAt > 1500) { S.undo.push(JSON.stringify(S.job.data)); if (S.undo.length > 60) S.undo.shift(); }
  S.lastUndoAt = now; S.lastUndoPath = path; const u = $("#undoBtn"); if (u) u.disabled = !S.undo.length; }
function undo() { if (!S.undo.length) return toast("Nothing to undo"); S.job.data = JSON.parse(S.undo.pop()); S.lastUndoPath = ""; S.dirty = true; runChecks(); render(); toast("Undone"); }
function change(path, val, opts) { if (!S.job) return; if (getP(S.job.data, path) === val) return; pushUndo(path); setP(S.job.data, path, val); S.dirty = true;
  if (S.job.status !== "draft") { S.job.status = "draft"; }
  const m = /^boards\.(\d+)\.circuits\.(\d+)\.(ocpd_bs|ocpd_type|ocpd_rating|disconnection)$/.exec(path); if (m) setP(S.job.data, `boards.${m[1]}.circuits.${m[2]}.max_zs`, "");
  if (/^circuit\.(ocpd_bs|ocpd_type|ocpd_rating|disconnection)$/.test(path)) S.job.data.circuit.max_zs = "";
  if (path === "pat.next_test") S.job.data.pat.next_manual = true;
  if (/^pat\.(date_test|environment|interval_months)$/.test(path)) { const pt = S.job.data.pat; if (path === "pat.date_test" && !E(val)) S.job.data.inspector.date = val;
    if (!pt.next_manual) { const d0 = Rules.parseDate(pt.date_test); if (d0) pt.next_test = fmtD(PATRules.addMonths(d0, Math.trunc(Rules.num(pt.interval_months) || PATRules.suggestedMonths(pt)))); } }
  if (/^pat\.tester\./.test(path)) { SET.pat = Object.assign({}, SET.pat, { [path.split(".")[2]]: val }); saveSet(); }
  scheduleCheck(opts && opts.rerender); }
let chkT; function scheduleCheck(rerender) { clearTimeout(chkT); chkT = setTimeout(() => { runChecks(); if (rerender) render(); else refreshInline(); }, rerender ? 0 : 250); }
function runChecks() { if (!S.job) return; S.issues = Rules.validate(S.job.data); S.flags = {}; S.issues.forEach(i => { if (i.field && !S.flags[i.field]) S.flags[i.field] = i; }); }
async function wake() { try { if (S.view === "job" && SET.awake && "wakeLock" in navigator && !S.wake) { S.wake = await navigator.wakeLock.request("screen"); S.wake.addEventListener("release", () => S.wake = null); } } catch (e) {} }
function sleepOk() { try { S.wake && S.wake.release(); } catch (e) {} S.wake = null; }

/* ---------------- field renderers (iCertifi-style: label + white box) ---------------- */
const V = p => getP(S.job.data, p);
function flagHtml(p) { const f = S.flags[p]; return `<div class="flag ${f ? f.lvl : ""}" ${f ? "" : "hidden"}>${f ? (f.lvl === "BLANK" ? "Required – " : "") + esc(f.msg) : ""}</div>`; }
function wrapF(p, label, inner, o) { o = o || {}; const f = S.flags[p];
  return `<div class="f ${o.span ? "s" + o.span : ""} ${f ? "is" + f.lvl : ""}" data-p="${p}"><label>${esc(label)}${o.req ? ' <span class="req">*</span>' : ""}</label>${inner}${o.help ? `<div class="help">${o.help}</div>` : ""}${flagHtml(p)}</div>`; }
function fText(p, label, o) { o = o || {}; return wrapF(p, label, `<input data-k="${p}" value="${esc(V(p))}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} ${o.type ? `type="${o.type}"` : ""} ${o.list ? `list="${o.list}"` : ""} autocomplete="off" ${o.caps ? 'autocapitalize="characters"' : ""}>`, o); }
function fArea(p, label, o) { o = o || {}; let ph = "";
  if (o.phrases) ph = `<div class="sugg">${o.phrases.map(t => `<button data-append="${p}" data-text="${esc(t)}">+ ${esc(t.length > 60 ? t.slice(0, 58) + "…" : t)}</button>`).join("")}</div>`;
  return wrapF(p, label, `<textarea data-k="${p}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} ${o.sugg ? 'data-sugg="1"' : ""}>${esc(V(p))}</textarea>${o.sugg ? `<div class="sugg" data-suggfor="${p}"></div>` : ""}${ph}`,
    Object.assign({ help: o.help || "🎤 Tap the microphone on the iPad keyboard to dictate." }, o)); }
function fChips(p, label, opts, o) { o = o || {}; const cur = V(p);
  const on = v => o.multi ? (cur || []).includes(v) : o.bool ? String(cur) === String(v) : String(cur ?? "") === String(v);
  const btns = opts.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<button class="chip ${o.sm ? "sm" : ""} ${on(v) ? "on" : ""}" data-chip="${p}" data-v="${esc(v)}" ${o.multi ? 'data-multi="1"' : ""} ${o.bool ? 'data-bool="1"' : ""}>${esc(t)}</button>`; }).join("");
  const other = o.other ? `<button class="chip ${o.sm ? "sm" : ""} ${(!E(cur) && !opts.some(x => String(Array.isArray(x) ? x[0] : x) === String(cur))) ? "on" : ""}" data-other="${p}" data-lab="${esc(label)}" data-u="${o.unit || ""}" data-mode="${o.other}">${(!E(cur) && !opts.some(x => String(Array.isArray(x) ? x[0] : x) === String(cur))) ? esc(cur) : "Other…"}</button>` : "";
  return wrapF(p, label, `<div class="chips">${btns}${other}</div>`, o); }
function fYes(p, label, o) { return fChips(p, label, [[true, "Yes"], [false, "No"]], Object.assign({ bool: true }, o)); }
function fKp(p, label, o) { o = o || {}; const v = V(p); const hint = o.hint; const st = o.status ? " " + o.status : "";
  const show = !E(v) ? `<span>${esc(v)}</span>` : (hint !== undefined && hint !== null && hint !== "" ? `<span class="ph">${esc(hint)}</span>` : `<span class="u">tap to enter</span>`);
  return wrapF(p, label, `<div class="kpf${st}" data-kp="${p}" data-lab="${esc(label)}" data-u="${o.unit || ""}" ${o.first ? 'data-first="1"' : ""} tabindex="0">${show}<span class="u">${o.unit || ""}${hint && E(v) ? " auto" : ""}</span></div>`, o); }
function toISO(d) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d || ""); return m ? `${m[3]}-${pad2(m[2])}-${pad2(m[1])}` : ""; }
function fDate(p, label, o) { return wrapF(p, label, `<input type="date" data-kd="${p}" value="${toISO(V(p))}">`, o); }
function sec(title, body, extra) { return `<div class="sec"><h2><span class="sp">${esc(title)}</span>${extra || ""}</h2><div class="bd">${body}</div></div>`; }
const row = (...a) => `<div class="row">${a.join("")}</div>`;

/* ---------------- custom keypad (>200, >999, N/A, LIM, ✓) ---------------- */
function kpInit() { $("#kp").innerHTML = `<div class="kh"><span class="lab" id="kpLab"></span><span class="val" id="kpVal"></span><button class="tbtn" data-kk="done" style="background:#444">Done</button></div>
<div class="kg">${["7", "8", "9", "⌫", ">200", "✓", "4", "5", "6", "Clear", ">999", "✗", "1", "2", "3", "Copy ↑", "N/A", "<0.01", ".", "0", "00", "◀ Prev", "LIM", "Next ▶"].map(k =>
  `<button data-kk="${k}" class="${[">200", ">999", "N/A", "LIM", "<0.01"].includes(k) ? "q" : k === "✓" ? "g" : k === "✗" ? "r" : k === "Next ▶" ? "nx" : ""}" ${["Copy ↑", "Clear", "◀ Prev"].includes(k) ? 'style="font-size:18px"' : ""}>${k}</button>`).join("")}</div>
<div class="hint">Quick buttons fill and jump to the next test · hold a box to copy the circuit above</div>`; }
const KP_CIRCUIT = ["7", "8", "9", "⌫", ">200", "✓", "4", "5", "6", "Clear", ">999", "✗", "1", "2", "3", "Copy ↑", "N/A", "<0.01", ".", "0", "00", "◀ Prev", "LIM", "Next ▶"];
const KP_PAT = ["7", "8", "9", "⌫", ">999", "1999", "4", "5", "6", "Clear", "NA", "<0.01", "1", "2", "3", "Copy ↑", "PASS", "FAIL", ".", "0", "00", "◀ Prev", "Next ▶", "+ Row"];
function kpGrid(pat) { const keys = pat ? KP_PAT : KP_CIRCUIT; const g = $("#kp .kg"); if (!g || g.dataset.mode === (pat ? "pat" : "c")) return; g.dataset.mode = pat ? "pat" : "c";
  g.innerHTML = keys.map(k => `<button data-kk="${k}" class="${[">200", ">999", "1999", "N/A", "NA", "LIM", "<0.01"].includes(k) ? "q" : (k === "✓" || k === "PASS") ? "g" : (k === "✗" || k === "FAIL") ? "r" : (k === "Next ▶") ? "nx" : ""}" ${["Copy ↑", "Clear", "◀ Prev", "+ Row"].includes(k) ? 'style="font-size:18px"' : ""}>${k}</button>`).join("");
  const h = $("#kp .hint"); if (h) h.textContent = pat ? "Quick keys fill and jump to the next test · PASS / FAIL sets the row result and drops to the next appliance · hold a box to copy the one above" : "Quick buttons fill and jump to the next test · hold a box to copy the circuit above"; }
function kpOpen(p, lab, unit) { kpGrid(/^pat\.items\./.test(p)); S.kp = { p, lab, unit, fresh: true }; $$(".kpf.on").forEach(e => e.classList.remove("on")); const el = $(`.kpf[data-kp="${CSS.escape(p)}"]`); if (el) { el.classList.add("on"); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  $("#kpLab").textContent = lab + (unit ? ` (${unit})` : ""); $("#kpVal").textContent = V(p) || ""; $("#kp").classList.add("open"); if (S.job) { S.job.ui = Object.assign(S.job.ui || {}, { field: p }); S.dirty = true; } }
function kpClose() { S.kp = null; $("#kp").classList.remove("open"); $$(".kpf.on").forEach(e => e.classList.remove("on")); }
function kpSet(v) { const p = S.kp.p; change(p, v); $("#kpVal").textContent = v; const el = $(`.kpf[data-kp="${CSS.escape(p)}"]`); if (el) el.firstElementChild.outerHTML = E(v) ? `<span class="u">tap to enter</span>` : `<span>${esc(v)}</span>`; }
function kpMove(dir) { const all = $$("#app .kpf"); const i = all.findIndex(e => e.dataset.kp === S.kp.p); let j = i + dir; while (all[j] && all[j].dataset.skip === "1") j += dir; const nx = all[j];
  if (nx) return kpOpen(nx.dataset.kp, nx.dataset.lab, nx.dataset.u);
  if (S.kp && /^pat\.items\./.test(S.kp.p) && dir > 0) { toast("Last box – tap PASS or FAIL, or + Row for the next appliance", 2200); return; }
  if (S.view === "job" && S.job.ui.sec === "circuit") { const b = S.job.data.boards[S.job.ui.bi || 0]; const ni = S.job.ui.ci + dir;
    if (ni >= 0 && ni < b.circuits.length) { gotoCircuit(ni); const f = dir > 0 ? $("#app .kpf[data-first]") : $$("#app .kpf").pop(); if (f) kpOpen(f.dataset.kp, f.dataset.lab, f.dataset.u); return; }
    if (dir > 0) { kpClose(); toast("Last circuit on this board – all done ✓"); return; } }
  kpClose(); }
function kpKey(k) { if (!S.kp) return; const cur = V(S.kp.p) || "";
  if (k === "done") return kpClose();
  if (k === "Next ▶") return kpMove(1); if (k === "◀ Prev") return kpMove(-1);
  if (k === "+ Row") { patAdd(true); return; }
  if (k === "PASS" || k === "FAIL") { const m = /^pat\.items\.(\d+)\./.exec(S.kp.p); if (!m) return; patSetResult(+m[1], k, true); return; }
  if (k === "1999" || k === "NA" || k === ">999" && /^pat\.items\./.test(S.kp.p)) { kpSet(k); refreshInline(); return setTimeout(() => kpMove(1), 120); }
  if (k === "Copy ↑") { copyAbove(S.kp.p); $("#kpVal").textContent = V(S.kp.p) || ""; return; }
  if (k === "Clear") { S.kp.fresh = false; return kpSet(""); }
  if (k === "⌫") { S.kp.fresh = false; return kpSet(String(cur).slice(0, -1)); }
  if ([">200", ">999", "N/A", "LIM", "✓", "✗", "<0.01"].includes(k)) { kpSet(k === "✗" ? "X" : k); refreshInline(); return setTimeout(() => kpMove(1), 120); }
  let base = S.kp.fresh ? "" : String(cur); S.kp.fresh = false; if (/^[^\d.]/.test(base)) base = "";
  if (k === "." && base.includes(".")) return; kpSet(base + k); }
function copyAbove(p) { const m = /^(.*\.(?:circuits|items)\.)(\d+)\.(.+)$/.exec(p); if (!m || +m[2] === 0) return toast("No circuit above to copy from");
  const v = getP(S.job.data, `${m[1]}${+m[2] - 1}.${m[3]}`); if (E(v)) return toast("Circuit above has no value here");
  change(p, v); const el = $(`[data-kp="${CSS.escape(p)}"]`); if (el) el.firstElementChild.outerHTML = `<span>${esc(v)}</span>`;
  const inp = $(`[data-k="${CSS.escape(p)}"]`); if (inp) inp.value = v; toast(`Copied “${esc(v)}” from circuit above`, 1400); }

/* ---------------- circuits ---------------- */
const CSA = ["1.0", "1.5", "2.5", "4.0", "6.0", "10", "16", "25"];
const OCPD_BS = [["BS EN 61009", "61009 RCBO"], ["BS EN 60898", "60898 MCB"], ["BS 88-3", "88-3 fuse"], ["BS 88-2", "88-2 fuse"], ["BS 3036", "3036 rewireable"], ["BS 1362", "1362 fuse"]];
const RATINGS = ["6", "10", "16", "20", "25", "32", "40", "45", "50", "63"];
function isRing(c) { return c.template === "ring" || ["ring_r1", "ring_rn", "ring_r2"].some(k => !E(c[k]) && c[k] !== "N/A"); }
function boardFor(bi) { const d = S.job.data, b = d.boards[bi]; const bz = Object.assign({}, b); if (bi === 0) { if (E(bz.zdb)) bz.zdb = d.supply.ze; if (E(bz.ipf)) bz.ipf = d.supply.ipf; } return bz; }
function circuitDetails(P, c, hb, mw) {
  return row(fText(P + "description", "Circuit description", { req: 1, span: mw ? 12 : 8 }), mw ? "" : fKp(P + "points", "No. of points served", { span: 4 })) +
    `<div class="f"><label>One-tap template</label><div class="chips">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="chip sm ${c.template === k ? "on" : ""}" data-tpl="${k}" data-pp="${P}">${t.label}</button>`).join("")}</div><div class="help">Fills description, cable size, device and max Zs. Readings are never pre-filled.</div></div>` +
    row(fChips(P + "wiring_type", "Type of wiring", ["A", "B", "C", "D", "E", "F", "G", "H", "O"], { span: 6, sm: 1 }), fChips(P + "ref_method", "Reference method", ["A", "B", "C", "100", "101", "102", "103", "E", "F"], { span: 6, sm: 1, other: "text", req: mw })) +
    row(fChips(P + "live_csa", "Live csa (mm²)", CSA, { span: 6, sm: 1, req: 1, other: "kp" }), fChips(P + "cpc_csa", "cpc csa (mm²)", CSA, { span: 6, sm: 1, req: 1, other: "kp" })) +
    row(fChips(P + "ocpd_bs", "Overcurrent device BS (EN)", OCPD_BS, { span: 8, sm: 1, req: 1, other: "text" }), fChips(P + "disconnection", "Max disconnection time (s)", ["0.4", "5"], { span: 4, sm: 1 })) +
    row(fChips(P + "ocpd_type", "Type", ["B", "C", "D", "gG", "1", "2", "3"], { span: 4, sm: 1, req: 1, other: "text" }), fChips(P + "ocpd_rating", "Rating (A)", RATINGS, { span: 8, sm: 1, req: 1, other: "kp", unit: "A" })) +
    row(fChips(P + "ocpd_kA", "Breaking capacity (kA)", ["3", "4.5", "6", "10", "16"], { span: 6, sm: 1, other: "kp" }),
      fKp(P + "max_zs", "Max permitted Zs", { unit: "Ω", span: 6, hint: hb.max_zs, help: hb.max_zs_src ? `<span class="auto">Auto: ${esc(hb.max_zs_src)}</span> · 80% = ${(hb.max_zs * 0.8).toFixed(2)} Ω` : "Enter if the device isn't in the table" })) +
    row(fChips(P + "rcd_bs", "RCD BS (EN)", [["N/A", "None"], ["BS EN 61009", "61009 RCBO"], ["BS EN 61008", "61008 RCCB"], ["BS EN 62423", "62423"]], { span: 6, sm: 1, other: "text" }),
      fChips(P + "rcd_type", "RCD type", ["AC", "A", "F", "B", "A S", "N/A"], { span: 6, sm: 1, other: "text" })) +
    row(fChips(P + "rcd_idn", "IΔn (mA)", ["30", "100", "300", "N/A"], { span: 6, sm: 1, other: "kp" }), fChips(P + "rcd_rating", "RCD rating (A)", ["N/A", ...RATINGS, "80", "100"], { span: 6, sm: 1, other: "kp" })) +
    (mw ? row(fText(P + "afdd_bs", "AFDD BS (EN)", { span: 6, ph: "N/A" }), fText(P + "spd_bs", "SPD BS (EN) / type", { span: 6, ph: "N/A" })) : "") +
    row(fKp(P + "length_m", "Approx. cable length (optional – checks R1+R2)", { unit: "m", span: 6, help: (() => { const x = Rules.expectedR1R2(c.live_csa, c.cpc_csa, c.length_m); return x ? `Expected R1+R2 ≈ ${x} Ω at 20 °C` : "Not printed – used for the R1+R2 sense check"; })() }));
}
function circuitTests(P, c, hb, mw) { const ring = isRing(c), rcd = !E(c.rcd_idn) && c.rcd_idn !== "N/A";
  let h = `<div class="chips" style="margin-bottom:10px"><button class="chip sm ${ring ? "on" : ""}" data-ringtoggle="${P}">Ring final circuit ${ring ? "✓" : ""}</button></div>`;
  if (ring) h += row(fKp(P + "ring_r1", "r1 (line) end-to-end", { unit: "Ω", span: 4, first: 1 }), fKp(P + "ring_rn", "rn (neutral) end-to-end", { unit: "Ω", span: 4 }), fKp(P + "ring_r2", "r2 (cpc) end-to-end", { unit: "Ω", span: 4 }));
  h += row(fKp(P + "r1r2", "(R1 + R2)", { unit: "Ω", span: 6, hint: hb.r1r2, first: !ring, help: ring && hb.r1r2 ? "Auto = (r1 + r2) ÷ 4 – enter the highest reading at the sockets if you have it" : "" }), fKp(P + "r2", "R2", { unit: "Ω", span: 6 }));
  h += row(fChips(P + "ir_v", "IR test voltage (V)", ["250", "500", "1000"], { span: 12, sm: 1, help: "SPDs fitted? Disconnect them or test at 250 V (643.3)." }));
  h += row(fKp(P + "ir_ll", "Insulation resistance Live–Live", { unit: "MΩ", span: 6 }), fKp(P + "ir_le", "Insulation resistance Live–Earth", { unit: "MΩ", span: 6, help: "Min 1 MΩ at 500 V (0.5 MΩ at 250 V SELV/PELV)" }));
  h += row(fKp(P + "polarity", "Polarity", { span: 4 }), fKp(P + "zs", "Max measured Zs", { unit: "Ω", span: 8, hint: hb.zs, status: hb.zs_status, help: hb.zs ? "Blank = office calculates Zdb + (R1+R2) (marked 'c')" : "" }));
  h += row(rcd ? fKp(P + "rcd_ms", "RCD disconnection time at IΔn", { unit: "ms", span: 4 }) : "", rcd ? fKp(P + "rcd_button", "RCD test button", { span: 4 }) : "", fKp(P + "afdd_button", "AFDD manual test button", { span: 4 }));
  if (mw) h += row(fChips(P + "rcd_delay", "RCD rated time delay (ms)", ["N/A", "40", "130", "200"], { span: 6, sm: 1, other: "kp" }), fKp(P + "spd_ok", "SPD functionality confirmed", { span: 6 }));
  if (rcd && !E(c.rcd_ms) && Rules.num(c.rcd_ms) > 40) h += row(fKp(P + "rcd_5x_ms", "RCD time at 5×IΔn (optional)", { unit: "ms", span: 6 }));
  h += row(fArea(P + "remarks", "Remarks (prints in schedule)", { help: "e.g. vulnerable equipment, max Zs source" }));
  return h; }
function circuitStatus(bi, ci) { const pre = `boards.${bi}.circuits.${ci}.`; const its = S.issues.filter(i => (i.field || "").startsWith(pre));
  return its.some(i => i.lvl !== "WARN") ? "miss" : its.length ? "warn" : "ok"; }
function gotoCircuit(ci) { S.job.ui.ci = ci; S.job.ui.sec = "circuit"; S.dirty = true; render(); window.scrollTo(0, 0); }

/* ---------------- sections ---------------- */
const SECS = {
  EICR: [["client", "A. Person ordering report"], ["reason", "B. Reason for report"], ["install", "C. Installation details"], ["extent", "D. Extent & limitations"],
    ["supply", "I. Supply & earthing"], ["partic", "J. Particulars of installation"], ["boards", "Boards & circuits"], ["insp", "Schedule of inspection"], ["obs", "K. Observations"],
    ["summary", "E. Summary of condition"], ["next", "F. Next inspection"], ["instr", "Test instruments"], ["decl", "G. Declaration"], ["notes", "Photos & private notes"], ["review", "Review & submit"]],
  MW: [["mw1", "1. Details of the minor works"], ["mw2", "2. Earthing & bonding"], ["mw3", "3. Circuit details"], ["mw4", "4. Test results"], ["partp", "Part P notification"],
    ["instr", "Test instruments"], ["mwdecl", "5. Declaration"], ["notes", "Photos & private notes"], ["review", "Review & submit"]] };
SECS.PAT = [["pat1", "1. Customer & site"], ["pat2", "2. Test details"], ["pat3", "3. PAT tester"], ["patitems", "4. Appliances"], ["patdecl", "5. Declaration"], ["notes", "Photos & private notes"], ["review", "Review & submit"]];
function secStatus(id) { if (id === "review" || id === "notes") return "none"; const its = S.issues.filter(i => i.sec === id || (id === "boards" && i.sec === "boards"));
  return its.some(i => i.lvl !== "WARN") ? "miss" : its.length ? "warn" : "ok"; }
const ST_ICON = { ok: "✓", warn: "!", miss: "✕", none: "" };
const LIMITS = ["No access to the loft space.", "No lifting of floorboards or removal of fixed coverings.", "Cables concealed within the fabric of the building, under floors and in roof spaces not inspected.",
  "No isolation available – insulation resistance not tested on some circuits.", "Sample of 20% of accessories opened for inspection.", "Furniture / stored items prevented access to some accessories.",
  "Fire alarm, intruder alarm and data circuits not isolated at client's request.", "Occupier's appliances could not be disconnected.", "Main switch not operated – supply could not be interrupted.",
  "Outbuildings and external supplies not inspected.", "Underground cables not inspected.", "Inspection limited to visual only where access was restricted."];
const EXTENTS = ["Whole fixed installation from the origin to all final circuits.", "Consumer unit and all final circuits; sample of 20% of accessories opened.", "Main intake, consumer unit, main protective bonding and final circuits."];
function addrList() { return `<datalist id="dlAddr">${(S.clients || []).map(c => `<option value="${esc(c.installation.address || "")}">`).join("")}</datalist><datalist id="dlClient">${[...new Set((S.clients || []).map(c => (c.client || {}).name).filter(Boolean))].map(n => `<option value="${esc(n)}">`).join("")}</datalist>`; }
function historyBox() { const d = S.job.data; const k = normAddr(d.installation.address); const c = (S.clients || []).find(x => x.key === k); if (!k || !c) return "";
  const prev = (c.history || []).filter(h => h.id !== S.job.id); if (!prev.length && !c.client) return "";
  return `<div class="card" style="border-color:var(--auto)"><div class="grow"><b>📍 Known address</b><small>${prev.length} previous certificate(s): ${prev.slice(-4).map(h => `${h.type} ${h.date || ""} (${h.status})`).join(" · ") || "none"}</small></div>
  ${c.client && E(d.client.name) ? `<button class="btn" data-act="fillClient">Fill client details</button>` : ""}${prev.length && d.cert_type === "EICR" ? `<button class="btn" data-act="copyBoardsFrom" data-from="${prev[prev.length - 1].id}">Copy boards from last cert</button>` : ""}${d.cert_type === "PAT" && prev.filter(h => h.type === "PAT").length && !d.pat.items.length ? `<button class="btn" data-act="copyPatFrom" data-from="${prev.filter(h => h.type === "PAT").pop().id}">Copy appliance list from last PAT</button>` : ""}</div>`; }
function engChips(path) { const cur = V(path + ".name"); return `<div class="f"><label>Engineer</label><div class="chips">${SET.engineers.map((e, i) => `<button class="chip ${cur === e.name ? "on" : ""}" data-eng="${path}" data-i="${i}">${esc(e.name)}</button>`).join("")}</div></div>`; }
function sigBox(path, label) { const n = V(path + ".name"); const sig = SET.sigs[n];
  return `<div class="f"><label>${esc(label)} signature (stays on this iPad)</label>${sig ? `<img src="${sig}" style="max-height:110px;background:#fff;border-radius:8px;border:1.5px solid var(--line)">` : `<div class="help">No signature captured for ${esc(n || "this engineer")}.</div>`}
  <div class="btns"><button class="btn" data-sig="${esc(n)}">${sig ? "Re-sign" : "Sign on screen"}</button></div><div class="help">Signatures are not sent yet – printed certificates keep the signature box blank until Tom approves signature images.</div></div>`; }

/* ---------------- PAT appliances ---------------- */
const PAT_COMMON = { description: ["Kettle", "Toaster", "Microwave", "Fridge", "Freezer", "Fridge freezer", "Table lamp", "Desk lamp", "TV", "Monitor", "PC base unit", "Laptop charger", "Printer", "Router", "Radio", "Extension lead", "Heater", "Fan heater", "Fan", "Iron", "Hairdryer", "Vacuum cleaner", "Washing machine", "Tumble dryer", "Dishwasher", "Drill", "Angle grinder", "Water boiler", "Coffee machine", "Phone charger"],
  location: ["Kitchen", "Lounge", "Office", "Bedroom 1", "Bedroom 2", "Hall", "Utility", "Workshop", "Reception", "Store", "Toilets", "Bathroom"], manufacturer: ["Russell Hobbs", "Morphy Richards", "Samsung", "Bosch", "Beko", "Hotpoint", "Dyson", "Henry", "Philips", "Sony", "LG", "Dell", "HP", "Brother", "Makita", "DeWalt", "Bush", "Tefal"] };
const patSugList = k => [...new Set([...(SET.patSug[k] || []), ...PAT_COMMON[k]])];
function rememberSug(kind, v) { const a = SET.patSug[kind] = SET.patSug[kind] || []; const i = a.findIndex(x => x.toLowerCase() === v.toLowerCase()); if (i >= 0) a.splice(i, 1); a.unshift(v); if (a.length > 60) a.length = 60; saveSet(); }
function patNextId(items) { let mx = 0; items.forEach(it => { const m = /(\d+)\s*$/.exec(it.id || ""); if (m) mx = Math.max(mx, +m[1]); }); return "AME-" + String(Math.max(mx, items.length) + 1).padStart(3, "0"); }
const PAT_COPY = ["description", "location", "manufacturer", "class", "fuse", "load", "eb_current", "cable_len", "cable_csa"];
function patBlank(items) { return { id: patNextId(items), description: "", location: "", manufacturer: "", serial: "", class: "", fuse: "", eb_current: "", eb_ohm: "", ir: "", load: "", leak: "", comments: "", result: "" }; }
function patAdd(copyLast) { const pat = S.job.data.pat; pushUndo("padd"); const last = pat.items[pat.items.length - 1]; const it = patBlank(pat.items);
  if (copyLast && last) PAT_COPY.forEach(k => { if (!E(last[k])) it[k] = last[k]; });
  pat.items.push(it); const n = pat.items.length - 1; S.job.ui.patActive = n; S.dirty = true; runChecks(); render();
  setTimeout(() => { const row = $(`tr[data-row="${n}"]`); if (!row) return; row.scrollIntoView({ block: "center", behavior: "smooth" }); const c = row.querySelector('.kpf:not([data-skip="1"])');
    if (copyLast && last && c) kpOpen(c.dataset.kp, c.dataset.lab, c.dataset.u); else if (!copyLast) { const inp = row.querySelector('input[data-sug="description"]'); if (inp) inp.focus(); } }, 60); }
function patSetResult(i, v, adv) { change(`pat.items.${i}.result`, v, { rerender: true }); S.job.ui.patActive = i; if (!adv) return;
  setTimeout(() => { const nx = $(`tr[data-row="${i + 1}"] .kpf:not([data-skip="1"])`); if (nx) kpOpen(nx.dataset.kp, nx.dataset.lab, nx.dataset.u); else { kpClose(); toast("Last appliance – tap + Add appliance for the next one", 2200); } }, 70); }
function patCopyRow(i) { if (i < 1) return toast("No row above to copy from"); const pat = S.job.data.pat; pushUndo("pcr"); const a = pat.items[i - 1], b = pat.items[i]; PAT_COPY.forEach(k => { if (!E(a[k])) b[k] = a[k]; }); S.dirty = true; runChecks(); render(); toast("Copied description, class and fuse from the row above – readings left blank", 1800); }
function patClearReadings(items) { return clone(items).map(it => { ["eb_current", "eb_ohm", "ir", "load", "leak", "comments", "result"].forEach(k => it[k] = ""); return it; }); }
function renderPatItems() { const d = S.job.data, items = d.pat.items, c = PATRules.counts(d), act = S.job.ui.patActive;
  const dl = k => `<datalist id="dlPat_${k}">${patSugList(k).map(x => `<option value="${esc(x)}">`).join("")}</datalist>`;
  const cell = (i, it, a, k, lab, unit) => { const P = `pat.items.${i}.`, v = it[k], cls = PATRules.normClass(it.class), fl = S.flags[P + k];
    const naDef = E(v) && (k === "eb_current" || k === "load" || k === "leak" || (k === "eb_ohm" && cls !== "I"));
    const st = a.cells[k] || (fl && fl.lvl === "BLANK" ? "miss" : "");
    return `<td><div class="kpf ${st}" data-kp="${P}${k}" data-lab="${esc((it.id || "row " + (i + 1)) + " · " + lab)}" data-u="${unit}" ${naDef && (k === "eb_current" || k === "eb_ohm") ? 'data-skip="1"' : ""}>${!E(v) ? `<span>${esc(v)}</span>` : `<span class="${naDef ? "na" : "u"}">${naDef ? "NA" : "–"}</span>`}</div></td>`; };
  const inp = (i, k, o) => { o = o || {}; const fl = S.flags[`pat.items.${i}.${k}`]; return `<td><input data-k="pat.items.${i}.${k}" value="${esc(items[i][k])}" ${o.list ? `list="dlPat_${o.list}" data-sug="${o.list}"` : ""} ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} class="${fl && fl.lvl === "BLANK" ? "miss" : ""}" autocomplete="off" autocapitalize="${k === "id" ? "characters" : "sentences"}"></td>`; };
  const chipsC = (i, k, opts, other) => { const P = `pat.items.${i}.${k}`, cur = String(items[i][k] === undefined ? "" : items[i][k]); const known = opts.some(o => o[0] === cur);
    const fl = S.flags[P]; return `<td class="${fl && fl.lvl === "BLANK" ? "miss" : ""}"><div class="chips tight">${opts.map(([v, t]) => `<button class="chip sm ${cur === v ? "on" : ""}" data-chip="${P}" data-v="${v}">${t}</button>`).join("")}${other ? `<button class="chip sm ${cur && !known ? "on" : ""}" data-other="${P}" data-lab="Fuse (A)" data-mode="text">${cur && !known ? esc(cur) : "…"}</button>` : ""}</div></td>`; };
  const rows = items.map((it, i) => { const a = PATRules.assess(it), res = String(it.result || "").toUpperCase(); const cls = PATRules.normClass(it.class);
    return `<tr data-row="${i}" class="${act === i ? "active" : ""} ${res === "FAIL" ? "frow" : ""}"><td class="n">${i + 1}</td>${inp(i, "id", { ph: "AME-" + String(i + 1).padStart(3, "0") })}${inp(i, "description", { list: "description", ph: "Description" })}${inp(i, "location", { list: "location", ph: "Location" })}${inp(i, "manufacturer", { list: "manufacturer", ph: "Make" })}${inp(i, "serial", { ph: "Serial" })}
      ${chipsC(i, "class", [["I", "I"], ["II", "II"], ["Transformer", "Tr"]])}${chipsC(i, "fuse", [["3", "3"], ["5", "5"], ["13", "13"], ["NA", "NA"]], true)}
      ${cell(i, it, a, "eb_current", "Earth bond test current", "A")}${cell(i, it, a, "eb_ohm", "Earth bond", "Ω")}${cell(i, it, a, "ir", "Insulation", "MΩ")}${cell(i, it, a, "load", "Load", "")}${cell(i, it, a, "leak", "Leakage", "mA")}
      ${inp(i, "comments", { ph: "Comments" })}
      <td class="rs"><button class="chip sm ${res === "PASS" ? "on ok" : ""} ${!res && a.hint === "PASS" ? "hint" : ""}" data-patres="${i}" data-v="PASS" title="Pass">✓</button><button class="chip sm ${res === "FAIL" ? "on bad" : ""} ${!res && a.hint === "FAIL" ? "hint" : ""}" data-patres="${i}" data-v="FAIL" title="Fail">✗</button></td>
      <td class="ra"><button class="chip sm" data-patcopy="${i}" title="Copy description, class and fuse from the row above">⧉↑</button><button class="chip sm" data-patdel="${i}" title="Delete row">🗑</button></td></tr>`; }).join("");
  const warns = S.issues.filter(x => x.sec === "patitems" && x.lvl === "WARN");
  const sugBtns = k => patSugList(k).slice(0, k === "description" ? 14 : 8).map(x => `<button class="chip sm" data-patsug="${k}" data-v="${esc(x)}">${esc(x)}</button>`).join("");
  return dl("description") + dl("location") + dl("manufacturer") + sec("4. Appliances tested", `<div class="btns" style="margin-top:0"><button class="btn pri big" data-act="patAdd">＋ Add appliance</button><button class="btn big" data-act="patAddCopy">＋ Add (copy of last)</button>
    <span class="patcount"><b>${c.total}</b> items · <b style="color:var(--ok)">${c.pass}</b> pass · <b style="color:var(--fail)">${c.fail}</b> fail${c.untested ? ` · ${c.untested} to do` : ""}</span></div>
    <div class="f"><label>Quick description (tap to set on the highlighted row)</label><div class="chips">${sugBtns("description")}</div></div>
    <div class="f"><label>Quick location</label><div class="chips">${sugBtns("location")}</div></div>
    <div class="scroll-x"><table class="grid pt"><thead><tr><th>#</th><th>Appliance ID No.</th><th>Description</th><th>Location</th><th>Manufacturer</th><th>Serial No.</th><th>Class</th><th>Fuse A</th><th>Earth Bond Test Current</th><th>Earth Bond Ω</th><th>Insulation MΩ</th><th>Load</th><th>Leak mA</th><th>Comments</th><th>Pass / Fail</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="16" class="empty">No appliances yet – tap “＋ Add appliance”.</td></tr>`}</tbody></table></div>
    <div class="btns"><button class="btn pri big" data-act="patAdd">＋ Add appliance</button><button class="btn" data-act="patApplyHints">Fill blank PASS / FAIL from the readings</button><button class="btn" data-act="patRenumber">Renumber IDs</button></div>
    <div class="help">Class II and transformer items need no earth bond: blank cells default to NA on the certificate. Green ✓ / red ✗ outlines show what the readings suggest (IET Code of Practice: earth bond ≤ 0.1 Ω + cable R, insulation ≥ 1 MΩ Class I / ≥ 2 MΩ Class II, leakage ≤ 0.75 mA Class I typical). They are hints only – you decide PASS or FAIL. Keypad: hold a box to copy it from the row above.</div>
    ${warns.length ? `<div class="issues" style="margin-top:10px">${warns.map(x => `<div class="it" data-goto="patitems" data-f="${esc(x.field || "")}"><span class="lv WARN">WARN</span><div><b>${esc(x.where)}</b><br>${esc(x.msg)}</div></div>`).join("")}</div>` : ""}`); }

function renderSection(id) { const d = S.job.data;
  switch (id) {
  case "client": return addrList() + historyBox() + sec("A. Details of the person ordering the report", row(fText("client.name", "Name", { req: 1, list: "dlClient" })) + row(fArea("client.address", "Address", { req: 1, help: "Include postcode" })) +
    row(fText("client.email", "Email (for sending the certificate)", { type: "email", span: 6 }), fText("client.phone", "Phone", { type: "tel", span: 6 })) + `<div class="btns"><button class="btn" data-act="clientFromInstall">Same as installation address</button></div>`);
  case "reason": return sec("B. Reason for producing this report", fArea("reason.reason", "Reason", { req: 1, phrases: ["Periodic inspection for landlord – Electrical Safety Standards in the Private Rented Sector (England) Regulations 2020", "Change of occupancy", "Sale / purchase of property", "Periodic inspection requested by owner", "Insurance / mortgage requirement"] }) +
    row(fText("reason.dates", "Date(s) of inspection and testing", { req: 1, span: 6, ph: "dd/mm/yyyy" })));
  case "install": return addrList() + historyBox() + sec("C. Details of the installation", row(fText("installation.occupier", "Occupier", { span: 6 }), fText("installation.postcode", "Postcode", { span: 6, caps: 1 })) + row(fText("installation.address", "Installation address", { req: 1, list: "dlAddr" })) +
    row(fChips("installation.premises", "Description of premises", ["Residential", "Commercial", "Industrial", "Other"], { req: 1, span: 6 }), fText("installation.premises_other", "If other, describe", { span: 6 })) +
    row(fChips("installation.tenure", "Occupancy (sets max interval)", [["rented", "Rented"], ["owner-occupied", "Owner-occupied"], ["hmo", "HMO"], ["other", "Other"]], { span: 12, help: "Rented / HMO = max 5 years; owner-occupied = max 10 years" })) +
    row(fKp("installation.wiring_age", "Estimated age of wiring system", { unit: "years", span: 4, req: 1 }), fYes("installation.alterations", "Evidence of additions / alterations?", { span: 4 }), fKp("installation.alterations_age", "If yes, estimated age", { unit: "years", span: 4 })) +
    row(fYes("installation.records_available", "Installation records available? (651.1)", { span: 6 }), fText("installation.last_inspection", "Date of last inspection", { span: 6, ph: "dd/mm/yyyy" })));
  case "extent": return sec("D. Extent and limitations of inspection and testing", fArea("extent.extent", "Extent of the installation covered by this report", { req: 1, phrases: EXTENTS }) +
    fArea("extent.agreed_limitations", "Agreed limitations including the reasons (653.2)", { req: 1, phrases: LIMITS }) + row(fText("extent.agreed_with", "Limitations agreed with", { req: 1, span: 8 }), fText("extent.operational_page", "See page no.", { span: 4 })) +
    fArea("extent.operational_limitations", "Operational limitations including the reasons", { phrases: LIMITS.slice(3) }));
  case "supply": return sec("I. Supply characteristics and earthing arrangements", row(fChips("supply.earthing", "Earthing arrangement", ["TN-C-S (PME)", "TN-S", "TT", "TN-C-S (PNB)", "TN-C", "IT"], { req: 1 })) +
    row(fChips("supply.live_conductors", "Number and type of live conductors", ["1-phase, 2-wire", "2-phase, 3-wire", "3-phase, 3-wire", "3-phase, 4-wire"], { req: 1, span: 9 }), fChips("supply.ac", "AC / DC", [[true, "AC"], [false, "DC"]], { bool: 1, span: 3 })) +
    row(fKp("supply.u", "Nominal voltage U", { unit: "V", span: 3 }), fKp("supply.u0", "U0", { unit: "V", span: 3, req: 1 }), fKp("supply.freq", "Frequency", { unit: "Hz", span: 3 }), fYes("supply.polarity_confirmed", "Supply polarity confirmed", { span: 3 })) +
    row(fKp("supply.ipf", "Prospective fault current Ipf", { unit: "kA", span: 6, req: 1, first: 1 }), fKp("supply.ze", "External earth fault loop impedance Ze", { unit: "Ω", span: 6, req: 1, help: "Typical max: TN-C-S 0.35 Ω, TN-S 0.8 Ω" })) +
    row(fChips("supply.device_bs", "Supply protective device BS (EN)", ["BS 88-3", "BS 1361", "BS 88-2", "BS EN 60898", "LIM"], { span: 6, sm: 1, other: "text" }), fChips("supply.device_type", "Type", ["Fuse", "2", "3", "gG", "LIM"], { span: 3, sm: 1, other: "text" }), fChips("supply.device_rating", "Rating (A)", ["60", "80", "100", "LIM"], { span: 3, sm: 1, other: "kp" })) +
    row(fChips("supply.device_kA", "Breaking capacity (kA)", ["16", "33", "LIM"], { span: 6, sm: 1, other: "kp" }), fYes("supply.other_sources", "Other sources of supply (e.g. solar PV, battery)?", { span: 6 })));
  case "partic": return sec("J. Particulars of installation", row(fChips("particulars.means_of_earthing", "Means of earthing", ["Distributor", "Earth electrode"], { req: 1, span: 6 }), fText("particulars.electrode_type", "Electrode type / location (TT)", { span: 6 })) +
    row(fKp("particulars.electrode_resistance", "Electrode resistance RA", { unit: "Ω", span: 4 }), fKp("particulars.max_demand", "Maximum demand", { unit: "A", span: 4, req: 1 }), fChips("particulars.max_demand_unit", "Unit", ["A", "kVA"], { span: 4, sm: 1 })) +
    row(fChips("particulars.earthing_conductor_csa", "Earthing conductor csa (mm²)", ["10", "16", "25"], { span: 6, req: 1, other: "kp" }), fChips("particulars.earthing_conductor_material", "Material", ["Copper", "Aluminium"], { span: 3, sm: 1 }), fYes("particulars.earthing_conductor_verified", "Continuity verified", { span: 3 })) +
    row(fChips("particulars.bonding_csa", "Main protective bonding csa (mm²)", ["6", "10", "16"], { span: 6, req: 1, other: "kp" }), fChips("particulars.bonding_material", "Material", ["Copper", "Aluminium"], { span: 3, sm: 1 }), fYes("particulars.bonding_verified", "Continuity verified", { span: 3 })) +
    `<div class="f"><label>Bonding of extraneous-conductive-parts</label><div class="chips">${[["water", "Water"], ["gas", "Gas"], ["oil", "Oil"], ["steel", "Structural steel"], ["lightning", "Lightning protection"], ["other", "Other"]].map(([k, t]) => `<button class="chip ${V("particulars.bonded." + k) ? "on" : ""}" data-toggle="particulars.bonded.${k}">${t}</button>`).join("")}</div></div>` +
    row(fText("particulars.main_switch_location", "Main switch location", { span: 6 }), fChips("particulars.main_switch_type", "Type", ["Switch disconnector", "RCD", "Fuse switch", "Circuit-breaker"], { span: 6, sm: 1 })) +
    row(fChips("particulars.main_switch_bs", "Main switch BS (EN)", ["BS EN 60947-3", "BS EN 61008", "BS EN 60898", "BS EN 60947-2"], { span: 6, sm: 1, req: 1, other: "text" }), fChips("particulars.main_switch_poles", "Poles", ["1", "2", "3", "4"], { span: 3, sm: 1 }), fChips("particulars.main_switch_rating", "Rating (A)", ["60", "80", "100", "125"], { span: 3, sm: 1, req: 1, other: "kp" })) +
    row(fKp("particulars.main_switch_voltage", "Voltage rating", { unit: "V", span: 4 }), fKp("particulars.main_switch_kA", "Fuse/device setting / kA", { span: 4 }), fChips("particulars.supply_conductor_csa", "Supply conductors csa (mm²)", ["16", "25", "35"], { span: 4, sm: 1, other: "kp" })) +
    `<div class="help" style="margin:4px 0 8px">If the main switch is an RCD:</div>` + row(fChips("particulars.ms_rcd_type", "RCD type", ["N/A", "AC", "A", "S"], { span: 3, sm: 1 }), fChips("particulars.ms_rcd_idn", "IΔn (mA)", ["N/A", "30", "100"], { span: 3, sm: 1 }), fKp("particulars.ms_rcd_delay", "Time delay", { unit: "ms", span: 3 }), fKp("particulars.ms_rcd_time", "Measured time", { unit: "ms", span: 3 })));
  case "boards": return renderBoards();
  case "circuit": return renderCircuit();
  case "insp": return renderInsp();
  case "obs": return renderObs();
  case "summary": { const codes = new Set(d.observations.map(o => String(o.code).toUpperCase())); const auto = codes.has("C1") || codes.has("C2") ? "UNSATISFACTORY" : "SATISFACTORY";
    return sec("E. Summary of the condition of the installation", `<div class="card"><div class="grow"><b style="color:${auto === "SATISFACTORY" ? "var(--ok)" : "var(--fail)"}">${auto}</b><small>Set automatically from the observation codes (C1/C2 = unsatisfactory; C3 and FI are advisory).</small></div></div>` +
      fChips("summary.overall", "Overall assessment", [["", "Automatic"], ["SATISFACTORY", "Satisfactory"], ["UNSATISFACTORY", "Unsatisfactory"]], { help: "Leave on Automatic unless you need to force Unsatisfactory." }) +
      fArea("summary.general_condition", "General condition of the installation (in terms of electrical safety)", { req: 1, phrases: ["Installation in good condition for its age.", "Installation in fair condition; improvements recommended – see Section K.", "Installation in poor condition; urgent remedial work required – see Section K."] })); }
  case "next": return sec("F. Recommendation for next inspection", row(fText("next_inspection.date", "Next inspection by (dd/mm/yyyy)", { req: 1, span: 6 }),
      `<div class="f s6"><label>Quick set from inspection date</label><div class="chips">${[1, 3, 5, 10].map(y => `<button class="chip" data-years="${y}">+${y} yr</button>`).join("")}</div></div>`) +
    fArea("next_inspection.reason", "For the following reasons", { req: 1, phrases: ["Rented domestic property – 5-year maximum interval (Private Rented Sector Regulations); subject to change of occupancy.", "Owner-occupied dwelling – 10-year maximum interval; subject to change of occupancy.", "Reduced interval due to the age and condition of the installation."] }));
  case "instr": return sec("Test instruments used (serial / asset numbers)", (S.job.data.cert_type === "MW" ? row(fText("instruments.multifunction", "Test instrument(s) / serial no.", { req: 1 })) :
    row(fText("instruments.multifunction", "Multi-functional", { span: 6 }), fText("instruments.continuity", "Continuity", { span: 6 })) + row(fText("instruments.insulation", "Insulation resistance", { span: 6 }), fText("instruments.efli", "Earth fault loop impedance", { span: 6 })) + row(fText("instruments.rcd", "RCD", { span: 6 }), fText("instruments.electrode", "Earth electrode resistance", { span: 6 }))) +
    `<div class="btns"><button class="btn" data-act="useKit">Use my test kit</button><button class="btn" data-act="saveKit">Remember as my test kit</button></div>`);
  case "decl": return sec("G. Declaration – inspected and tested by", engChips("inspector") + row(fText("inspector.name", "Name (capitals)", { req: 1, span: 4, caps: 1 }), fText("inspector.position", "Position", { req: 1, span: 4 }), fText("inspector.date", "Date", { req: 1, span: 4 })) + sigBox("inspector", "Inspector")) +
    sec("Report authorised for issue by", engChips("authoriser") + row(fText("authoriser.name", "Name (capitals)", { req: 1, span: 4, caps: 1 }), fText("authoriser.position", "Position", { req: 1, span: 4 }), fText("authoriser.date", "Date", { req: 1, span: 4 })) + sigBox("authoriser", "Authoriser")) +
    sec("H. Schedules and continuation sheets", row(fKp("section_h.continuation", "Continuation sheets", { span: 6 })));
  case "notes": return renderNotes();
  case "review": return renderReview();
  case "pat1": return addrList() + historyBox() + sec("1. Customer and site", row(fText("client.name", "Customer", { req: 1, list: "dlClient" })) + row(fArea("client.address", "Customer address", { req: 1, help: "Include postcode" })) +
    row(fText("client.contact", "Contact name", { span: 6 }), fText("client.email", "Email (for sending the certificate)", { span: 6, type: "email" })) + row(fText("client.phone", "Phone", { span: 6, type: "tel" })) +
    row(fText("installation.address", "Site address (where the appliances are)", { req: 1, span: 8, list: "dlAddr" }), fText("installation.postcode", "Postcode", { span: 4, caps: 1 })) + `<div class="btns"><button class="btn" data-act="clientFromInstall">Customer address = site address</button></div>`);
  case "pat2": { const P = PATRules, sm = P.suggestedMonths(d.pat), env = P.ENVIRONMENTS.find(e => e[0] === d.pat.environment);
    return sec("2. Test details", row(fDate("pat.date_test", "Date of test", { req: 1, span: 6 }), fDate("pat.next_test", "Next test date", { req: 1, span: 6, help: `Suggested ${sm} month${sm === 1 ? "" : "s"}${env ? " for “" + esc(env[1]) + "”" : ""} – you can change it.` })) +
      fChips("pat.environment", "Environment (sets the suggested next test date)", P.ENVIRONMENTS.map(e => [e[0], e[1]]), { sm: 1, help: env ? esc(env[3]) + ". The IET Code of Practice (5th ed.) leaves the interval to your risk assessment – these are HSE INDG236 / HSG107 starting points." : "" }) +
      fChips("pat.interval_months", "Re-test interval (months) – optional override", ["1", "3", "6", "12", "24", "48"], { sm: 1 }) + engChips("inspector")); }
  case "pat3": return sec("3. PAT tester used", row(fText("pat.tester.make", "Make of PAT tester", { req: 1, span: 6, ph: "e.g. TIS 600" }), fText("pat.tester.model", "Model", { req: 1, span: 6 })) +
    row(fText("pat.tester.serial", "Serial No.", { req: 1, span: 6 }), fText("pat.tester.calibrated", "Date calibrated", { req: 1, span: 6, ph: "e.g. Feb 2026" })) +
    `<div class="btns"><button class="btn" data-act="usePat">Use my remembered PAT tester</button></div><div class="help">Whatever you type here is remembered for the next PAT certificate. Annual calibration is usual – you'll get a warning if it is over 12 months old on the test date.</div>`);
  case "patitems": return renderPatItems();
  case "patdecl": return sec("5. Declaration", engChips("inspector") + row(fText("inspector.name", "Name (capitals)", { req: 1, span: 4, caps: 1 }), fText("inspector.position", "Position", { req: 1, span: 4 }), fText("inspector.date", "Date", { req: 1, span: 4 })) + sigBox("inspector", "Engineer"));
  case "mw1": return addrList() + historyBox() + sec("Part 1. Details of the minor works", row(fText("client.name", "Client name", { req: 1, span: 6, list: "dlClient" }), fText("minor_works.date_completed", "Date minor works completed", { req: 1, span: 6 })) +
    row(fArea("client.address", "Client address", { req: 1 })) + row(fText("client.email", "Client email", { span: 6, type: "email" }), fText("client.phone", "Client phone", { span: 6, type: "tel" })) +
    row(fText("installation.address", "Installation address", { req: 1, span: 8, list: "dlAddr" }), fText("installation.postcode", "Postcode", { span: 4, caps: 1 })) + `<div class="btns"><button class="btn" data-act="clientFromInstall">Client address = installation</button></div>` +
    fArea("minor_works.description", "Description of the minor works", { req: 1, help: "🎤 Dictate on the keyboard. A Minor Works certificate cannot cover a new circuit." }) +
    fArea("minor_works.departures", "Details of any departures from BS 7671 (120.3, 133.1.2, 133.1.3, 133.5)", { phrases: ["None"] }) + fArea("minor_works.permitted_exceptions", "Permitted exceptions (411.3.3) – attach risk assessment") +
    row(fYes("minor_works.risk_assessment_attached", "Risk assessment attached?", { span: 6 })) + fArea("minor_works.existing_installation_comments", "Comments on (including any defects observed in) the existing installation (644.1.2)"));
  case "mw2": return sec("Part 2. Presence and adequacy of earthing and bonding (132.16)", row(fChips("earthing.system", "System earthing arrangement", ["TN-C-S (PME)", "TN-S", "TT", "TN-C-S (PNB)"], { req: 1 })) +
    row(fKp("earthing.zdb", "Earth fault loop impedance at distribution board (Zdb)", { unit: "Ω", span: 6, req: 1, first: 1 }), fYes("earthing.earthing_conductor", "Earthing conductor present & adequate", { span: 6 })) +
    `<div class="f"><label>Main protective bonding conductor(s) to</label><div class="chips">${[["water", "Water"], ["gas", "Gas"], ["oil", "Oil"], ["steel", "Structural steel"]].map(([k, t]) => `<button class="chip ${V("earthing.bonding." + k) ? "on" : ""}" data-toggle="earthing.bonding.${k}">${t}</button>`).join("")}</div></div>` + row(fText("earthing.bonding.other", "Other (specify)")));
  case "mw3": { const c = d.circuit, hb = Rules.hints(c, { zdb: d.earthing.zdb });
    return sec("Part 3. Circuit details", row(fText("circuit.db_ref", "DB reference", { req: 1, span: 4 }), fText("circuit.db_location_type", "DB location & type", { req: 1, span: 8 })) + row(fText("circuit.no", "Circuit number", { span: 4 })) + circuitDetails("circuit.", c, hb, true)); }
  case "mw4": { const c = d.circuit, hb = Rules.hints(c, { zdb: d.earthing.zdb }); return sec("Part 4. Test results for the altered or extended circuit", circuitTests("circuit.", c, hb, true)); }
  case "partp": { const n = d.notifiable; return sec("Building Regulations Part P – notification", fYes("notifiable.is_notifiable", "Is this work notifiable? (new circuit, consumer unit, special location…)", { req: 1 }) +
    (n.is_notifiable ? `<div class="card" style="border-color:var(--fail)"><div class="grow"><b style="color:var(--fail)">Building Notice needed</b><small>AM Electrical is not in a competent person scheme, so notifiable work needs a Building Notice to Cornwall Council Building Control before work starts.</small></div></div>` +
      row(fText("notifiable.building_notice_ref", "Building Notice reference", { req: 1, span: 6 }), fText("notifiable.building_notice_date", "Date given", { span: 6 })) : "")); }
  case "mwdecl": return sec("Part 5. Declaration", engChips("inspector") + row(fText("inspector.name", "Name (capitals)", { req: 1, span: 4, caps: 1 }), fText("inspector.position", "Position", { req: 1, span: 4 }), fText("inspector.date", "Date", { req: 1, span: 4 })) + sigBox("inspector", "Installer / inspector"));
  } return ""; }

/* ---------------- boards & schedule ---------------- */
function renderBoards() { const d = S.job.data; let bi = S.job.ui.bi || 0; if (bi >= d.boards.length) bi = S.job.ui.bi = 0;
  const tabs = `<div class="tabs">${d.boards.map((b, i) => `<button class="chip ${i === bi ? "on" : ""}" data-board="${i}">${esc(b.ref || "DB" + (i + 1))}</button>`).join("")}<button class="chip" data-act="addBoard">+ Add board</button></div>`;
  if (!d.boards.length) return tabs + `<div class="empty">No boards yet.</div>`;
  const b = d.boards[bi], P = `boards.${bi}.`, bz = boardFor(bi);
  const det = sec(`Distribution board ${b.ref || ""} details`, row(fText(P + "ref", "DB reference", { req: 1, span: 3 }), fText(P + "location", "Location", { req: 1, span: 5 }), fText(P + "supplied_from", "Supplied from", { span: 4 })) +
    row(fChips(P + "dist_ocpd_bs", "Distribution circuit OCPD BS (EN)", ["BS 88-3", "BS 88-2", "BS 1361", "BS EN 60898", "BS EN 60947-2", "N/A"], { span: 6, sm: 1, other: "text" }), fChips(P + "dist_ocpd_type", "Type", ["Fuse", "B", "C", "N/A"], { span: 3, sm: 1, other: "text" }), fChips(P + "dist_ocpd_rating", "Rating (A)", ["60", "80", "100", "N/A"], { span: 3, sm: 1, other: "kp" })) +
    row(fKp(P + "zdb", "Zdb at this board", { unit: "Ω", span: 6, req: 1, hint: bi === 0 ? d.supply.ze : "", help: bi === 0 ? "Blank = Ze carried over (origin board)" : "" }), fKp(P + "ipf", "Ipf at this board", { unit: "kA", span: 6, req: 1, hint: bi === 0 ? d.supply.ipf : "" })) +
    row(fChips(P + "spd_types", "SPD type(s)", ["T1", "T2", "T3"], { multi: 1, span: 4, sm: 1 }), fChips(P + "spd_ok", "SPD status indicator OK", ["✓", "X", "N/A"], { span: 4, sm: 1 }), fText(P + "spd_not_fitted_reason", "If no SPD: reason / risk assessment (443.4)", { span: 4 })) +
    row(fText(P + "afdd", "AFDDs fitted? (which circuits)", { span: 6, ph: "e.g. None / all RCBO-AFDD" }), fText(P + "afdd_not_fitted_reason", "If not fitted: reason (421.1.7)", { span: 6 })) +
    row(fChips(P + "rcd_bs", "Board RCD BS (EN)", ["N/A", "BS EN 61008", "BS EN 62423"], { span: 4, sm: 1, other: "text" }), fChips(P + "rcd_type", "Type", ["N/A", "AC", "A", "S"], { span: 3, sm: 1 }), fChips(P + "rcd_idn", "IΔn (mA)", ["N/A", "30", "100"], { span: 3, sm: 1 }), fChips(P + "rcd_rating", "Rating (A)", ["N/A", "63", "80", "100"], { span: 2, sm: 1, other: "kp" })) +
    row(fYes(P + "polarity_confirmed", "Correct polarity confirmed", { span: 6 }), fYes(P + "phase_sequence", "Phase sequence confirmed (3-phase)", { span: 6 })) +
    `<details><summary style="font-weight:700;padding:8px 0">Board defaults for new circuits</summary>` +
    row(fChips(P + "defaults.ocpd_bs", "Device BS", OCPD_BS.slice(0, 3), { span: 6, sm: 1 }), fChips(P + "defaults.ocpd_kA", "kA", ["6", "10"], { span: 3, sm: 1 }), fChips(P + "defaults.ref_method", "Ref method", ["A", "C", "100", "101", "102", "103"], { span: 3, sm: 1 })) +
    row(fChips(P + "defaults.rcd_bs", "RCD BS", [["N/A", "None"], ["BS EN 61009", "61009"], ["BS EN 61008", "61008"]], { span: 4, sm: 1 }), fChips(P + "defaults.rcd_type", "RCD type", ["AC", "A", "F"], { span: 4, sm: 1 }), fChips(P + "defaults.rcd_idn", "IΔn", ["30", "100", "N/A"], { span: 4, sm: 1 })) + `</details>` +
    `<div class="btns"><button class="btn" data-act="dupBoard">Duplicate board</button><button class="btn" data-act="delBoard">Delete board</button><button class="btn" data-act="photo" data-link="board:${bi}">📷 Photo of board</button></div>` + boardPhotos(bi));
  const ec = Rules.effective(b);
  const rows = ec.map((c, ci) => { const hb = Rules.hints(c, bz); const st = circuitStatus(bi, ci); const z = !E(c.zs) ? c.zs : hb.zs ? hb.zs + "c" : "";
    return `<tr data-circ="${ci}" class="${S.sel.has(ci) ? "sel" : ""}">${S.selMode ? `<td style="font-size:22px">${S.sel.has(ci) ? "☑" : "☐"}</td>` : ""}<td><span class="st ${st}">${ST_ICON[st]}</span></td><td><b>${esc(c.no)}</b></td><td class="l">${esc(c.description || "—")}</td>
      <td>${esc(c.ocpd_type || "")}${esc(c.ocpd_rating || "")}</td><td>${esc(c.live_csa || "")}/${esc(c.cpc_csa || "")}</td><td class="auto">${esc(E(c.max_zs) ? hb.max_zs || "" : c.max_zs)}</td>
      <td>${esc(E(c.r1r2) ? (hb.r1r2 ? hb.r1r2 : "") : c.r1r2)}</td><td>${esc(c.ir_le || "")}</td><td class="${hb.zs_status || ""}">${esc(z)}</td><td>${esc(c.rcd_ms || "")}</td></tr>`; }).join("");
  const sched = sec(`Circuit schedule – ${b.ref || ""}`, `<div class="scroll-x"><table class="grid"><tr>${S.selMode ? "<th>Sel</th>" : ""}<th></th><th>No</th><th>Description</th><th>Device</th><th>csa</th><th>Max Zs</th><th>R1+R2</th><th>IR L-E</th><th>Zs</th><th>RCD ms</th></tr>${rows || `<tr><td colspan="11" class="empty">Add the first circuit below</td></tr>`}</table></div>
    <div class="f" style="margin-top:12px"><label>Add circuit (one tap)</label><div class="chips">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="chip" data-addc="${k}">+ ${t.label}</button>`).join("")}<button class="chip" data-addc="">+ Blank</button></div></div>
    <div class="btns">${S.selMode ? `<button class="btn pri" data-act="applySel" ${S.sel.size ? "" : "disabled"}>Apply a value to ${S.sel.size} selected</button><button class="btn" data-act="selAll">Select all</button><button class="btn" data-act="selDone">Cancel</button>` : `<button class="btn" data-act="selMode">☑ Select circuits to fill the same value</button>`}</div>
    <div class="help">Zs: <span class="pill" style="background:var(--okbg)">≤80% of max</span> <span class="pill" style="background:var(--warnbg)">80–100%</span> <span class="pill" style="background:var(--failbg)">over max</span> · blue = automatic · “c” = calculated Zdb + R1+R2</div>`);
  return tabs + det + sched; }
function renderCircuit() { const d = S.job.data, bi = S.job.ui.bi || 0, b = d.boards[bi]; let ci = S.job.ui.ci || 0; if (!b || !b.circuits.length) { S.job.ui.sec = "boards"; return renderBoards(); } if (ci >= b.circuits.length) ci = S.job.ui.ci = b.circuits.length - 1;
  const c = b.circuits[ci], ec = Rules.effective(b)[ci], hb = Rules.hints(ec, boardFor(bi)), P = `boards.${bi}.circuits.${ci}.`;
  return `<div class="circhead"><button class="btn navb" data-act="prevC" ${ci ? "" : "disabled"}>◀</button><div class="c">${esc(b.ref)} · Circuit ${esc(ec.no)} <small style="font-weight:500">(${ci + 1} of ${b.circuits.length})</small><br><small style="font-weight:500">${esc(c.description || "")}</small></div><button class="btn navb" data-act="nextC" ${ci < b.circuits.length - 1 ? "" : "disabled"}>▶</button></div>
  <div class="btns"><button class="btn" data-act="toBoard">☰ Board schedule</button><button class="btn" data-act="dupC">Duplicate</button><button class="btn" data-act="addCAfter">+ New after</button><button class="btn" data-act="delC">Delete</button></div>
  ${sec("Test results (in test order)", circuitTests(P, c, hb, false))}${sec("Circuit details", row(fText(P + "no", "Circuit number", { span: 4, ph: String(ci + 1) })) + circuitDetails(P, c, hb, false))}
  <div class="help" style="text-align:center">Swipe left / right to change circuit · hold any reading to copy it from the circuit above</div>`; }

/* ---------------- schedule of inspection ---------------- */
function renderInsp() { const items = LIB.inspection; const sch = S.job.data.inspection; let h = `<div class="btns"><button class="btn" data-act="inspAllOk">✓ Mark all unmarked items ✓</button></div><div class="scroll-x"><table class="grid ins">`;
  items.forEach(it => { if (it.kind === "section") h += `<tr class="secr"><td colspan="2">${esc(it.no)} ${esc(it.text)}</td><td><button class="chip sm" data-inspsec="${esc(it.no)}" style="background:#fff;color:#000">All ✓</button></td></tr>`;
    else if (it.kind === "note") h += `<tr><td class="no">${esc(it.no)}</td><td class="l" colspan="2"><small>${esc(it.text)}</small></td></tr>`;
    else { const v = sch[it.no] || ""; const opts = /^1\.1[a-f]$/.test(it.no) ? ["✓", "X", "N/A", "LIM"] : it.no === "1.1y" ? ["✓", "X", "N/A"] : ["✓", "N/A", "LIM", "C1", "C2", "C3", "FI", "N/V"];
      h += `<tr data-p="inspection.${esc(it.no)}"><td class="no">${esc(it.no)}</td><td class="l">${esc(it.text)}</td><td style="min-width:300px"><div class="chips">${opts.map(o => `<button class="chip sm ${v === o ? "on" : ""}" data-insp="${esc(it.no)}" data-v="${o}">${o}</button>`).join("")}</div></td></tr>`; } });
  return sec("Condition report schedule of inspection", h + `</table></div>`); }

/* ---------------- observations ---------------- */
const KEYREG = [[/rcd|residual|30 ?ma/i, "411.3.3", "Additional protection by 30 mA RCD"], [/bond/i, "544.1", "Main protective bonding"], [/spd|surge/i, "443.4", "Surge protection"], [/afdd|arc fault/i, "421.1.7", "AFDD recommendation"],
  [/label|notice/i, "514.12.2", "Notices / labels"], [/\bip\s?\d|enclosure|cover|blanking|grommet/i, "416.2", "Enclosures / barriers"], [/bath|shower/i, "701.411.3.3", "Bathroom RCD"], [/earth(ing)? conductor|met\b/i, "542.3", "Earthing conductor"],
  [/polarity/i, "643.6", "Polarity"], [/insulation/i, "643.3", "Insulation resistance"], [/zs|loop|disconnect/i, "411.4.4", "Disconnection time"], [/combustible|plastic consumer|non.?combustible/i, "421.1.201", "Non-combustible CU (dwellings)"],
  [/support|clip|fall/i, "521.10.202", "Wiring support in escape routes"], [/socket|accessor|damaged/i, "651.2", "Damaged accessories"]];
function suggestRegs(text) { const t = String(text || "").toLowerCase(); if (t.length < 4) return []; const words = t.split(/\W+/).filter(w => w.length > 3);
  const lib = allObs().map(o => { const ow = (o.text + " " + o.cat).toLowerCase(); let s = 0; words.forEach(w => { if (ow.includes(w)) s++; }); return { s, o }; }).filter(x => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, 3).map(x => ({ ref: x.o.ref, code: x.o.code, why: x.o.text }));
  const kw = KEYREG.filter(k => k[0].test(t)).map(k => ({ ref: k[1], why: k[2] }));
  const seen = new Set(); return [...kw, ...lib].filter(x => !seen.has(x.ref) && seen.add(x.ref)).slice(0, 5); }
const allObs = () => LIB.observations.concat(SET.customObs || []);
function renderObs() { const obs = S.job.data.observations;
  let h = obs.map((o, i) => `<div class="sec"><h2><span class="sp">Item ${i + 1}</span><button class="tbtn" data-obsdel="${i}">Delete</button></h2><div class="bd">
    ${row(fChips(`observations.${i}.code`, "Classification code", [["C1", "C1 Danger present"], ["C2", "C2 Potentially dangerous"], ["C3", "C3 Improvement recommended"], ["FI", "FI Further investigation"]], { span: 12 }))}
    ${row(fText(`observations.${i}.ref`, "Regulation / schedule ref", { span: 12, ph: "e.g. 411.3.3; Sch 5.12" }))}
    ${fArea(`observations.${i}.text`, "Observation", { sugg: 1 })}
    <div class="btns"><button class="btn" data-act="photo" data-link="obs:${i}">📷 Photo</button><button class="btn" data-obssave="${i}">☆ Save to my observations</button></div>${obsPhotos(i)}</div></div>`).join("");
  return `<div class="btns"><button class="btn pri big" data-act="obsLib">📚 Add from observation library</button><button class="btn big" data-act="obsBlank">+ Write new</button></div>` + (h || `<div class="empty">No observations – the report will state no remedial action is required.</div>`); }
function libSheet() { let q = "", code = "", cat = "";
  const cats = [...new Set(allObs().map(o => o.cat))];
  const draw = () => { const list = allObs().filter(o => (!code || o.code === code) && (!cat || o.cat === cat) && (!q || (o.text + " " + o.ref + " " + o.cat).toLowerCase().includes(q.toLowerCase())));
    $("#libList").innerHTML = list.map(o => `<div class="o"><span class="code ${o.code}">${o.code}</span><div style="flex:1"><div>${esc(o.text)}</div><small class="auto">${esc(o.ref)} · ${esc(o.cat)}${o.custom ? " · mine" : ""}</small></div><button class="btn" data-libadd="${esc(o.id)}">Add</button></div>`).join("") || `<div class="empty">No matches</div>`; };
  sheet(`<h3><span>Observation library (${allObs().length})</span><button class="btn" data-close>Close</button></h3><input id="libQ" placeholder="Search – e.g. bonding, RCD, label, 411.3.3" autocomplete="off">
    <div class="chips" style="margin:10px 0">${["", "C1", "C2", "C3", "FI"].map(c => `<button class="chip sm ${c === code ? "on" : ""}" data-libcode="${c}">${c || "All codes"}</button>`).join("")}</div>
    <div class="chips" style="margin-bottom:10px">${["", ...cats].map(c => `<button class="chip sm" data-libcat="${esc(c)}">${esc(c || "All categories")}</button>`).join("")}</div><div class="lib" id="libList"></div>`, el => {
    $("#libQ", el).addEventListener("input", e => { q = e.target.value; draw(); });
    el.addEventListener("click", e => { const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.libcode !== undefined) { code = t.dataset.libcode; $$("[data-libcode]", el).forEach(b => b.classList.toggle("on", b === t)); draw(); }
      if (t.dataset.libcat !== undefined) { cat = t.dataset.libcat; $$("[data-libcat]", el).forEach(b => b.classList.toggle("on", b === t)); draw(); }
      if (t.dataset.libadd) { const o = allObs().find(x => x.id === t.dataset.libadd); pushUndo("obs"); S.job.data.observations.push({ item: String(S.job.data.observations.length + 1), code: o.code, ref: o.ref, library_id: o.id, text: o.text }); S.dirty = true; closeSheet(); runChecks(); render(); toast("Observation added – check the code and wording"); } }); draw(); }); }

/* ---------------- photos, notes ---------------- */
function photosFor(link) { return (S.job.photo_meta || []).filter(p => p.link === link); }
function thumbs(list) { return list.length ? `<div class="photos">${list.map(p => `<div class="p"><img data-photo="${p.id}" alt=""><small>${esc(p.caption || "")}</small><button class="chip sm" data-markup="${p.id}">✏️ Mark up</button> <button class="chip sm" data-pdel="${p.id}">🗑</button></div>`).join("")}</div>` : ""; }
const boardPhotos = bi => thumbs(photosFor("board:" + bi)), obsPhotos = i => thumbs(photosFor("obs:" + i));
function renderNotes() { return sec("Private notes – never printed or sent", `<div class="f"><textarea data-priv="1" placeholder="Gate code, where the board is, key safe, parking…">${esc(S.job.private_notes || "")}</textarea><div class="help">Stays on this iPad only.</div></div>`) +
  sec("Photos", `<div class="btns"><button class="btn pri" data-act="photo" data-link="general">📷 Add photo</button><button class="btn" data-act="sharePhotos">✉️ Email / share photos</button></div>${thumbs(S.job.photo_meta || [])}<div class="help">Photos are compressed and kept on the iPad. Link them to a board or observation from those screens. Use “Email / share photos” to send them to the office.</div>`); }
async function loadThumbs() { for (const img of $$("img[data-photo]")) { const p = await Store.get("photos", img.dataset.photo); if (p) img.src = URL.createObjectURL(p.blob); } }
function compress(file) { return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const m = 1600, s = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => res(b), "image/jpeg", 0.72); URL.revokeObjectURL(img.src); }; img.onerror = rej; img.src = URL.createObjectURL(file); }); }
function takePhoto(link) { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.capture = "environment";
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const blob = await compress(f); const id = uid(); await Store.put("photos", id, { id, job: S.job.id, blob });
    const caption = link.startsWith("board:") ? "Board " + (S.job.data.boards[+link.split(":")[1]] || {}).ref : link.startsWith("obs:") ? "Observation " + (+link.split(":")[1] + 1) : "General";
    (S.job.photo_meta = S.job.photo_meta || []).push({ id, link, caption, taken: new Date().toISOString() }); S.dirty = true; await saveJob(); render(); toast("Photo saved (" + Math.round(blob.size / 1024) + " KB)"); }; inp.click(); }
async function markup(id) { const p = await Store.get("photos", id); const url = URL.createObjectURL(p.blob);
  sheet(`<h3><span>Mark up photo</span><button class="btn" data-mk="undo">Undo</button><button class="btn pri" data-mk="save">Save</button><button class="btn" data-close>Cancel</button></h3><canvas id="mkc" style="width:100%;touch-action:none;background:#000;border-radius:8px"></canvas><div class="help">Draw with your finger – red pen.</div>`, el => {
    const cv = $("#mkc", el), ctx = cv.getContext("2d"), img = new Image(); let strokes = [], cur = null;
    img.onload = () => { cv.width = img.width; cv.height = img.height; redraw(); }; img.src = url;
    const redraw = () => { ctx.drawImage(img, 0, 0); ctx.strokeStyle = "#ff1a1a"; ctx.lineWidth = Math.max(6, img.width / 180); ctx.lineCap = ctx.lineJoin = "round"; strokes.forEach(s => { ctx.beginPath(); s.forEach((pt, i) => i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])); ctx.stroke(); }); };
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.onpointerdown = e => { cur = [pos(e)]; strokes.push(cur); }; cv.onpointermove = e => { if (cur) { cur.push(pos(e)); redraw(); } }; cv.onpointerup = () => cur = null;
    el.addEventListener("click", e => { const m = e.target.dataset.mk; if (m === "undo") { strokes.pop(); redraw(); } if (m === "save") cv.toBlob(async b => { await Store.put("photos", id, { id, job: S.job.id, blob: b }); closeSheet(); render(); toast("Mark-up saved"); }, "image/jpeg", 0.8); }); }); }
async function sharePhotos() { const metas = S.job.photo_meta || []; if (!metas.length) return toast("No photos on this certificate");
  const files = []; for (const m of metas) { const p = await Store.get("photos", m.id); if (p) files.push(new File([p.blob], `${(m.caption || "photo").replace(/\W+/g, "_")}_${m.id}.jpg`, { type: "image/jpeg" })); }
  const title = `Photos – ${S.job.data.cert_type} – ${S.job.data.installation.address || ""}`;
  if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title, text: title + " (send to amelectricalswltd@outlook.com)" }); } catch (e) {} }
  else { files.forEach(f => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }); toast("Photos downloaded"); } }
function sigSheet(name) { sheet(`<h3><span>Signature – ${esc(name)}</span><button class="btn" data-sg="clear">Clear</button><button class="btn pri" data-sg="save">Save</button><button class="btn" data-close>Cancel</button></h3><canvas class="sig" id="sigc"></canvas><div class="help">Stored on this iPad only.</div>`, el => {
  const cv = $("#sigc", el); const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2; const ctx = cv.getContext("2d"); ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.strokeStyle = "#0a2a8a"; let on = false;
  const pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * 2, (e.clientY - b.top) * 2]; };
  cv.onpointerdown = e => { on = true; ctx.beginPath(); ctx.moveTo(...pos(e)); }; cv.onpointermove = e => { if (on) { ctx.lineTo(...pos(e)); ctx.stroke(); } }; cv.onpointerup = () => on = false;
  el.addEventListener("click", e => { const m = e.target.dataset.sg; if (m === "clear") ctx.clearRect(0, 0, cv.width, cv.height); if (m === "save") { SET.sigs[name] = cv.toDataURL("image/png"); saveSet(); closeSheet(); render(); toast("Signature saved on this iPad"); } }); }); }
function applySheet() { const fields = [["r1r2", "(R1+R2)"], ["r2", "R2"], ["ir_v", "IR test voltage"], ["ir_ll", "IR Live–Live"], ["ir_le", "IR Live–Earth"], ["polarity", "Polarity"], ["zs", "Zs"], ["rcd_ms", "RCD time"], ["rcd_button", "RCD test button"], ["afdd_button", "AFDD button"],
  ["ring_r1", "r1"], ["ring_rn", "rn"], ["ring_r2", "r2"], ["wiring_type", "Wiring type"], ["ref_method", "Ref method"], ["ocpd_bs", "Device BS"], ["ocpd_kA", "kA"], ["rcd_bs", "RCD BS"], ["rcd_type", "RCD type"], ["rcd_idn", "IΔn"], ["live_csa", "Live csa"], ["cpc_csa", "cpc csa"], ["remarks", "Remarks"]];
  sheet(`<h3><span>Apply one value to ${S.sel.size} circuit(s)</span><button class="btn" data-close>Cancel</button></h3><div class="f"><label>Field</label><select id="apF">${fields.map(f => `<option value="${f[0]}">${f[1]}</option>`).join("")}</select></div>
  <div class="f" style="margin-top:10px"><label>Value</label><input id="apV" inputmode="decimal" placeholder="e.g. 0.07"></div><div class="chips" style="margin:10px 0">${["✓", "N/A", ">999", ">200", "LIM", "500", "A", "C"].map(v => `<button class="chip" data-apq="${v}">${v}</button>`).join("")}</div>
  <button class="btn pri big wide" id="apGo">Apply to selected circuits</button>`, el => { el.addEventListener("click", e => { const q = e.target.dataset.apq; if (q) $("#apV", el).value = q;
    if (e.target.id === "apGo") { const k = $("#apF", el).value, v = $("#apV", el).value.trim(); const bi = S.job.ui.bi || 0; pushUndo("apply" + Date.now()); S.sel.forEach(ci => setP(S.job.data, `boards.${bi}.circuits.${ci}.${k}`, v)); S.dirty = true; S.selMode = false; S.sel.clear(); closeSheet(); runChecks(); render(); toast(`Applied “${esc(v)}” – undo available`); } }); }); }
function sheet(html, init) { closeSheet(); kpClose(); const s = document.createElement("div"); s.className = "sheet"; s.id = "sheet"; s.innerHTML = `<div class="in">${html}</div>`; document.body.appendChild(s);
  s.addEventListener("click", e => { if (e.target === s || e.target.hasAttribute("data-close")) closeSheet(); }); if (init) init(s); }
function closeSheet() { const s = $("#sheet"); if (s) s.remove(); }

/* ---------------- review & submit ---------------- */
function counts() { const c = { FAIL: 0, WARN: 0, BLANK: 0 }; S.issues.forEach(i => c[i.lvl] = (c[i.lvl] || 0) + 1); return c; }
function renderReview() { runChecks(); const c = counts(); const job = S.job; const secs = SECS[job.data.cert_type];
  const grp = {}; S.issues.forEach(i => (grp[i.sec] = grp[i.sec] || []).push(i));
  const list = secs.filter(s => grp[s[0]]).map(s => `<div class="sec"><h2><span class="sp">${esc(s[1])}</span></h2><div class="issues">${grp[s[0]].map(i => `<div class="it" data-goto="${i.sec}" data-f="${esc(i.field || "")}"><span class="lv ${i.lvl}">${i.lvl === "BLANK" ? "MISSING" : i.lvl}</span><div><b>${esc(i.where)}</b><br>${esc(i.msg)}</div></div>`).join("")}</div></div>`).join("");
  const st = job.status === "submitted" ? `<div class="card" style="border-color:var(--ok)"><div class="grow"><b style="color:var(--ok)">Submitted ${job.submittedAt ? new Date(job.submittedAt).toLocaleString("en-GB") : ""}</b><small>Sent to the office for Tom's review. Editing it now makes it a draft again – submit again to send the update.</small></div></div>` :
    job.status === "queued" ? `<div class="card" style="border-color:#e0a100"><div class="grow"><b>Waiting for signal</b><small>Queued in the Outbox – it sends automatically when the iPad is back online.</small></div><button class="btn" data-act="flush">Try now</button></div>` : "";
  return st + sec("Ready to submit?", `<div class="row"><div class="f s4"><div class="card"><span class="st ${c.BLANK ? "miss" : "ok"}">${c.BLANK ? "✕" : "✓"}</span><div class="grow"><b>${c.BLANK}</b><small>Missing (must fill)</small></div></div></div>
    <div class="f s4"><div class="card"><span class="st ${c.FAIL ? "miss" : "ok"}">${c.FAIL ? "✕" : "✓"}</span><div class="grow"><b>${c.FAIL}</b><small>Fails (explain to submit)</small></div></div></div>
    <div class="f s4"><div class="card"><span class="st ${c.WARN ? "warn" : "ok"}">${c.WARN ? "!" : "✓"}</span><div class="grow"><b>${c.WARN}</b><small>Warnings (check)</small></div></div></div></div>
    <div class="btns"><button class="btn big" data-act="preview">👁 Preview certificate</button><button class="btn pri big" data-act="submit">📤 Submit to office for Tom's review</button></div>
    <div class="btns"><button class="btn" data-act="shareJSON">Share data file (.json)</button><button class="btn" data-act="sharePhotos">✉️ Email / share photos</button></div>
    <div class="help">Submitting sends the certificate data to amelectricalswltd@outlook.com. Nothing is issued until Tom has checked and approved it. Photos and private notes stay on this iPad. Tap any item below to go straight to it.</div>`) +
    (list || `<div class="empty">✓ No problems found – ready to submit.</div>`); }
function exportJSON(job, extra) { const strip = o => { if (Array.isArray(o)) return o.map(strip); if (o && typeof o === "object") { const r = {}; Object.keys(o).forEach(k => { if (!k.startsWith("_") && k !== "ui" && k !== "private_notes") r[k] = strip(o[k]); }); return r; } return o; };
  const d = strip(clone(job.data)); d.schema_version = "1.0"; d.app_version = VERSION; d.app_job_id = job.id; d.submitted_at = new Date().toISOString(); d.submitted_by = me().name;
  d.photos = []; d.photo_count = (job.photo_meta || []).length; if (d.cert_type === "EICR") d.observations.forEach((o, i) => o.item = String(i + 1));
  return Object.assign(d, extra || {}); }
function b64(s) { const bytes = new TextEncoder().encode(s); let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin).replace(/(.{76})/g, "$1\n"); }
function payload(job, extra) { const d = exportJSON(job, extra); const c = counts(); const addr = [d.installation.address, d.installation.postcode].filter(Boolean).join(", ") || "(no address)";
  const type = TYPE_NAME[d.cert_type];
  const subject = (SET.testMode ? "TEST – " : "") + `New certificate for review - ${type} - ${addr}`;
  const summary = [SET.testMode ? "*** TEST SUBMISSION – NOT A REAL CERTIFICATE ***" : "", `Certificate: ${type}`, `Address: ${addr}`, `Client: ${(d.client || {}).name || ""}`, `Engineer: ${(d.inspector || {}).name || ""}`,
    d.cert_type === "PAT" ? (() => { const pc = PATRules.counts(d); return `Appliances: ${pc.total} · Pass ${pc.pass} · Fail ${pc.fail} · Date of test ${d.pat.date_test || ""} · Next test ${d.pat.next_test || ""} · Tester ${(d.pat.tester || {}).make || ""} ${(d.pat.tester || {}).model || ""}`; })() : d.cert_type === "EICR" ? `Overall: ${d.summary.overall || "auto"} · Observations: ${d.observations.map(o => o.code).join(", ") || "none"} · Boards: ${d.boards.length} · Circuits: ${d.boards.reduce((a, b) => a + b.circuits.length, 0)}` : `Work: ${(d.minor_works.description || "").slice(0, 200)}`,
    `Checks at submit: ${c.FAIL} fail, ${c.WARN} warning, ${c.BLANK} missing`, extra && extra.engineer_override ? `Engineer explanation for fails: ${extra.engineer_override}` : "", `Photos on iPad: ${d.photo_count}`,
    "", "To process on the office box: certgen ingest reads the block below. Do not edit it.", "-----BEGIN AMCERT-----", b64(JSON.stringify(d)), "-----END AMCERT-----"].filter(x => x !== "").join("\n");
  return { access_key: W3F_KEY, subject, from_name: "AM Certs iPad", name: d.submitted_by, message: summary, botcheck: false }; }
async function getOutbox() { return (await Store.get("kv", "outbox")) || []; }
async function flushOutbox() { const ob = await getOutbox(); if (!ob.length || !navigator.onLine || S.flushing) return; S.flushing = true; let sent = 0;
  for (const it of ob.slice()) { try { const r = await fetch("https://api.web3forms.com/submit", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(it.payload) });
      const j = await r.json().catch(() => ({})); if (!r.ok || j.success === false) throw new Error(j.message || r.status);
      const job = await Store.get("jobs", it.jobId); if (job) { job.status = "submitted"; job.submittedAt = Date.now(); job.history = (job.history || []).concat([{ at: Date.now(), ev: "submitted" }]); await Store.put("jobs", job.id, job); if (S.job && S.job.id === job.id) S.job = job; rememberClient(job); }
      ob.splice(ob.indexOf(it), 1); await Store.put("kv", "outbox", ob); sent++; }
    catch (e) { it.tries = (it.tries || 0) + 1; it.err = String(e.message || e); await Store.put("kv", "outbox", ob); } }
  S.flushing = false; if (sent) { toast(`✓ ${sent} certificate(s) sent to the office`, 3500); render(); } }
window.addEventListener("online", flushOutbox); setInterval(flushOutbox, 60000);
async function submit() { await saveJob(); runChecks(); const c = counts();
  if (c.BLANK) { const bl = S.issues.filter(i => i.lvl === "BLANK"); return sheet(`<h3><span>Can't submit yet – ${bl.length} missing</span><button class="btn" data-close>OK</button></h3><div class="issues">${bl.map(i => `<div class="it" data-goto="${i.sec}" data-f="${esc(i.field || "")}"><span class="lv BLANK">MISSING</span><div><b>${esc(i.where)}</b><br>${esc(i.msg)}</div></div>`).join("")}</div><div class="help">Use N/A, LIM or N/V where a test or item genuinely doesn't apply.</div>`); }
  const fails = S.issues.filter(i => i.lvl === "FAIL");
  sheet(`<h3><span>Send to the office for review</span><button class="btn" data-close>Cancel</button></h3>
    <div class="card"><div class="grow"><b>${esc(TYPE_NAME[S.job.data.cert_type])} – ${esc(S.job.data.installation.address || "")}</b><small>${c.WARN} warning(s)${fails.length ? ` · <b style="display:inline;font-size:inherit;color:var(--fail)">${fails.length} fail(s)</b>` : ""}. Tom checks and approves before anything is issued.</small></div></div>
    ${fails.length ? `<div class="issues">${fails.map(i => `<div class="it"><span class="lv FAIL">FAIL</span><div><b>${esc(i.where)}</b><br>${esc(i.msg)}</div></div>`).join("")}</div><div class="f" style="margin-top:10px"><label>Explain the fail(s) for Tom <span class="req">*</span></label><textarea id="ovr" placeholder="e.g. Zs over on circuit 4 – recorded as C2 in Section K"></textarea></div>` : ""}
    ${SET.testMode ? `<div class="help" style="color:var(--fail);font-weight:700">Test mode is ON – this will be labelled TEST.</div>` : ""}
    <button class="btn pri big wide" id="goSend" style="margin-top:12px">📤 Send now${navigator.onLine ? "" : " (queues until signal)"}</button>`, el => {
    $("#goSend", el).onclick = async () => { let extra = {}; if (fails.length) { const t = $("#ovr", el).value.trim(); if (t.length < 5) return toast("Please explain the fail(s) first"); extra.engineer_override = t; }
      const p = payload(S.job, extra); const ob = await getOutbox(); const ex = ob.findIndex(o => o.jobId === S.job.id); const it = { id: uid(), jobId: S.job.id, payload: p, queued: Date.now() };
      if (ex >= 0) ob[ex] = it; else ob.push(it); await Store.put("kv", "outbox", ob); S.job.status = "queued"; await saveJob(); closeSheet();
      toast(navigator.onLine ? "Sending…" : "No signal – saved to the Outbox. It will send automatically.", 3500); await flushOutbox(); render(); }; }); }
async function shareJSON() { const d = exportJSON(S.job); const name = `${(d.installation.address || "certificate").replace(/\W+/g, "_").slice(0, 40)}_${d.cert_type}.json`; const f = new File([JSON.stringify(d, null, 2)], name, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); } catch (e) {} } else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = name; a.click(); } }
function showPreview() { const html = Preview.html(exportJSON(S.job), { sigs: SET.sigs }); const o = document.createElement("div"); o.className = "prev"; o.id = "prev";
  o.innerHTML = `<div class="pb"><button class="btn" data-pv="close">✕ Close preview</button><span style="flex:1;color:#fff;align-self:center">Preview – draft, not issued. Blue = calculated by the office generator.</span><button class="btn" data-pv="print">Print</button></div><iframe id="pvf"></iframe>`;
  document.body.appendChild(o); kpClose(); $("#pvf").srcdoc = html; o.addEventListener("click", e => { const a = e.target.dataset.pv; if (a === "close") o.remove(); if (a === "print") $("#pvf").contentWindow.print(); }); }

/* ---------------- client / property memory ---------------- */
function normAddr(a) { return String(a || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
let rcT; function rememberClient(job) { clearTimeout(rcT); rcT = setTimeout(async () => { const d = job.data, key = normAddr(d.installation.address); if (!key || key.length < 6) return;
  S.clients = S.clients || []; let c = S.clients.find(x => x.key === key); if (!c) { c = { key, history: [] }; S.clients.push(c); }
  c.installation = pick(d.installation, ["address", "postcode", "occupier", "premises", "tenure"]); if (d.client && d.client.name) c.client = clone(d.client);
  const h = { id: job.id, type: d.cert_type, date: (d.inspector || {}).date || "", status: job.status, next: (d.next_inspection || {}).date || "" }; const i = c.history.findIndex(x => x.id === job.id); if (i >= 0) c.history[i] = h; else c.history.push(h);
  await Store.put("clients", key, c); }, 400); }
const READINGS = ["ring_r1", "ring_rn", "ring_r2", "r1r2", "r2", "ir_ll", "ir_le", "polarity", "zs", "rcd_ms", "rcd_button", "afdd_button", "rcd_5x_ms", "max_zs"];
function clearReadings(boards) { return clone(boards).map(b => { b.zdb = ""; b.ipf = ""; b.circuits.forEach(c => { READINGS.forEach(k => { if (k.startsWith("ring_") && c[k] === "N/A") return; if (k === "r2" && c[k] === "N/A") return; delete c[k]; }); }); return b; }); }

/* ---------------- home, settings, tables, library ---------------- */
function topBar(title, sub, right, back) { return `<div class="top">${back ? `<button class="tbtn" data-act="home">◀ Jobs</button>` : `<img src="logo.png" alt="AM Electrical">`}<div class="tt"><b>${esc(title)}</b><small>${sub || ""}</small></div>${right || ""}</div>`; }
function jobPct(j) { const iss = Rules.validate(j.data); const ids = SECS[j.data.cert_type].map(s => s[0]).filter(s => s !== "notes" && s !== "review"); const bad = new Set(iss.filter(i => i.lvl !== "WARN").map(i => i.sec)); return Math.round(100 * ids.filter(s => !bad.has(s)).length / ids.length); }
async function viewHome() { const jobs = (await Store.all("jobs")).sort((a, b) => b.updated - a.updated); const ob = await getOutbox();
  const tab = S.homeTab; const list = jobs.filter(j => tab === "draft" ? j.status === "draft" : tab === "queued" ? j.status === "queued" : j.status === "submitted");
  const dueDate = j => j.data.cert_type === "EICR" ? (j.data.next_inspection || {}).date : j.data.cert_type === "PAT" ? (j.data.pat || {}).next_test : "";
  const due = jobs.filter(j => ["EICR", "PAT"].includes(j.data.cert_type) && j.status === "submitted").map(j => ({ j, d: Rules.parseDate(dueDate(j)) })).filter(x => x.d && (x.d - Date.now()) < 90 * 864e5).sort((a, b) => a.d - b.d);
  const card = j => { const d = j.data; const p = jobPct(j); return `<div class="card" data-job="${j.id}"><span class="pill ${d.cert_type}">${TYPE_PILL[d.cert_type]}</span><div class="grow"><b>${esc(d.installation.address || "New certificate – no address yet")}</b>
    <small>${esc((d.client || {}).name || "")} · edited ${new Date(j.updated).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}${j.status !== "draft" ? ` · <span class="pill ${j.status}">${j.status === "queued" ? "Waiting for signal" : "Submitted"}</span>` : ""}</small>${j.status === "draft" ? `<div class="bar"><i style="width:${p}%"></i></div>` : ""}</div>
    <button class="btn" data-jobcopy="${j.id}">Copy</button><button class="btn" data-jobdel="${j.id}">🗑</button></div>`; };
  $("#app").innerHTML = topBar("AM Electrical Certificates", `${me().name} · ${navigator.onLine ? "online" : "offline – everything still works"}`, `<button class="tbtn" data-act="library">📚</button><button class="tbtn" data-act="tables">📐 Tables</button><button class="tbtn" data-act="settings">⚙︎</button>`) +
    `<div class="main" style="max-width:1100px;margin:0 auto"><div class="btns"><button class="btn pri big" data-act="newEICR" style="flex:1">+ New EICR</button><button class="btn pri big" data-act="newMW" style="flex:1">+ New Minor Works</button><button class="btn pri big" data-act="newPAT" style="flex:1">+ New PAT Test</button><button class="btn big" data-act="fromPrev">📄 Start from a previous cert</button></div>
    ${due.length ? sec("Renewals due (EICR and PAT re-tests, next 90 days)", due.map(x => `<div class="card" data-job="${x.j.id}"><span class="pill ${x.j.data.cert_type}">${TYPE_PILL[x.j.data.cert_type]}</span><div class="grow"><b>${esc(x.j.data.installation.address)}</b><small>Due ${esc(dueDate(x.j))} · ${esc((x.j.data.client || {}).name || "")}${x.d < Date.now() ? " · <b style=\"display:inline;font-size:inherit;color:var(--fail)\">overdue</b>" : ""}</small></div><button class="btn" data-renew="${x.j.id}">${x.j.data.cert_type === "PAT" ? "Start re-test (same appliances)" : "Start renewal"}</button></div>`).join("")) : ""}
    <div class="tabs">${[["draft", "Drafts"], ["queued", `Outbox${ob.length ? " (" + ob.length + ")" : ""}`], ["submitted", "Submitted"]].map(([k, t]) => `<button class="chip ${tab === k ? "on" : ""}" data-htab="${k}">${t}</button>`).join("")}</div>
    ${list.map(card).join("") || `<div class="empty">${tab === "draft" ? "No drafts – tap + New EICR, + New Minor Works or + New PAT Test." : tab === "queued" ? "Outbox empty – everything has been sent." : "Nothing submitted yet."}</div>`}
    ${tab === "queued" && ob.length ? `<div class="btns"><button class="btn" data-act="flush">Send now</button></div><div class="help">${ob.map(o => o.err ? "Last try: " + esc(o.err) : "").filter(Boolean).join("<br>")}</div>` : ""}
    <div class="help" style="text-align:center;margin-top:30px">AM Certs v${VERSION} · BS 7671:2018+A4:2026 · customer data stays on this iPad until you submit</div></div>`; }
function viewSettings() { const th = localStorage.getItem("amcert_theme") || "auto";
  $("#app").innerHTML = topBar("Settings", "Remembered on this iPad", "", true) + `<div class="main" style="max-width:1000px;margin:0 auto">
  ${sec("Who is using this iPad?", `<div class="chips">${SET.engineers.map((e, i) => `<button class="chip ${SET.me === i ? "on" : ""}" data-setme="${i}">${esc(e.name)}</button>`).join("")}</div><div class="help">Pre-fills the declaration on new certificates.</div>` +
    SET.engineers.map((e, i) => row(`<div class="f s6"><label>Engineer ${i + 1} name</label><input data-set="engineers.${i}.name" value="${esc(e.name)}" autocapitalize="characters"></div>`, `<div class="f s6"><label>Position</label><input data-set="engineers.${i}.position" value="${esc(e.position)}"></div>`)).join(""))}
  ${sec("My test kit (serial / asset numbers)", row(...["multifunction", "continuity", "insulation", "efli", "rcd", "electrode"].map(k => `<div class="f s4"><label>${{ multifunction: "Multi-functional", continuity: "Continuity", insulation: "Insulation", efli: "EFLI", rcd: "RCD", electrode: "Earth electrode" }[k]}</label><input data-set="kit.${k}" value="${esc(SET.kit[k] || "")}"></div>`)))}
  ${sec("My PAT tester (remembered for PAT certificates)", row(...[["make", "Make", "e.g. TIS 600"], ["model", "Model", ""], ["serial", "Serial No.", ""], ["calibrated", "Date calibrated", "e.g. Feb 2026"]].map(([k, t, ph]) => `<div class="f s3"><label>${t}</label><input data-set="pat.${k}" value="${esc(SET.pat[k] || "")}" placeholder="${ph}"></div>`)))}
  ${sec("Defaults for new boards & circuits", row(...[["wiring_type", "Wiring type"], ["ref_method", "Reference method"], ["ocpd_bs", "Device BS"], ["ocpd_kA", "kA"], ["rcd_bs", "RCD BS"], ["rcd_type", "RCD type"], ["rcd_idn", "IΔn"], ["ir_v", "IR test V"]].map(([k, t]) => `<div class="f s3"><label>${t}</label><input data-set="defaults.${k}" value="${esc(SET.defaults[k] || "")}"></div>`)))}
  ${sec("Display", `<div class="f"><label>Theme</label><div class="chips">${[["auto", "Auto"], ["light", "Light"], ["dark", "High-contrast dark"]].map(([k, t]) => `<button class="chip ${th === k ? "on" : ""}" data-theme="${k}">${t}</button>`).join("")}</div></div>
    <div class="f"><label>Battery saver (slower autosave, no animations)</label><div class="chips"><button class="chip ${document.documentElement.classList.contains("saver") ? "on" : ""}" data-saver="1">${document.documentElement.classList.contains("saver") ? "On" : "Off"}</button></div></div>
    <div class="f"><label>Keep the screen awake while filling in a certificate</label><div class="chips"><button class="chip ${SET.awake ? "on" : ""}" data-awake="1">${SET.awake ? "On" : "Off"}</button></div></div>`)}
  ${sec("Signatures (stored on this iPad only)", SET.engineers.map(e => `<div class="card"><div class="grow"><b>${esc(e.name)}</b>${SET.sigs[e.name] ? `<img src="${SET.sigs[e.name]}" style="max-height:70px;background:#fff">` : "<small>Not captured</small>"}</div><button class="btn" data-sig="${esc(e.name)}">${SET.sigs[e.name] ? "Re-sign" : "Sign"}</button></div>`).join(""))}
  ${sec("Backup", `<div class="btns"><button class="btn" data-act="backup">Export backup (all certificates, no photos)</button><button class="btn" data-act="restore">Import backup</button></div><div class="help">Use this before changing iPads. The backup holds customer data – keep it private.</div>`)}
  ${sec("Office test mode", `<div class="chips"><button class="chip ${SET.testMode ? "on" : ""}" data-testmode="1">${SET.testMode ? "ON – submissions are labelled TEST" : "Off"}</button></div>`)}
  <div class="help">Version ${VERSION}. <span id="quota"></span></div></div>`;
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(q => { const el = $("#quota"); if (el) el.textContent = `Storage used ${(q.usage / 1048576).toFixed(1)} MB.`; }); }
const CABLE_TE = { note: "Twin & earth (Table 4D5) – current-carrying capacity (A). VERIFY against your BS 7671 / OSG before relying on it.", cols: ["100", "101", "102", "103", "C", "A"],
  rows: { "1.0": [16, 13, 13, 8, 16, 11.5], "1.5": [20, 16, 16, 10, 20, 14.5], "2.5": [27, 21, 21, 13.5, 27, 20], "4.0": [37, 27, 27, 17.5, 37, 26], "6.0": [46, 34, 35, 23.5, 47, 32], "10": [63, 45, 47, 32, 64, 44], "16": [85, 57, 63, 42.5, 85, 57] } };
const CA = { 25: 1.03, 30: 1.0, 35: 0.94, 40: 0.87, 45: 0.79, 50: 0.71 }, CG = { 1: 1.0, 2: 0.8, 3: 0.7, 4: 0.65, 5: 0.6, 6: 0.57 }, CI = { 50: 0.88, 100: 0.78, 200: 0.63, 400: 0.51, 500: 0.5 };
function viewTables() { const t = S.tbl = S.tbl || { bs: "BS EN 60898", type: "B", rating: "32", disc: "0.4", live: "2.5", cpc: "1.5", len: "20", r1: "", r2: "", csa: "2.5", m: "C", ca: "30", cg: "1", ci: "", zdb: "0.35" };
  const mz = Rules.maxZs(t.bs, t.type, t.rating, t.disc); const ex = Rules.expectedR1R2(t.live, t.cpc, t.len); const ring = Rules.ringR1R2(t.r1, t.r2);
  const It = CABLE_TE.rows[t.csa] ? CABLE_TE.rows[t.csa][CABLE_TE.cols.indexOf(t.m)] : null; const f = (CA[t.ca] || 1) * (CG[t.cg] || 1) * (t.ci ? CI[t.ci] : 1);
  const inp = (k, lab, s, list) => `<div class="f s${s || 3}"><label>${lab}</label>${list ? `<select data-tbl="${k}">${list.map(v => `<option ${String(t[k]) === String(v) ? "selected" : ""}>${v}</option>`).join("")}</select>` : `<input data-tbl="${k}" value="${esc(t[k])}" inputmode="decimal">`}</div>`;
  const mcb = ["B", "C", "D"].map(ty => `<tr><th>Type ${ty}</th>${RATINGS.map(r => `<td>${Rules.maxZs("BS EN 60898", ty, r, "0.4").z}</td>`).join("")}</tr>`).join("");
  $("#app").innerHTML = topBar("BS 7671 tables & calculators", "Quick reference – A4:2026", "", !S.job) + `<div class="main" style="max-width:1100px;margin:0 auto">${S.job ? `<div class="btns"><button class="btn" data-act="backToJob">◀ Back to certificate</button></div>` : ""}
  ${sec("Max Zs lookup (Table 41.3 / fuse tables)", row(inp("bs", "Device", 4, ["BS EN 60898", "BS EN 61009", "BS 88-2", "BS 88-3", "BS 3036", "BS 1362"]), inp("type", "Type", 2, ["B", "C", "D", "gG"]), inp("rating", "Rating (A)", 3), inp("disc", "Disconnection (s)", 3, ["0.4", "5"])) +
    `<div class="card"><div class="grow"><b>${mz.z ? mz.z + " Ω max · 80% = " + (mz.z * 0.8).toFixed(2) + " Ω" : "—"}</b><small>${esc(mz.src)}</small></div></div>`)}
  ${sec("MCB / RCBO max Zs (0.4 s, Cmin 0.95)", `<div class="scroll-x"><table class="grid"><tr><th></th>${RATINGS.map(r => `<th>${r} A</th>`).join("")}</tr>${mcb}</table></div>`)}
  ${sec("R1+R2 & Zs estimate (copper, 20 °C)", row(inp("live", "Live csa", 3, CSA), inp("cpc", "cpc csa", 3, CSA), inp("len", "Length (m)", 3), inp("zdb", "Zdb (Ω)", 3)) +
    `<div class="card"><div class="grow"><b>R1+R2 ≈ ${ex ?? "—"} Ω · Zs ≈ ${ex !== null && Rules.num(t.zdb) !== null ? (Rules.num(t.zdb) + ex * 1.2).toFixed(2) : "—"} Ω</b><small>Zs estimate uses ×1.2 for conductor temperature at 70 °C.</small></div></div>`)}
  ${sec("Ring final circuit calculator", row(inp("r1", "r1 end-to-end (Ω)", 4), inp("r2", "r2 end-to-end (Ω)", 4)) + `<div class="card"><div class="grow"><b>(R1+R2) = (r1 + r2) ÷ 4 = ${ring ?? "—"} Ω</b><small>r1 and rn should be within 0.05 Ω of each other; r2 ≈ 1.67 × r1 for 2.5/1.5 T&E.</small></div></div>`)}
  ${sec("Cable rating with correction factors", row(inp("csa", "T&E csa", 3, Object.keys(CABLE_TE.rows)), inp("m", "Ref method", 3, CABLE_TE.cols), inp("ca", "Ambient °C (Ca)", 2, Object.keys(CA)), inp("cg", "Circuits grouped (Cg)", 2, Object.keys(CG)), inp("ci", "In insulation mm (Ci)", 2, ["", ...Object.keys(CI)])) +
    `<div class="card"><div class="grow"><b>It = ${It ?? "—"} A × ${f.toFixed(2)} = ${It ? (It * f).toFixed(1) : "—"} A</b><small style="color:var(--fail)">${CABLE_TE.note} Ca/Cg/Ci factors are typical values – verify vs BS 7671 Appendix 4 / Table 52.2.</small></div></div>`)}
  ${sec("Test limits", `<table class="grid"><tr><th>Circuit voltage</th><th>Test voltage</th><th>Min insulation resistance</th></tr><tr><td>SELV / PELV</td><td>250 V</td><td>0.5 MΩ</td></tr><tr><td>Up to 500 V (incl. 230/400 V)</td><td>500 V</td><td>1.0 MΩ</td></tr><tr><td>Above 500 V</td><td>1000 V</td><td>1.0 MΩ</td></tr></table>
    <table class="grid" style="margin-top:10px"><tr><th>RCD test</th><th>Limit</th></tr><tr><td>General non-delay at IΔn</td><td>≤ 300 ms</td></tr><tr><td>Type S at IΔn</td><td>130–500 ms</td></tr><tr><td>Additional protection 30 mA at 5×IΔn (optional)</td><td>≤ 40 ms</td></tr></table>
    <table class="grid" style="margin-top:10px"><tr><th>Typical max Ze</th><th></th></tr><tr><td>TN-C-S (PME)</td><td>0.35 Ω</td></tr><tr><td>TN-S</td><td>0.80 Ω</td></tr><tr><td>TT (RA, RCD protected)</td><td>≤ 200 Ω recommended</td></tr></table>`)}</div>`; }
function viewLibrary() { const own = SET.customObs || [];
  $("#app").innerHTML = topBar("Observation library", `${LIB.observations.length} standard + ${own.length} of yours`, "", true) + `<div class="main" style="max-width:1000px;margin:0 auto"><input id="lq" placeholder="Search observations or regulation numbers" autocomplete="off"><div class="lib" id="ll" style="margin-top:10px"></div>
  ${sec("Add your own", row(`<div class="f s3"><label>Code</label><select id="nc"><option>C1</option><option>C2</option><option selected>C3</option><option>FI</option></select></div>`, `<div class="f s3"><label>Reg ref</label><input id="nr"></div>`, `<div class="f s6"><label>Category</label><input id="ncat" value="My observations"></div>`) + `<div class="f"><label>Wording</label><textarea id="nt"></textarea></div><div class="btns"><button class="btn pri" data-act="libSave">Save to my library</button></div>`)}</div>`;
  const draw = () => { const q = ($("#lq").value || "").toLowerCase(); $("#ll").innerHTML = allObs().filter(o => !q || (o.text + o.ref + o.cat).toLowerCase().includes(q)).map(o => `<div class="o"><span class="code ${o.code}">${o.code}</span><div style="flex:1">${esc(o.text)}<br><small class="auto">${esc(o.ref)} · ${esc(o.cat)}</small></div>${o.custom ? `<button class="btn" data-libdel="${o.id}">Delete</button>` : ""}</div>`).join(""); };
  $("#lq").addEventListener("input", draw); draw(); }

/* ---------------- job view & render ---------------- */
function viewJob() { const j = S.job, d = j.data; const secs = SECS[d.cert_type]; if (!j.ui.sec) j.ui.sec = secs[0][0];
  const cur = j.ui.sec === "circuit" ? "boards" : j.ui.sec;
  const side = secs.map(([id, t]) => { const st = secStatus(id); return `<a href="#" data-sec="${id}" class="${cur === id ? "on" : ""}"><span class="st ${st}">${ST_ICON[st]}</span><span>${esc(t)}${id === "boards" ? `<small>${d.boards.length} board(s) · ${d.boards.reduce((a, b) => a + b.circuits.length, 0)} circuits</small>` : id === "obs" ? `<small>${d.observations.length} recorded</small>` : ""}</span></a>`; }).join("");
  const title = `${TYPE_NAME[d.cert_type]} – ${d.installation.address || "new certificate"}`;
  const sv = window.scrollY;
  $("#app").innerHTML = topBar(title, `<span id="saved">${S.savedAt ? "Saved " + S.savedAt.toLocaleTimeString("en-GB") : "Autosaves every few seconds"}</span>${j.status !== "draft" ? " · " + j.status : ""}`,
    `<button class="tbtn" id="undoBtn" data-act="undo" ${S.undo.length ? "" : "disabled"}>↶ Undo</button><button class="tbtn" data-act="tables">📐</button><button class="tbtn" data-act="preview">👁 Preview</button>`, true) +
    `<div class="wrap"><nav class="side">${side}</nav><div class="main" id="main">${renderSection(j.ui.sec)}
    <div class="btns" style="margin-top:20px">${(() => { const i = secs.findIndex(s => s[0] === cur); return (i > 0 ? `<button class="btn big" data-sec="${secs[i - 1][0]}">◀ ${esc(secs[i - 1][1])}</button>` : "") + `<span style="flex:1"></span>` + (i < secs.length - 1 ? `<button class="btn pri big" data-sec="${secs[i + 1][0]}">${esc(secs[i + 1][1])} ▶</button>` : ""); })()}</div></div></div>`;
  window.scrollTo(0, sv); loadThumbs(); if (S.kp) { const el = $(`.kpf[data-kp="${CSS.escape(S.kp.p)}"]`); if (el) el.classList.add("on"); } }
async function render() { if (S.view === "job" && S.job) { if (!S.issues.length && !S._checked) runChecks(); viewJob(); wake(); return; }
  sleepOk(); kpClose(); if (S.view === "settings") return viewSettings(); if (S.view === "tables") return viewTables(); if (S.view === "library") return viewLibrary(); return viewHome(); }
function refreshInline() { if (S.view !== "job") return; const ae = document.activeElement; const typing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") && $("#main").contains(ae);
  if (!typing && ["circuit", "mw3", "mw4", "boards", "supply", "summary", "patitems"].includes(S.job.ui.sec)) { viewJob(); return; }
  $$("#main .f[data-p]").forEach(f => { const p = f.dataset.p, fl = S.flags[p]; f.classList.remove("isFAIL", "isWARN", "isBLANK"); if (fl) f.classList.add("is" + fl.lvl); const fe = f.querySelector(":scope > .flag"); if (fe) { fe.className = "flag " + (fl ? fl.lvl : ""); fe.hidden = !fl; fe.textContent = fl ? (fl.lvl === "BLANK" ? "Required – " : "") + fl.msg : ""; } });
  $$(".side a[data-sec]").forEach(a => { const st = secStatus(a.dataset.sec); const s = a.querySelector(".st"); s.className = "st " + st; s.textContent = ST_ICON[st]; }); }
async function openJob(id, keepUi) { const j = await Store.get("jobs", id); if (!j) return; S.job = j; j.ui = j.ui || {}; S.undo = []; S.view = "job"; S.selMode = false; S.sel.clear(); runChecks(); localStorage.setItem("amcert_last", id); render();
  const f = j.ui.field; if (f) setTimeout(() => { const el = $(`[data-kp="${CSS.escape(f)}"],[data-k="${CSS.escape(f)}"]`); if (el) { el.scrollIntoView({ block: "center" }); if (el.dataset.kp) kpOpen(f, el.dataset.lab, el.dataset.u); } }, 60); }
async function newJob(type, from, mode) { const id = uid(); const d = newData(type);
  if (from) { const fd = from.data; d.client = clone(fd.client || {}); d.installation = Object.assign(d.installation, clone(fd.installation || {}));
    if (mode === "all" && type === fd.cert_type) { if (type === "PAT") { d.pat.items = patClearReadings(fd.pat.items); d.pat.environment = fd.pat.environment || d.pat.environment; d.pat.interval_months = fd.pat.interval_months || ""; if (E(d.pat.tester.make)) d.pat.tester = clone(fd.pat.tester || {});
        d.pat.next_test = fmtD(PATRules.addMonths(new Date(), Math.trunc(Rules.num(d.pat.interval_months) || PATRules.suggestedMonths(d.pat)))); }
      else if (type === "EICR") { ["reason", "extent", "supply", "particulars", "summary"].forEach(k => d[k] = clone(fd[k])); d.summary.overall = ""; d.supply.ze = ""; d.supply.ipf = ""; d.boards = clearReadings(fd.boards); d.inspection = {}; d.observations = []; d.reason.dates = today(); }
      else { d.minor_works = Object.assign(clone(fd.minor_works), { date_completed: today() }); d.earthing = clone(fd.earthing); d.earthing.zdb = ""; d.circuit = clone(fd.circuit); READINGS.forEach(k => delete d.circuit[k]); } } }
  const j = { id, type, status: "draft", created: Date.now(), updated: Date.now(), data: d, ui: { sec: type === "MW" ? "mw1" : type === "PAT" ? "pat1" : "client" }, private_notes: "", photo_meta: [] };
  await Store.put("jobs", id, j); openJob(id); toast(from ? "New certificate started from the previous one – readings left blank" : "New " + TYPE_NAME[type] + " started"); }
async function fromPrevSheet(renewId) { const jobs = (await Store.all("jobs")).sort((a, b) => b.updated - a.updated);
  sheet(`<h3><span>Start from a previous certificate</span><button class="btn" data-close>Close</button></h3>${jobs.map(j => `<div class="card"><span class="pill ${j.data.cert_type}">${j.data.cert_type}</span><div class="grow"><b>${esc(j.data.installation.address || "(no address)")}</b><small>${esc((j.data.client || {}).name || "")} · ${esc((j.data.inspector || {}).date || "")}</small></div>
    <button class="btn" data-np="${j.id}" data-t="EICR" data-m="client">New EICR (client & address)</button><button class="btn" data-np="${j.id}" data-t="MW" data-m="client">New MW</button><button class="btn" data-np="${j.id}" data-t="PAT" data-m="client">New PAT (client & site)</button><button class="btn pri" data-np="${j.id}" data-t="${j.data.cert_type}" data-m="all">${j.data.cert_type === "PAT" ? "Re-test: copy appliances (no readings)" : "Copy all (no readings)"}</button></div>`).join("") || `<div class="empty">No previous certificates on this iPad yet.</div>`}`, el => {
    el.addEventListener("click", async e => { const b = e.target.closest("[data-np]"); if (!b) return; const from = await Store.get("jobs", b.dataset.np); closeSheet(); newJob(b.dataset.t, from, b.dataset.m); }); }); }

/* ---------------- events ---------------- */
let lpT = null, lpFired = false, lpXY = null;
document.addEventListener("pointerdown", e => { const t = e.target.closest(".kpf,[data-k]"); lpFired = false; if (!t || S.view !== "job") return; const p = t.dataset.kp || t.dataset.k; if (!/\.(circuits|items)\.\d+\./.test(p)) return;
  lpXY = [e.clientX, e.clientY]; lpT = setTimeout(() => { lpFired = true; copyAbove(p); if (navigator.vibrate) navigator.vibrate(30); scheduleCheck(); }, 550); });
document.addEventListener("pointermove", e => { if (lpT && lpXY && Math.hypot(e.clientX - lpXY[0], e.clientY - lpXY[1]) > 12) { clearTimeout(lpT); lpT = null; } });
["pointerup", "pointercancel"].forEach(ev => document.addEventListener(ev, () => { clearTimeout(lpT); lpT = null; }));
let sw = null; document.addEventListener("touchstart", e => { if (S.view !== "job" || S.job.ui.sec !== "circuit" || e.target.closest(".scroll-x,.kp,.sheet,textarea,input")) return sw = null; sw = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
document.addEventListener("touchend", e => { if (!sw) return; const dx = e.changedTouches[0].clientX - sw[0], dy = e.changedTouches[0].clientY - sw[1]; sw = null; if (Math.abs(dx) > 90 && Math.abs(dy) < 60) { const ci = S.job.ui.ci + (dx < 0 ? 1 : -1); const b = S.job.data.boards[S.job.ui.bi || 0]; if (ci >= 0 && ci < b.circuits.length) { kpClose(); gotoCircuit(ci); } } }, { passive: true });
const curBoard = () => S.job.data.boards[S.job.ui.bi || 0];
function goSec(id, field) { kpClose(); closeSheet(); S.job.ui.sec = id; S.dirty = true; render(); window.scrollTo(0, 0);
  if (field) { const m = /^boards\.(\d+)\.circuits\.(\d+)\./.exec(field), mb = /^boards\.(\d+)\./.exec(field); if (m) { S.job.ui.bi = +m[1]; S.job.ui.ci = +m[2]; S.job.ui.sec = "circuit"; render(); } else if (mb) { S.job.ui.bi = +mb[1]; render(); }
    setTimeout(() => { const el = $(`[data-p="${CSS.escape(field)}"]`); if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("pulse"); const k = el.querySelector(".kpf"); if (k) kpOpen(k.dataset.kp, k.dataset.lab, k.dataset.u); } }, 50); } }
async function act(a, t) { const d = S.job && S.job.data;
  switch (a) {
  case "home": if (S.job && S.dirty) await saveJob(); S.view = "home"; S.job = null; localStorage.removeItem("amcert_last"); return render();
  case "backToJob": S.view = "job"; return render();
  case "settings": case "tables": case "library": if (S.job && S.dirty) await saveJob(); S.view = a; window.scrollTo(0, 0); return render();
  case "newEICR": return newJob("EICR"); case "newMW": return newJob("MW"); case "newPAT": return newJob("PAT");
  case "patAdd": return patAdd(false); case "patAddCopy": return patAdd(true);
  case "patApplyHints": { let n = 0; pushUndo("pah"); d.pat.items.forEach(it => { const h = PATRules.assess(it).hint; if (E(it.result) && h) { it.result = h; n++; } }); S.dirty = true; runChecks(); render(); return toast(n ? `${n} blank result(s) filled from the readings – check them` : "Nothing to fill – every row has a result or the readings are not complete", 2800); }
  case "patRenumber": { if (!confirm("Renumber all appliance IDs AME-001, AME-002 … in the order shown?")) return; pushUndo("prn"); d.pat.items.forEach((it, i) => it.id = "AME-" + String(i + 1).padStart(3, "0")); S.dirty = true; runChecks(); return render(); }
  case "usePat": pushUndo("upat"); d.pat.tester = Object.assign(d.pat.tester || {}, pick(SET.pat, ["make", "model", "serial", "calibrated"])); S.dirty = true; runChecks(); render(); return toast("Remembered PAT tester filled in");
  case "copyPatFrom": { const f = await Store.get("jobs", t.dataset.from); if (!f || !f.data.pat) return; if (!confirm("Copy the appliance list (no readings) from the last PAT certificate for this address?")) return; pushUndo("cpf"); d.pat.items = patClearReadings(f.data.pat.items); S.dirty = true; runChecks(); render(); return toast(`Copied ${d.pat.items.length} appliance(s) – readings blank`); } case "fromPrev": return fromPrevSheet();
  case "undo": return undo(); case "preview": return showPreview(); case "submit": return submit(); case "shareJSON": return shareJSON(); case "sharePhotos": return sharePhotos(); case "flush": return flushOutbox();
  case "clientFromInstall": pushUndo("cfi"); d.client.address = [d.installation.address, d.installation.postcode].filter(Boolean).join("\n"); if (!d.client.name && d.installation.occupier) d.client.name = d.installation.occupier; S.dirty = true; runChecks(); return render();
  case "fillClient": { const c = S.clients.find(x => x.key === normAddr(d.installation.address)); if (c) { pushUndo("fill"); d.client = clone(c.client); Object.assign(d.installation, c.installation); S.dirty = true; runChecks(); render(); toast("Client details filled"); } return; }
  case "copyBoardsFrom": { const f = await Store.get("jobs", t.dataset.from); if (!f || !f.data.boards) return; if (!confirm("Replace the boards on this certificate with the boards and circuit details from the last certificate? Readings are left blank.")) return;
    pushUndo("cb"); d.boards = clearReadings(f.data.boards); S.dirty = true; runChecks(); render(); return toast(`Copied ${d.boards.length} board(s) – readings blank`); }
  case "useKit": pushUndo("kit"); d.instruments = Object.assign(d.instruments || {}, d.cert_type === "MW" ? { multifunction: SET.kit.multifunction } : clone(SET.kit)); S.dirty = true; runChecks(); return render();
  case "saveKit": SET.kit = Object.assign(SET.kit, d.instruments); saveSet(); return toast("Saved as your test kit");
  case "addBoard": pushUndo("ab"); d.boards.push(newBoard(d.boards.length)); S.job.ui.bi = d.boards.length - 1; S.dirty = true; runChecks(); return render();
  case "dupBoard": { pushUndo("db"); const b = clone(curBoard()); b.ref = b.ref + " (copy)"; b.zdb = ""; b.ipf = ""; b.circuits = clearReadings([b])[0].circuits; d.boards.push(b); S.job.ui.bi = d.boards.length - 1; S.dirty = true; runChecks(); return render(); }
  case "delBoard": if (!confirm("Delete board " + curBoard().ref + " and all its circuits?")) return; pushUndo("delb"); d.boards.splice(S.job.ui.bi || 0, 1); S.job.ui.bi = 0; S.dirty = true; runChecks(); render(); return toast("Board deleted – Undo available");
  case "photo": return takePhoto(t.dataset.link);
  case "selMode": S.selMode = true; S.sel.clear(); return render(); case "selDone": S.selMode = false; S.sel.clear(); return render();
  case "selAll": curBoard().circuits.forEach((c, i) => S.sel.add(i)); return render(); case "applySel": return applySheet();
  case "prevC": return gotoCircuit(S.job.ui.ci - 1); case "nextC": return gotoCircuit(S.job.ui.ci + 1);
  case "toBoard": S.job.ui.sec = "boards"; kpClose(); return render();
  case "dupC": { pushUndo("dc"); const b = curBoard(); const c = clone(b.circuits[S.job.ui.ci]); READINGS.forEach(k => { if (!(k.startsWith("ring_") || k === "r2") || c[k] !== "N/A") delete c[k]; }); delete c.no; b.circuits.splice(S.job.ui.ci + 1, 0, c); S.dirty = true; runChecks(); gotoCircuit(S.job.ui.ci + 1); return toast("Circuit duplicated – readings blank"); }
  case "addCAfter": { pushUndo("ac"); const b = curBoard(); b.circuits.splice(S.job.ui.ci + 1, 0, newCircuit(b)); S.dirty = true; runChecks(); return gotoCircuit(S.job.ui.ci + 1); }
  case "delC": { const b = curBoard(); if (!confirm("Delete this circuit?")) return; pushUndo("dl"); b.circuits.splice(S.job.ui.ci, 1); S.dirty = true; runChecks(); if (!b.circuits.length) { S.job.ui.sec = "boards"; render(); } else gotoCircuit(Math.max(0, S.job.ui.ci - 1)); return toast("Circuit deleted – Undo available"); }
  case "obsLib": return libSheet();
  case "obsBlank": pushUndo("ob"); d.observations.push({ item: String(d.observations.length + 1), code: "", ref: "", text: "" }); S.dirty = true; runChecks(); render(); setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 30); return;
  case "inspAllOk": if (!confirm("Mark every unmarked inspection item as ✓? Check limitations and N/A items afterwards.")) return; pushUndo("ia"); LIB.inspection.forEach(it => { if (it.kind === "item" && E(d.inspection[it.no])) d.inspection[it.no] = "✓"; }); S.dirty = true; runChecks(); return render();
  case "backup": { const jobs = await Store.all("jobs"); const f = new File([JSON.stringify({ app: "amcert", v: VERSION, at: new Date().toISOString(), jobs, settings: Object.assign({}, SET, { sigs: {} }) })], `amcert_backup_${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) {} } else { const x = document.createElement("a"); x.href = URL.createObjectURL(f); x.download = f.name; x.click(); } return; }
  case "restore": { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "application/json,.json"; inp.onchange = async () => { try { const j = JSON.parse(await inp.files[0].text()); let n = 0; for (const job of j.jobs || []) { if (!(await Store.get("jobs", job.id))) { await Store.put("jobs", job.id, job); n++; } } toast(`Imported ${n} certificate(s)`); render(); } catch (e) { toast("That file isn't an AM Certs backup"); } }; inp.click(); return; }
  case "libSave": { const text = $("#nt").value.trim(); if (!text) return toast("Write the observation first"); SET.customObs.push({ id: "MY" + uid(), custom: true, code: $("#nc").value, ref: $("#nr").value.trim(), cat: $("#ncat").value.trim() || "My observations", text }); saveSet(); render(); return toast("Saved to your library"); }
  } }
document.addEventListener("click", async e => {
  if (lpFired) { lpFired = false; e.preventDefault(); return; }
  const t = e.target.closest("button,[data-sec],[data-job],[data-goto],[data-circ],.kpf,[data-sref]"); if (!t) return; const ds = t.dataset;
  if (ds.kk !== undefined) { e.preventDefault(); const was = S.kp && S.kp.other; kpKey(ds.kk); if (was && (!S.kp || ds.kk === "done")) render(); return; }
  if (t.closest("#sheet") && !ds.goto && !ds.sig) return;
  if (ds.act) { e.preventDefault(); return act(ds.act, t); }
  if (ds.sec) { e.preventDefault(); return goSec(ds.sec); }
  if (ds.goto) { closeSheet(); return goSec(ds.goto === "boards" && /circuits/.test(ds.f) ? "boards" : ds.goto, ds.f); }
  if (ds.kp) { const p = ds.kp; if (S.kp && S.kp.p === p) return; return kpOpen(p, ds.lab, ds.u); }
  if (ds.patres !== undefined) { const i = +ds.patres, cur = String(S.job.data.pat.items[i].result || "").toUpperCase(); return patSetResult(i, cur === ds.v ? "" : ds.v, false); }
  if (ds.patcopy !== undefined) return patCopyRow(+ds.patcopy);
  if (ds.patdel !== undefined) { const i = +ds.patdel; if (!confirm("Delete this appliance row?")) return; pushUndo("pdel"); S.job.data.pat.items.splice(i, 1); S.dirty = true; runChecks(); render(); return toast("Row deleted – Undo available"); }
  if (ds.patsug) { const items = S.job.data.pat.items; if (!items.length) return toast("Add an appliance first"); const i = S.job.ui.patActive !== undefined && items[S.job.ui.patActive] ? S.job.ui.patActive : items.length - 1; change(`pat.items.${i}.${ds.patsug}`, ds.v, { rerender: true }); return; }
  if (ds.chip) { const p = ds.chip; let v = ds.v; if (ds.bool) v = v === "true"; const cur = V(p);
    if (ds.multi) { const a = (cur || []).slice(); const i = a.indexOf(v); i >= 0 ? a.splice(i, 1) : a.push(v); v = a; } else if (!ds.bool && String(cur) === String(v)) return;
    change(p, v, { rerender: true }); if (/\.(rcd_bs)$/.test(p) && String(v).includes("61009")) { const pp = p.replace(/rcd_bs$/, ""); const r = V(pp + "ocpd_rating"); if (!E(r) && E(V(pp + "rcd_rating"))) change(pp + "rcd_rating", r, { rerender: true }); } return; }
  if (ds.other) { if (ds.mode === "kp") { kpOpen(ds.other, ds.lab, ds.u); S.kp.other = true; return; } const v = prompt(ds.lab, V(ds.other) || ""); if (v !== null) change(ds.other, v.trim(), { rerender: true }); return; }
  if (ds.tpl) { pushUndo("tpl"); const c = getP(S.job.data, ds.pp.slice(0, -1)); applyTemplate(c, ds.tpl); S.dirty = true; runChecks(); render(); return toast(TEMPLATES[ds.tpl].label + " template applied – readings still to enter"); }
  if (ds.ringtoggle) { pushUndo("ring"); const c = getP(S.job.data, ds.ringtoggle.slice(0, -1)); if (isRing(c)) { ["ring_r1", "ring_rn", "ring_r2"].forEach(k => c[k] = "N/A"); if (c.template === "ring") c.template = ""; } else { ["ring_r1", "ring_rn", "ring_r2"].forEach(k => c[k] = ""); c.template = "ring"; } S.dirty = true; runChecks(); return render(); }
  if (ds.toggle) return change(ds.toggle, !V(ds.toggle), { rerender: true });
  if (ds.years) { const d = S.job.data; const base = Rules.parseDate((d.inspector || {}).date) || Rules.parseDate(String((d.reason || {}).dates || "").split(/[-–,]/)[0].trim()) || new Date(); const n = new Date(base); n.setFullYear(n.getFullYear() + +ds.years); return change("next_inspection.date", fmtD(n), { rerender: true }); }
  if (ds.eng) { const e2 = SET.engineers[+ds.i]; pushUndo("eng"); setP(S.job.data, ds.eng + ".name", e2.name); setP(S.job.data, ds.eng + ".position", e2.position); if (E(V(ds.eng + ".date"))) setP(S.job.data, ds.eng + ".date", today()); S.dirty = true; runChecks(); return render(); }
  if (ds.sig !== undefined) { if (!ds.sig) return toast("Choose the engineer first"); return sigSheet(ds.sig); }
  if (ds.append) { const cur = V(ds.append) || ""; if (cur.includes(ds.text)) return toast("Already added"); change(ds.append, (cur ? cur.replace(/\s+$/, "") + (/[.\n]$/.test(cur.trim()) ? " " : ". ") : "") + ds.text, { rerender: true }); return; }
  if (ds.insp) { const d = S.job.data, no = ds.insp; pushUndo("insp" + no); const v = d.inspection[no] === ds.v ? "" : ds.v; d.inspection[no] = v; S.dirty = true;
    if (["C1", "C2", "C3", "FI"].includes(v) && !d.observations.some(o => String(o.ref || "").includes(no))) { const it = LIB.inspection.find(x => x.no === no); d.observations.push({ item: String(d.observations.length + 1), code: v, ref: "Sch " + no, text: "" }); toast(`Observation started in Section K for item ${no} (${esc(it ? it.text.replace(/^– /, "") : "")}) – add the wording there`, 3500); }
    runChecks(); return render(); }
  if (ds.inspsec) { const d = S.job.data, pre = ds.inspsec.split(".")[0] + "."; pushUndo("is" + pre); LIB.inspection.forEach(it => { if (it.kind === "item" && it.no.startsWith(pre) && E(d.inspection[it.no])) d.inspection[it.no] = "✓"; }); S.dirty = true; runChecks(); return render(); }
  if (ds.obsdel) { if (!confirm("Delete this observation?")) return; pushUndo("od"); S.job.data.observations.splice(+ds.obsdel, 1); S.dirty = true; runChecks(); render(); return toast("Deleted – Undo available"); }
  if (ds.obssave) { const o = S.job.data.observations[+ds.obssave]; if (E(o.text)) return toast("Write the observation first"); SET.customObs.push({ id: "MY" + uid(), custom: true, code: o.code || "C3", ref: o.ref || "", cat: "My observations", text: o.text }); saveSet(); return toast("Saved to your observation library"); }
  if (ds.sref) { const p = ds.sref, cur = V(p) || ""; if (!cur.includes(ds.ref)) change(p, cur ? cur + "; " + ds.ref : ds.ref, { rerender: true }); return; }
  if (ds.markup) return markup(ds.markup);
  if (ds.pdel) { if (!confirm("Delete this photo?")) return; await Store.del("photos", ds.pdel); S.job.photo_meta = S.job.photo_meta.filter(p => p.id !== ds.pdel); S.dirty = true; return render(); }
  if (ds.board !== undefined) { S.job.ui.bi = +ds.board; S.selMode = false; S.sel.clear(); S.dirty = true; return render(); }
  if (ds.circ !== undefined) { const ci = +ds.circ; if (S.selMode) { S.sel.has(ci) ? S.sel.delete(ci) : S.sel.add(ci); return render(); } return gotoCircuit(ci); }
  if (ds.addc !== undefined) { pushUndo("addc"); const b = curBoard(); b.circuits.push(newCircuit(b, ds.addc)); S.dirty = true; runChecks(); return gotoCircuit(b.circuits.length - 1); }
  if (ds.htab) { S.homeTab = ds.htab; return render(); }
  if (ds.jobdel) { e.stopPropagation(); if (!confirm("Delete this certificate from the iPad? This can't be undone.")) return; await Store.del("jobs", ds.jobdel); const ob = (await getOutbox()).filter(o => o.jobId !== ds.jobdel); await Store.put("kv", "outbox", ob); return render(); }
  if (ds.jobcopy) { e.stopPropagation(); const f = await Store.get("jobs", ds.jobcopy); return newJob(f.data.cert_type, f, "all"); }
  if (ds.renew) { e.stopPropagation(); const f = await Store.get("jobs", ds.renew); return newJob(f.data.cert_type, f, "all"); }
  if (ds.job) return openJob(ds.job);
  if (ds.setme !== undefined) { SET.me = +ds.setme; saveSet(); return render(); }
  if (ds.theme) { localStorage.setItem("amcert_theme", ds.theme); const dk = ds.theme === "dark" || (ds.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches); document.documentElement.classList.toggle("dark", dk); return render(); }
  if (ds.saver) { const on = !document.documentElement.classList.contains("saver"); document.documentElement.classList.toggle("saver", on); localStorage.setItem("amcert_saver", on ? "1" : "0"); return render(); }
  if (ds.awake) { SET.awake = !SET.awake; saveSet(); return render(); }
  if (ds.testmode) { SET.testMode = !SET.testMode; saveSet(); return render(); }
  if (ds.libdel) { SET.customObs = SET.customObs.filter(o => o.id !== ds.libdel); saveSet(); return render(); }
});
document.addEventListener("input", e => { const t = e.target, ds = t.dataset;
  if (ds.k) { change(ds.k, t.value); if (ds.sugg) showSugg(ds.k, t.value); return; }
  if (ds.priv) { S.job.private_notes = t.value; S.dirty = true; return; }
  if (ds.set) { setP(SET, ds.set, ds.set.includes(".name") ? t.value.toUpperCase() : t.value); saveSet(); return; }
  if (ds.tbl) { S.tbl[ds.tbl] = t.value; if (t.tagName === "SELECT") viewTables(); else { clearTimeout(S.tblT); S.tblT = setTimeout(() => { const id = ds.tbl, pos = t.selectionStart; viewTables(); const n = $(`[data-tbl="${id}"]`); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) {} } }, 500); } } });
document.addEventListener("focusin", e => { const tr = e.target.closest && e.target.closest("tr[data-row]"); if (tr && S.job) { S.job.ui.patActive = +tr.dataset.row; $$("tr[data-row].active").forEach(r => r.classList.remove("active")); tr.classList.add("active"); } });
document.addEventListener("change", e => { const t = e.target, ds = t.dataset;
  if (ds.sug && t.value.trim()) rememberSug(ds.sug, t.value.trim());
  if (ds.kd) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.value); change(ds.kd, m ? `${m[3]}/${m[2]}/${m[1]}` : "", { rerender: true }); }
  if (ds.tbl && t.tagName === "SELECT") { S.tbl[ds.tbl] = t.value; viewTables(); } });
function showSugg(p, text) { const box = $(`[data-suggfor="${CSS.escape(p)}"]`); if (!box) return; const refP = p.replace(/\.text$/, ".ref"); const s = suggestRegs(text);
  box.innerHTML = s.length ? `<small style="width:100%;color:var(--muted)">Suggested regulation refs – tap to add:</small>` + s.map(x => `<button data-sref="${refP}" data-ref="${esc(x.ref)}" title="${esc(x.why)}">+ ${esc(x.ref)} <small>${esc(String(x.why).slice(0, 40))}</small></button>`).join("") : ""; }

/* ---------------- start-up ---------------- */
(async function init() { kpInit(); try { S.clients = await Store.all("clients"); } catch (e) { S.clients = []; }
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const last = localStorage.getItem("amcert_last"); if (last && (await Store.get("jobs", last))) { await openJob(last); toast("Carried on where you left off", 2000); } else render();
  flushOutbox(); window.addEventListener("offline", () => toast("Offline – keep working, everything is saved on the iPad")); })();
