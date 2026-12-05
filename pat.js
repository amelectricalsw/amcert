/* AM Cert – PAT (portable appliance test) rules. Port of certgen's scripts/pat_rules.py – keep the two in step.
   Limits: IET Code of Practice for In-service Inspection and Testing of Electrical Equipment (5th ed.) as applied by PAT testers.
   Everything here is advisory – warnings never block; the engineer records PASS / FAIL.
   Intervals: the 5th edition has no frequency table, so these are HSE INDG236 / HSG107 starting points. */
(function (g) {
  const E = v => v === undefined || v === null || v === "";
  const ROWS_PER_PAGE = 20, GUIDE_LIMIT = 0.2;
  const ENVIRONMENTS = [
    ["office", "Office / low risk", 12, "Class I equipment 1–2 years combined inspection and test; Class II not hand-held up to 4 years visual only (HSE INDG236)"],
    ["shop", "Shop / hotel / pub / retail", 12, "Hand-held and Class I equipment annually (HSE INDG236)"],
    ["school", "School / college / care", 12, "Annual, shorter for hand-held and heavily used items"],
    ["rented", "Rented home / landlord", 12, "Annual for landlord-supplied appliances"],
    ["kitchen", "Commercial kitchen / catering", 6, "Heavy use and wet environment: 6 months"],
    ["workshop", "Workshop / industrial", 6, "High risk of damage: 6–12 months (HSG107)"],
    ["construction230", "Construction site 230 V", 1, "Before first use, then monthly (HSG107)"],
    ["construction110", "Construction site 110 V", 3, "Before first use, then 3-monthly (HSG107)"]];
  const ENV_MONTHS = {}; ENVIRONMENTS.forEach(e => ENV_MONTHS[e[0]] = e[2]);
  const envLabel = k => (ENVIRONMENTS.find(e => e[0] === k) || [])[1] || "";
  const CABLE_R = { "0.5": 39.0, "0.75": 26.0, "1.0": 19.5, "1.25": 16.0, "1.5": 13.3, "2.5": 7.98, "4.0": 4.95 };
  const isNA = v => ["NA", "N/A", "LIM", "N/V"].includes(String(v).trim().toUpperCase());
  function num(v) { if (E(v)) return null; const s = String(v).trim().replace(/Ω/g, "").replace(/MΩ/g, "").replace(",", ".").replace(/^[>≥<]+/, "").trim();
    if (!/^[-\d.]+$/.test(s)) return null; const n = parseFloat(s); return isNaN(n) ? null : n; }
  function normClass(v) { const s = String(v === undefined || v === null ? "" : v).trim().toUpperCase().replace("CLASS", "").trim();
    return { "I": "I", "1": "I", "II": "II", "2": "II", "T": "Transformer", "TRANSFORMER": "Transformer", "III": "Transformer" }[s] || String(v === undefined || v === null ? "" : v).trim(); }
  const cleanNum = v => { const s = E(v) ? "" : String(v).trim(); return /^(>|<)?0+\d/.test(s) ? s.replace(/^(>|<)?0+(?=\d)/, (m, a) => a || "") : s; };
  function parseDate(s) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim()); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getFullYear() === +m[3] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null; }
  function parseCal(s) { const d = parseDate(s); if (d) return d; s = String(s || "").trim(); let m = /^(\d{1,2})\/(\d{4})$/.exec(s); if (m) return new Date(+m[2], +m[1] - 1, 1);
    m = /^([A-Za-z]{3})[a-z]*\.? ?(\d{4})$/.exec(s); if (m) { const i = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].toLowerCase()); if (i >= 0) return new Date(+m[2], i, 1); } return null; }
  const p2 = n => String(n).padStart(2, "0");
  const fmt = d => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
  function addMonths(d, n) { const t = d.getMonth() + n, y = d.getFullYear() + Math.floor(t / 12), m = ((t % 12) + 12) % 12; const last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(d.getDate(), last)); }
  const suggestedMonths = pat => ENV_MONTHS[(pat || {}).environment] || 12;
  function ebLimit(it) { const ln = num(it.cable_len); let csa = String(E(it.cable_csa) ? "" : it.cable_csa).trim(); if (csa === "1") csa = "1.0"; if (csa === "4") csa = "4.0";
    if (ln && CABLE_R[csa] !== undefined) return [Math.round((0.1 + ln * CABLE_R[csa] / 1000) * 1000) / 1000, true]; return [GUIDE_LIMIT, false]; }
  const f2 = x => x.toFixed(2);

  /* -> { hint: "PASS"|"FAIL"|"", msgs: [["WARN", text]], cells: {eb_ohm, ir, leak: "pass|warn|fail"} } */
  function assess(it) {
    const cls = normClass(it.class), out = [], fails = [], cells = {}; let unsure = false;
    if (!["I", "II", "Transformer"].includes(cls)) return { hint: "", msgs: out, cells };
    const irMin = cls === "I" ? 1.0 : 2.0;
    if (cls === "I") { const raw = it.eb_ohm, eb = num(raw);
      if (eb !== null) { const [lim, known] = ebLimit(it);
        if (eb <= lim + 1e-9) cells.eb_ohm = "pass";
        else if (known && eb <= lim + 0.02) { cells.eb_ohm = "warn"; out.push(["WARN", `earth bond ${raw} Ω is within instrument tolerance (±0.02 Ω) of the 0.1 + R limit (${f2(lim)} Ω)`]); }
        else if (!known && eb <= 0.5) { unsure = true; cells.eb_ohm = "warn"; out.push(["WARN", `earth bond ${raw} Ω is above the guide allowance (${f2(lim)} Ω = 0.1 + R for about 5 m of 1.0 mm² flex) – enter the cable length/csa, or use judgement for older appliances (up to 0.5 Ω)`]); }
        else { cells.eb_ohm = "fail"; fails.push(`earth bond ${raw} Ω exceeds ${known ? "0.1 + R = " + f2(lim) + " Ω" : "0.5 Ω"}`); } }
      else if (!E(raw) && !isNA(raw)) out.push(["WARN", `earth bond '${raw}' not understood`]); }
    const irRaw = it.ir, ir = num(irRaw);
    if (ir !== null) { const lt = String(irRaw).trim().startsWith("<");
      if (lt || ir < irMin) { if (cls === "I" && ir >= 0.3 && ir < 1.0 && !lt) { cells.ir = "warn"; unsure = true; out.push(["WARN", `insulation ${irRaw} MΩ is acceptable only for heating/cooking equipment rated ≥3 kW (0.3 MΩ minimum)`]); }
        else { cells.ir = "fail"; fails.push(`insulation ${irRaw} MΩ below ${irMin} MΩ minimum for Class ${cls !== "Transformer" ? cls : "II/transformer"}`); } }
      else cells.ir = "pass"; }
    else if (!E(irRaw) && isNA(irRaw)) { out.push(["WARN", "insulation not tested (NA)"]); unsure = true; }
    const lkRaw = it.leak, lk = num(lkRaw);
    if (lk !== null) { const typ = cls === "I" ? 0.75 : 0.25;
      if (lk > 5) { cells.leak = "fail"; fails.push(`leakage ${lkRaw} mA exceeds 5 mA`); }
      else if (lk > typ) { cells.leak = "warn"; out.push(["WARN", `leakage ${lkRaw} mA is above the typical ${typ} mA limit for Class ${cls !== "Transformer" ? cls : "II"} (5th edition accepts up to 5 mA)`]); }
      else cells.leak = "pass"; }
    const ready = ir !== null && (cls !== "I" || num(it.eb_ohm) !== null);
    let hint = "";
    if (fails.length) { hint = "FAIL"; out.unshift(["WARN", "readings suggest FAIL: " + fails.join("; ")]); }
    else if (ready && !unsure) hint = "PASS";
    return { hint, msgs: out, cells };
  }

  /* Auto-fill on a copy (used by the in-app preview and review): IDs, NA defaults, zero-stripping, next test date */
  function normalise(job) {
    const pat = job.pat = job.pat || {}; const items = pat.items = pat.items || [];
    let naCells = 0, nId = 0;
    items.forEach((it, i) => { it.class = normClass(it.class);
      if (E(it.id)) { it.id = "AME-" + String(i + 1).padStart(3, "0"); nId++; }
      ["eb_current", "eb_ohm", "ir", "load", "leak"].forEach(k => { it[k] = !E(it[k]) ? cleanNum(it[k]) : (it[k] === undefined || it[k] === null ? "" : it[k]); });
      const blanks = ["load", "eb_current", "leak"]; if (it.class === "II" || it.class === "Transformer") blanks.push("eb_ohm"); if (it.class === "Transformer") blanks.push("fuse");
      blanks.forEach(k => { if (E(it[k])) { it[k] = "NA"; naCells++; } });
      it._hint = assess(it).hint; });
    const d = parseDate(pat.date_test || (job.inspector || {}).date);
    if (d && E(pat.next_test)) { const m = Math.trunc(num(pat.interval_months) || suggestedMonths(pat)); pat.next_test = fmt(addMonths(d, m)); pat._auto_next = true; }
    if (E(pat.date_test) && (job.inspector || {}).date) pat.date_test = job.inspector.date;
    return { nId, naCells };
  }
  const counts = job => { const items = ((job.pat || {}).items) || []; const p = items.filter(i => String(i.result || "").toUpperCase() === "PASS").length, f = items.filter(i => String(i.result || "").toUpperCase() === "FAIL").length;
    return { total: items.length, pass: p, fail: f, untested: items.length - p - f }; };
  const overall = job => { const c = counts(job); return c.fail === 0 && c.untested === 0 ? "ALL PASS" : c.fail ? c.fail + " FAIL" : "INCOMPLETE"; };
  function pages(job) { const items = ((job.pat || {}).items) || []; const out = []; for (let i = 0; i < items.length; i += ROWS_PER_PAGE) out.push(items.slice(i, i + ROWS_PER_PAGE)); if (!out.length) out.push([]);
    return out.map((rows, i) => ({ n: i + 1, of: out.length, rows })); }

  /* Validation -> [{lvl, sec, where, msg, field}] using the same wording as certgen */
  function validate(job0) {
    const job = JSON.parse(JSON.stringify(job0)); normalise(job);
    const items = [], add = (lvl, sec, where, msg, field) => items.push({ lvl, sec, where, msg, field });
    const pat = job.pat || {}, cl = job.client || {}, ins = job.installation || {}, insp = job.inspector || {}, tester = pat.tester || {};
    if (E(cl.name)) add("BLANK", "pat1", "Customer", "client name", "client.name");
    if (E(cl.address)) add("BLANK", "pat1", "Customer", "client address", "client.address");
    if (E(ins.address)) add("BLANK", "pat1", "Site", "site address", "installation.address");
    ["name", "position", "date"].forEach(k => { if (E(insp[k])) add("BLANK", "patdecl", "Engineer", k, "inspector." + k); });
    [["date_test", "date of test"], ["next_test", "next test date"]].forEach(([k, l]) => { if (E(pat[k])) add("BLANK", "pat2", "Test details", l, "pat." + k); });
    [["make", "make"], ["model", "model"], ["serial", "serial no."], ["calibrated", "date calibrated"]].forEach(([k, l]) => { if (E(tester[k])) add("BLANK", "pat3", "PAT tester", l, "pat.tester." + k); });
    const dtd = parseDate(pat.date_test), dnd = parseDate(pat.next_test);
    if (!E(pat.date_test) && !dtd) add("WARN", "pat2", "Test details", "date of test must be dd/mm/yyyy", "pat.date_test");
    if (!E(pat.next_test) && !dnd) add("WARN", "pat2", "Test details", "next test date must be dd/mm/yyyy", "pat.next_test");
    if (dtd && dnd) { if (dnd <= dtd) add("WARN", "pat2", "Next test date", "next test date is not after the date of test", "pat.next_test");
      else { const months = (dnd.getFullYear() - dtd.getFullYear()) * 12 + dnd.getMonth() - dtd.getMonth() + (dnd.getDate() - dtd.getDate()) / 31, sm = suggestedMonths(pat);
        if (months > sm + 0.6 && pat.environment) add("WARN", "pat2", "Next test date", `${months.toFixed(0)} months is longer than the suggested ${sm} month(s) for this environment (HSE INDG236 / HSG107 starting interval) – keep only if your risk assessment supports it`, "pat.next_test"); } }
    if (!E(tester.calibrated)) { const cal = parseCal(tester.calibrated);
      if (!cal) add("WARN", "pat3", "PAT tester", "date calibrated not understood – use e.g. Feb 2026 or dd/mm/yyyy", "pat.tester.calibrated");
      else if (dtd) { const age = (dtd.getFullYear() - cal.getFullYear()) * 12 + dtd.getMonth() - cal.getMonth();
        if (age > 12) add("WARN", "pat3", "PAT tester", `calibration is ${age} months old at the date of test – annual calibration is usual`, "pat.tester.calibrated");
        else if (age < 0) add("WARN", "pat3", "PAT tester", "calibration date is after the date of test", "pat.tester.calibrated"); } }
    const list = pat.items || []; if (!list.length) add("BLANK", "patitems", "Appliances", "no appliances entered", "");
    const seen = {};
    list.forEach((it, i) => { const w = it.id || ("row " + (i + 1)), P = `pat.items.${i}.`; (seen[it.id] = seen[it.id] || []).push(i);
      const cls = normClass(it.class);
      if (E(it.description)) add("BLANK", "patitems", w, "description", P + "description");
      if (!["I", "II", "Transformer"].includes(cls)) { add("BLANK", "patitems", w, "class (I / II / Transformer)", P + "class"); return; }
      if (E(it.fuse)) add("BLANK", "patitems", w, "fuse rating (3 / 5 / 13 / NA)", P + "fuse");
      if (cls === "I" && E(it.eb_ohm)) add("BLANK", "patitems", w, "earth bond Ω (Class I)", P + "eb_ohm");
      if (E(it.ir)) add("BLANK", "patitems", w, "insulation MΩ", P + "ir");
      const a = assess(it); a.msgs.forEach(([l, m]) => add(l, "patitems", w, m, P + (/earth bond/.test(m) ? "eb_ohm" : /insulation/.test(m) ? "ir" : /leakage/.test(m) ? "leak" : "result")));
      const res = String(it.result || "").trim().toUpperCase();
      if (res !== "PASS" && res !== "FAIL") add("BLANK", "patitems", w, "PASS / FAIL" + (a.hint ? ` (readings suggest ${a.hint})` : ""), P + "result");
      else { if (res === "PASS" && a.hint === "FAIL") add("WARN", "patitems", w, "recorded PASS but the readings suggest FAIL – check, or explain in comments", P + "result");
        if (res === "FAIL" && a.hint === "PASS") add("WARN", "patitems", w, "recorded FAIL but the readings are within limits – add the reason in comments", P + "result");
        if (res === "FAIL" && E(it.comments)) add("WARN", "patitems", w, "FAIL recorded without a comment – say what failed / what was done", P + "comments"); } });
    Object.keys(seen).forEach(k => { if (k !== "" && k !== "undefined" && seen[k].length > 1) add("WARN", "patitems", "Appliances", `appliance ID ${k} used ${seen[k].length} times`, ""); });
    return items;
  }
  g.PATRules = { ENVIRONMENTS, envLabel, assess, normalise, validate, counts, overall, pages, num, normClass, cleanNum, parseDate, parseCal, fmt, addMonths, suggestedMonths, ebLimit, ROWS_PER_PAGE, CABLE_R };
})(typeof window !== "undefined" ? window : globalThis);
