/* AM Cert – live checks. Port of certgen.py (autofill + validate) so the iPad shows the same
   FAIL / WARN / BLANK results the office generator will produce. Keep in step with certgen.py. */
(function (g) {
  const CMIN = 0.95, U0 = 230, MCB_MULT = { B: 5, C: 10, D: 20 };
  const MCB_STD = ["60898", "61009", "60947", "61008"];
  const FUSE_04 = {
    "BS 88-2": { 2: 33.1, 4: 15.6, 6: 8.52, 10: 5.11, 16: 2.70, 20: 1.77, 25: 1.44, 32: 1.04, 40: 0.82, 50: 0.60, 63: 0.47 },
    "BS 88-3": { 5: 9.84, 16: 2.30, 20: 1.64, 32: 0.94, 45: 0.53 },
    "BS 3036": { 5: 9.10, 15: 2.43, 20: 1.68, 30: 1.04 },
    "BS 1362": { 3: 15.6, 13: 2.30 } };
  const FUSE_5 = {
    "BS 88-2": { 2: 44.0, 4: 21.0, 6: 12.0, 10: 6.82, 16: 4.04, 20: 2.80, 25: 2.20, 32: 1.75, 40: 1.24, 50: 0.93, 63: 0.73, 80: 0.50, 100: 0.38 },
    "BS 88-3": { 5: 14.6, 16: 3.94, 20: 2.80, 32: 1.42, 45: 0.83, 63: 0.57, 80: 0.42, 100: 0.29 },
    "BS 3036": { 5: 16.8, 15: 5.08, 20: 3.64, 30: 2.51, 45: 1.51, 60: 1.07, 100: 0.51 } };
  const R1R2 = { "1-1": 36.20, "1.5-1": 30.20, "1.5-1.5": 24.20, "2.5-1": 25.51, "2.5-1.5": 19.51, "2.5-2.5": 14.82,
    "4-1.5": 16.71, "4-2.5": 12.02, "4-4": 9.22, "6-2.5": 10.49, "6-4": 7.69, "6-6": 6.16, "10-4": 6.44, "10-6": 4.91,
    "10-10": 3.66, "16-6": 4.23, "16-10": 2.98, "16-16": 2.30 };
  const OK = new Set(["✓", "✔", "tick", "ok", "pass", "yes", "y", "true", "sat", "satisfactory"]);
  const E = v => v === undefined || v === null || v === "";
  function num(v) { if (E(v)) return null; const s = String(v).replace(/[ΩMms]/g, "").replace(",", ".").replace(/^[>≥]/, "").trim();
    const n = parseFloat(s); return isNaN(n) || !/^[-\d.]+$/.test(s) ? null : n; }
  const isNA = v => ["N/A", "NA", "LIM", "N/V"].includes(String(v).trim().toUpperCase());
  const tick = v => OK.has(String(v).trim().toLowerCase());

  function maxZsRcdTT(idn) {
    const n = num(idn); if (n === null || n <= 0) return { z: null, src: "no RCD IΔn for Table 41.5" };
    const z = 50 / (n / 1000);
    return { z: z >= 10 ? Math.round(z) : +z.toFixed(2), src: `Table 41.5 (TT, RCD ${n} mA, 50/IΔn; RA×IΔn ≤ 50 V)`, ok: true };
  }
  function isTT(c, board) {
    const s = String((c && (c.earthing || c.system)) || (board && (board.earthing || board.system)) || "").toUpperCase();
    return s.startsWith("TT");
  }
  function rcdIdn(c, board) {
    for (const v of [(c && c.rcd_idn), (board && board.rcd_idn)]) {
      if (!E(v) && !isNA(v)) return v;
    }
    return null;
  }
  function maxZs(bs, type, rating, disc) {
    const r = num(rating); if (r === null) return { z: null, src: "no rating" };
    const b = String(bs || "").toUpperCase().replace("EN", "").replace(/ /g, "");
    const t = String(type || "").toUpperCase().trim().slice(0, 1);
    if (MCB_STD.some(k => b.includes(k)) && MCB_MULT[t]) return { z: +(CMIN * U0 / (MCB_MULT[t] * r)).toFixed(2), src: `Table 41.3 (Type ${t} ${r} A, Cmin 0.95)`, ok: true };
    const tab = String(disc) === "5" ? FUSE_5 : FUSE_04;
    for (const k in tab) if (b.includes(k.replace("BS", "").replace(/ /g, ""))) {
      const z = tab[k][r]; return z ? { z, src: `Table 41.2/41.4 ${k} ${r} A (${disc || 0.4} s) – verify vs A4:2026 book` } : { z: null, src: `${k} ${r} A not in table` }; }
    return { z: null, src: "device not in lookup table" };
  }
  const ringR1R2 = (r1, r2) => (num(r1) === null || num(r2) === null) ? null : +((num(r1) + num(r2)) / 4).toFixed(2);
  function expectedR1R2(live, cpc, len) { const k = `${+live}-${+cpc}`; const L = num(len); return R1R2[k] && L ? +(R1R2[k] * L / 1000).toFixed(2) : null; }

  /* Values the office generator fills in automatically – shown in blue on screen, left blank in the JSON */
  function hints(c, board, bi) {
    const h = {};
    let m = maxZs(c.ocpd_bs, c.ocpd_type, c.ocpd_rating, c.disconnection || "0.4");
    if (isTT(c, board)) {
      const idn = rcdIdn(c, board);
      if (idn) { const t = maxZsRcdTT(idn); if (t.z !== null) m = t; }
    }
    if (m.z !== null) { h.max_zs = Number.isInteger(m.z) ? String(m.z) : m.z.toFixed(2); h.max_zs_src = m.src; }
    const rr = ringR1R2(c.ring_r1, c.ring_r2); if (rr !== null) h.r1r2 = rr.toFixed(2);
    let zdb = num(board && board.zdb); if (zdb === null && board && board._ze !== undefined) zdb = num(board._ze);
    const r1r2 = num(E(c.r1r2) ? h.r1r2 : c.r1r2);
    if (zdb !== null && r1r2 !== null) h.zs = (zdb + r1r2).toFixed(2);
    const mx = num(E(c.max_zs) ? h.max_zs : c.max_zs), zs = num(E(c.zs) ? h.zs : c.zs);
    if (mx !== null && zs !== null) h.zs_status = zs > mx ? "fail" : zs > 0.8 * mx ? "warn" : "pass";
    return h;
  }

  function Rep() { this.items = []; }
  Rep.prototype.add = function (lvl, sec, where, msg, field) { this.items.push({ lvl, sec, where, msg, field }); };
  ["FAIL", "WARN", "BLANK"].forEach(l => Rep.prototype[l.toLowerCase()] = function (s, w, m, f) { this.add(l, s, w, m, f); });
  function need(rep, obj, keys, sec, where, prefix) { obj = obj || {};
    keys.forEach(k => { const v = obj[k]; if (E(v) || (Array.isArray(v) && !v.length)) rep.blank(sec, where, LABEL[k] || k, (prefix || "") + k); }); }
  const LABEL = { name: "name", address: "address", reason: "reason for report", dates: "inspection date(s)", premises: "description of premises",
    wiring_age: "estimated age of wiring", extent: "extent of installation covered", agreed_limitations: "agreed limitations", agreed_with: "limitations agreed with",
    general_condition: "general condition", date: "date", earthing: "earthing system", live_conductors: "live conductors", u0: "nominal voltage U0",
    ipf: "prospective fault current", ze: "Ze", means_of_earthing: "means of earthing", max_demand: "maximum demand",
    earthing_conductor_csa: "earthing conductor csa", bonding_csa: "main bonding csa", main_switch_bs: "main switch BS (EN)",
    main_switch_rating: "main switch rating", position: "position", description: "description", date_completed: "date completed",
    system: "earthing system", zdb: "Zdb", db_ref: "DB reference", db_location_type: "DB location & type", ref_method: "reference method",
    ocpd_bs: "OCPD BS (EN)", ocpd_type: "OCPD type", ocpd_rating: "OCPD rating", live_csa: "live csa", cpc_csa: "cpc csa", location: "location" };

  function checkCircuit(c, rep, sec, where, path, hb, board) {
    const w = `${where} cct ${c.no || "?"}`, P = path;
    if (/^\s*spare/i.test(String(c.description || ""))) return; // spare way – nothing connected
    need(rep, c, ["description", "ocpd_bs", "ocpd_type", "ocpd_rating", "live_csa", "cpc_csa"], sec, w, P);
    const zsV = E(c.zs) ? hb.zs : c.zs, mxV = E(c.max_zs) ? hb.max_zs : c.max_zs;
    const zs = num(zsV), mx = num(mxV);
    if (E(zsV)) rep.blank(sec, w, "Zs (measured or Zdb + R1+R2)", P + "zs");
    else if (zs !== null && mx !== null) {
      if (zs > mx) rep.fail(sec, w, `Zs ${zs} Ω exceeds max ${mx} Ω (411.4.4 / Table 41.3 – disconnection time not met)`, P + "zs");
      else if (zs > 0.8 * mx) rep.warn(sec, w, `Zs ${zs} Ω above 80% of max (${(0.8 * mx).toFixed(2)} Ω) – rule-of-thumb temperature correction (GN3)`, P + "zs");
    }
    if (E(mxV)) rep.blank(sec, w, "max permitted Zs (device not in lookup – enter it)", P + "max_zs");
    if (E(c.r1r2) && E(hb.r1r2) && E(c.r2)) rep.blank(sec, w, "R1+R2 or R2", P + "r1r2");
    if (!E(c.ring_r1) || !E(c.ring_rn) || !E(c.ring_r2)) {
      const r1 = num(c.ring_r1), rn = num(c.ring_rn), r2 = num(c.ring_r2);
      if (r1 !== null && rn !== null && Math.abs(r1 - rn) > 0.05) rep.warn(sec, w, `ring r1 ${r1} and rn ${rn} differ by more than 0.05 Ω (GN3)`, P + "ring_rn");
      if (r1 !== null && r2 !== null) { const live = num(c.live_csa), cpc = num(c.cpc_csa);
        if (live && cpc) { const ratio = r1 ? r2 / r1 : 0, exp = live / cpc;
          if (Math.abs(ratio - exp) > 0.2 * exp) rep.warn(sec, w, `ring r2/r1 = ${ratio.toFixed(2)}, expected ≈ ${exp.toFixed(2)} for ${live}/${cpc} mm²`, P + "ring_r2"); } }
    }
    const exp = expectedR1R2(c.live_csa, c.cpc_csa, c.length_m), m = num(c.r1r2);
    if (exp !== null && m !== null && exp > 0.05 && Math.abs(m - exp) / exp > 0.5) rep.warn(sec, w, `R1+R2 ${m} Ω vs expected ≈ ${exp} Ω from length/csa (>50% different)`, P + "r1r2");
    const v = num(c.ir_v), minIR = (c.selv || v === 250) ? 0.5 : 1.0;
    if (E(c.ir_v)) rep.blank(sec, w, "IR test voltage", P + "ir_v");
    else if (![250, 500, 1000].includes(v)) rep.warn(sec, w, `unusual IR test voltage ${v} V (Table 64)`, P + "ir_v");
    ["ir_ll", "ir_le"].forEach(k => { const val = c[k]; const lab = k === "ir_ll" ? "IR live–live" : "IR live–earth";
      if (E(val)) return rep.blank(sec, w, lab, P + k); if (isNA(val)) return;
      if (String(val).trim().startsWith("<")) return rep.fail(sec, w, `${lab} ${val} MΩ below range`, P + k);
      const n = num(val); if (n === null) return rep.warn(sec, w, `${lab} '${val}' not a number`, P + k);
      if (n < minIR) rep.fail(sec, w, `${lab} ${n} MΩ below minimum ${minIR} MΩ at ${v || 500} V (Table 64)`, P + k);
      else if (n < 2) rep.warn(sec, w, `${lab} ${n} MΩ passes but is below 2 MΩ – investigate (GN3)`, P + k); });
    if (E(c.polarity)) rep.blank(sec, w, "polarity", P + "polarity");
    else if (!tick(c.polarity)) rep.fail(sec, w, `polarity recorded as '${c.polarity}'`, P + "polarity");
    if (!E(c.rcd_idn) && !isNA(c.rcd_idn)) {
      const t = c.rcd_ms, styp = /S/.test(String(c.rcd_type || "").toUpperCase());
      if (E(t)) rep.blank(sec, w, "RCD disconnection time (ms)", P + "rcd_ms");
      else if (!isNA(t) && num(t) !== null) { const tv = num(t);
        if (String(t).trim().startsWith(">") || tv > (styp ? 500 : 300)) rep.fail(sec, w, `RCD ${t} ms exceeds ${styp ? 500 : 300} ms at IΔn (BS EN 61008/61009, 643.8)`, P + "rcd_ms");
        else if (styp && tv < 130) rep.warn(sec, w, `S-type RCD ${t} ms – below 130 ms, check device type`, P + "rcd_ms");
        else if ((num(c.rcd_idn) || 0) <= 30 && tv > 40) rep.warn(sec, w, `30 mA RCD at ${t} ms: OK at 1×IΔn, confirm ≤40 ms at 5×IΔn if relied on for additional protection (415.1.1)`, P + "rcd_ms"); }
      if (E(c.rcd_button)) rep.blank(sec, w, "RCD test button result", P + "rcd_button");
      else if (!tick(c.rcd_button) && !isNA(c.rcd_button)) rep.fail(sec, w, "RCD test button operation not satisfactory", P + "rcd_button");
    }
    const live = num(c.live_csa), rating = num(c.ocpd_rating);
    const ring = ["ring_r1", "ring_r2"].some(k => !E(c[k]) && !isNA(c[k]));
    if (live && rating) { let lim = { 1: 10, 1.5: 16, 2.5: ring ? 32 : 25, 4: 32, 6: 40, 10: 50, 16: 63 }[live];
      if (["100", "101", "102", "103"].includes(String(c.ref_method || "").trim()) && (live === 1.5 || live === 2.5)) lim = live === 1.5 ? 10 : (ring ? 32 : 16);
      if (lim && rating > lim) rep.warn(sec, w, `${live} mm² on a ${rating} A device looks undersized for ref. method ${c.ref_method || "?"} (Appendix 4 / 433.1)`, P + "live_csa"); }
    const desc = String(c.description || "").toLowerCase();
    const hasRCD = !E(c.rcd_idn) && !isNA(c.rcd_idn) && (num(c.rcd_idn) || 999) <= 30;
    if (!hasRCD && /socket|ring|light|shower|bath/.test(desc)) rep.warn(sec, w, "no 30 mA RCD – needed for sockets ≤32 A (411.3.3), domestic lighting (411.3.4), cables <50 mm in walls (522.6.202), bathrooms (701.411.3.3)", P + "rcd_idn");
    if (isTT(c, board) && (E(rcdIdn(c, board)))) rep.warn(sec, w, "TT circuit has no RCD recorded – automatic disconnection by overcurrent device is unlikely (411.5.2 / 411.5.3); code C2 if Zs exceeds the device-table maximum", P + "rcd_idn");
  }

  function parseDate(s) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim()); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; }

  /* Copy-down + board defaults exactly as certgen does, without touching the stored data */
  const COPY = ["wiring_type", "ref_method", "ocpd_bs", "ocpd_type", "ocpd_kA", "rcd_bs", "rcd_type", "rcd_idn", "rcd_rating", "ir_v", "polarity", "rcd_button", "afdd_button", "disconnection"];
  function effective(board) { const d = board.defaults || {}; let prev = {};
    return (board.circuits || []).map((c0, i) => { const c = Object.assign({}, c0);
      if (E(c.no)) c.no = String(i + 1);
      COPY.forEach(k => { if (["^", '"', "ditto"].includes(c[k])) c[k] = prev[k] || ""; else if (E(c[k]) && !E(d[k])) c[k] = d[k]; });
      prev = c; return c; }); }

  function validate(job) {
    const rep = new Rep(), t = job.cert_type;
    if (t === "PAT") return g.PATRules.validate(job);
    need(rep, job.client, ["name", "address"], t === "MW" ? "mw1" : "client", "Client", "client.");
    need(rep, job.installation, ["address"], t === "MW" ? "mw1" : "install", "Installation", "installation.");
    need(rep, job.inspector, ["name", "position", "date"], t === "MW" ? "mwdecl" : "decl", "Declaration", "inspector.");
    if (t === "MW") {
      const mw = job.minor_works || {}; need(rep, mw, ["description", "date_completed"], "mw1", "Part 1", "minor_works.");
      const e = job.earthing || {}; need(rep, e, ["system", "zdb"], "mw2", "Part 2", "earthing.");
      if (!e.earthing_conductor) rep.blank("mw2", "Part 2", "earthing conductor presence not confirmed", "earthing.earthing_conductor");
      const c = Object.assign({}, job.circuit || {}); if (E(c.no)) c.no = c.circuit_no || "";
      need(rep, c, ["db_ref", "db_location_type", "ref_method"], "mw3", "Part 3", "circuit.");
      const hb = hints(c, { zdb: e.zdb }); checkCircuit(c, rep, "mw4", "Part 4", "circuit.", hb);
      rep.items.forEach(i => { if (i.sec === "mw4" && /^circuit\.(description|ocpd_|live_csa|cpc_csa|max_zs)/.test(i.field || "")) i.sec = "mw3"; });
      const n = job.notifiable || {};
      if (n.is_notifiable === undefined || n.is_notifiable === null) rep.blank("partp", "Part P", "is the work notifiable? (yes/no)", "notifiable.is_notifiable");
      else if (n.is_notifiable) { rep.warn("partp", "Part P", "NOTIFIABLE WORK – not in a competent person scheme: Building Notice to Cornwall Council Building Control before work starts; record the reference");
        if (E(n.building_notice_ref)) rep.blank("partp", "Part P", "Building Notice reference", "notifiable.building_notice_ref"); }
      if (/(^|[^o] |[^a] )new circuit/.test(String(mw.description || "").toLowerCase()) && !/(no|not a) new circuit/.test(String(mw.description || "").toLowerCase()))
        rep.warn("mw1", "Part 1", "mentions a new circuit – a Minor Works certificate cannot be used for a new circuit (use an EIC)", "minor_works.description");
    } else if (t === "EICR") {
      need(rep, job.reason, ["reason", "dates"], "reason", "Section B", "reason.");
      need(rep, job.installation, ["premises", "wiring_age"], "install", "Section C", "installation.");
      need(rep, job.extent, ["extent", "agreed_limitations", "agreed_with"], "extent", "Section D", "extent.");
      need(rep, job.summary, ["general_condition"], "summary", "Section E", "summary.");
      need(rep, job.next_inspection, ["date", "reason"], "next", "Section F", "next_inspection.");
      need(rep, job.supply, ["earthing", "live_conductors", "u0", "ipf", "ze"], "supply", "Section I", "supply.");
      need(rep, job.particulars, ["means_of_earthing", "max_demand", "earthing_conductor_csa", "bonding_csa", "main_switch_bs", "main_switch_rating"], "partic", "Section J", "particulars.");
      need(rep, job.authoriser, ["name", "position", "date"], "decl", "Declaration (authorised by)", "authoriser.");
      const codes = new Set((job.observations || []).map(o => String(o.code || "").toUpperCase()));
      const auto = (codes.has("C1") || codes.has("C2")) ? "UNSATISFACTORY" : "SATISFACTORY";
      const ov = String((job.summary || {}).overall || "").toUpperCase();
      if (ov === "SATISFACTORY" && auto === "UNSATISFACTORY") rep.fail("summary", "Section E", "SATISFACTORY with C1/C2 observations recorded – must be UNSATISFACTORY", "summary.overall");
      if (codes.has("FI")) rep.warn("summary", "Section E", "FI observation recorded – advisory (does not change the overall result); investigate or justify before issue");
      const sp = job.supply || {}, ze = num(sp.ze), earth = String(sp.earthing || "").toUpperCase();
      if (ze !== null) { const lim = earth.includes("TN-C-S") ? 0.35 : earth === "TN-S" ? 0.8 : null;
        if (lim && ze > lim) rep.warn("supply", "Section I", `Ze ${ze} Ω higher than typical DNO maximum for ${earth} (${lim} Ω) – confirm with DNO`, "supply.ze"); }
      const pa = job.particulars || {};
      if (earth.includes("TN-C-S")) {
        if ((num(pa.bonding_csa) ?? 99) < 10) rep.warn("partic", "Section J", `main bonding ${pa.bonding_csa} mm² – PME normally needs ≥10 mm² (Table 54.8; 544.1.1)`, "particulars.bonding_csa");
        if ((num(pa.earthing_conductor_csa) ?? 99) < 16) rep.warn("partic", "Section J", `earthing conductor ${pa.earthing_conductor_csa} mm² – PME DNOs normally require ≥16 mm² (542.3)`, "particulars.earthing_conductor_csa");
      } else if ((num(pa.bonding_csa) ?? 99) < 6) rep.warn("partic", "Section J", `main bonding ${pa.bonding_csa} mm² below 6 mm² (544.1.1)`, "particulars.bonding_csa");
      (job.observations || []).forEach((o, i) => { if (!["C1", "C2", "C3", "FI"].includes(String(o.code || "").toUpperCase())) rep.fail("obs", `Observation ${i + 1}`, "choose a code C1/C2/C3/FI");
        if (E(o.text)) rep.blank("obs", `Observation ${i + 1}`, "observation text"); });
      const sched = job.inspection || {}, items = (g.LIB && g.LIB.inspection) || [];
      let blanks = 0; items.forEach(it => { if (it.kind !== "item") return; const v = sched[it.no];
        if (E(v)) blanks++;
        else if (["C1", "C2", "C3", "FI"].includes(String(v).toUpperCase()) && !(job.observations || []).some(o => String(o.ref || "").includes(it.no)))
          rep.warn("insp", "Schedule of inspection", `item ${it.no} coded ${v} but no observation references it (add 'Sch ${it.no}' to the observation ref)`); });
      if (blanks) rep.blank("insp", "Schedule of inspection", `${blanks} item(s) not marked`);
      (job.boards || []).forEach((b, bi) => { const where = `Board ${b.ref || bi + 1}`, sec = "boards", bp = `boards.${bi}.`;
        const bz = Object.assign({}, b); if (bi === 0) { if (E(bz.zdb)) bz.zdb = sp.ze; if (E(bz.ipf)) bz.ipf = sp.ipf; }
        need(rep, bz, ["ref", "location", "zdb", "ipf"], sec, where, bp);
        const ipf = num(bz.ipf);
        effective(b).forEach((c, ci) => { checkCircuit(c, rep, sec, where, `${bp}circuits.${ci}.`, hints(c, bz), b);
          const kA = num(c.ocpd_kA); if (ipf !== null && kA !== null && ipf > kA) rep.warn(sec, `${where} cct ${c.no}`, `Ipf ${ipf} kA exceeds device breaking capacity ${kA} kA (434.5.1)`, `${bp}circuits.${ci}.ocpd_kA`); });
        if (!(b.circuits || []).length) rep.blank(sec, where, "no circuits entered");
        if (!(b.spd_types || []).length && E(b.spd_not_fitted_reason)) rep.warn(sec, where, "no SPD – record reason/risk assessment (443.4) or raise an observation", bp + "spd_not_fitted_reason");
        if ((b.spd_types || []).length) rep.warn(sec, where, "SPD present – disconnect SPDs for IR testing or test at 250 V (643.3)");
        if (E(b.afdd) && E(b.afdd_not_fitted_reason)) rep.warn(sec, where, "AFDD not recorded – consider 421.1.7 (HMOs, sleeping accommodation, timber buildings); record reason if not fitted", bp + "afdd_not_fitted_reason");
        if (String(b.earthing || b.system || "").toUpperCase().startsWith("TT") && (E(b.electrode_ra) || String(b.electrode_ra || "").toLowerCase().startsWith("not recorded")))
          rep.warn(sec, where, "TT board: earth electrode type, location and resistance (RA) not recorded (542.1.2.3; 643.7)", bp + "electrode_ra"); });
      if (!(job.boards || []).length) rep.blank("boards", "Boards", "add at least one distribution board");
      const dn = parseDate((job.next_inspection || {}).date), di = parseDate((job.inspector || {}).date);
      if (dn && di) { const yrs = (dn - di) / (365.25 * 864e5), ten = String((job.installation || {}).tenure || "").toLowerCase(), prem = String((job.installation || {}).premises || "").toLowerCase();
        let maxy = ["rented", "rental", "let", "hmo"].includes(ten) ? 5 : 10, kind = maxy === 5 ? "rented dwelling" : "owner-occupied dwelling";
        if (prem.startsWith("industrial") || prem.startsWith("commercial")) {
          const rec = prem.startsWith("industrial") ? 3 : 5, kind2 = prem.startsWith("industrial") ? "industrial premises" : "commercial premises";
          if (yrs > rec + 0.05) rep.warn("next", "Section F", `next inspection ${yrs.toFixed(1)} years away – GN3 Table 3.2 recommends a maximum of ${rec} years for ${kind2}; longer interval recorded, confirm it is appropriate`, "next_inspection.date");
        } else if (yrs > maxy + 0.05) rep.fail("next", "Section F", `next inspection ${yrs.toFixed(1)} years away – maximum ${maxy} years for ${kind} (GN3 Table 3.2 / PRS Regs 2020)`, "next_inspection.date"); }
      else if ((job.next_inspection || {}).date) rep.warn("next", "Section F", "next inspection date must be dd/mm/yyyy", "next_inspection.date");
      const inst = job.instruments || {};
      if (!["multifunction", "continuity", "insulation", "efli", "rcd"].some(k => inst[k])) rep.blank("instr", "Test instruments", "serial/asset numbers", "instruments.multifunction");
    }
    return rep.items;
  }
  g.Rules = { num, isNA, tick, maxZs, ringR1R2, expectedR1R2, hints, validate, effective, parseDate, FUSE_04, FUSE_5, MCB_MULT };
})(typeof window !== "undefined" ? window : globalThis);
