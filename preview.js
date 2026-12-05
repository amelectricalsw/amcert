/* In-app preview: renders the SAME templates the office uses (certgen, via Nunjucks) after the same automatic fills. */
(function (g) {
  let env;
  function getEnv() { if (env) return env; const T = g.TPL.templates;
    const Loader = nunjucks.Loader.extend({ getSource: name => ({ src: T[name], path: name, noCache: false }) });
    env = new nunjucks.Environment(new Loader(), { autoescape: true });
    const EMPTY = v => v === undefined || v === null || v === "";
    env.addFilter("d", (v, dash) => EMPTY(v) ? (dash === undefined ? "" : dash) : v);
    env.addFilter("max", a => Math.max.apply(null, a));
    env.addFilter("endswith", (s, x) => String(s).endsWith(x));
    env.addFilter("lastdigit", s => /\d$/.test(String(s)));
    env.addFilter("selectattr", (arr, attr, op, vals) => (arr || []).filter(o => op === "in" ? vals.includes(String(o[attr] || "").toUpperCase()) : !!o[attr]));
    env.addFilter("list", a => Array.from(a || []));
    return env; }
  const R = () => g.Rules, E = v => v === undefined || v === null || v === "";
  function fillBoard(b, supply, bi) { const r = R(); b._auto = b._auto || [];
    if (E(b.zdb) && bi === 0 && !E(supply.ze)) { b.zdb = supply.ze; b._auto.push("zdb"); }
    if (E(b.ipf) && bi === 0 && !E(supply.ipf)) { b.ipf = supply.ipf; b._auto.push("ipf"); }
    const eff = r.effective(b); b.circuits = b.circuits.map((c0, ci) => { const c = eff[ci]; const au = c._auto = [];
      if (E(c0.no)) au.push("no");
      const m = r.maxZs(c.ocpd_bs, c.ocpd_type, c.ocpd_rating, c.disconnection || "0.4"); c._maxzs_src = m.src;
      if (E(c.max_zs) && m.z !== null && m.z !== undefined) { c.max_zs = m.z.toFixed(2); au.push("max_zs"); }
      if (E(c.r1r2) && !E(c.ring_r1) && !E(c.ring_r2)) { const v = r.ringR1R2(c.ring_r1, c.ring_r2); if (v !== null) { c.r1r2 = v.toFixed(2); au.push("r1r2"); } }
      const zdb = r.num(b.zdb), rr = r.num(c.r1r2); if (zdb !== null && rr !== null) { const z = Math.round((zdb + rr) * 100) / 100; c._zs_calc = z; if (E(c.zs)) { c.zs = z.toFixed(2); au.push("zs"); } }
      return c; }); }
  function autofill(job) { if (job.cert_type === "PAT") { g.PATRules.normalise(job); return; } if (job.cert_type === "EICR") { job.supply = job.supply || {}; (job.boards || []).forEach((b, bi) => fillBoard(b, job.supply, bi));
      const codes = new Set((job.observations || []).map(o => String(o.code || "").toUpperCase())); const s = job.summary = job.summary || {};
      if (E(s.overall)) s.overall = codes.has("C1") || codes.has("C2") ? "UNSATISFACTORY" : "SATISFACTORY"; job.section_k = job.section_k || {}; if (!(job.observations || []).length) job.section_k.no_remedial = true; }
    else { const mw = job.circuit = job.circuit || {}; const b = { ref: mw.db_ref, zdb: (job.earthing || {}).zdb, circuits: [mw] }; fillBoard(b, {}, 1); job.circuit = b.circuits[0]; if (E(job.circuit.no)) job.circuit.no = mw.circuit_no || ""; } }
  function html(data, opt) { const job = JSON.parse(JSON.stringify(data)); autofill(job);
    const issues = R().validate(data); const counts = { FAIL: 0, WARN: 0, BLANK: 0, AUTO: 0 }; issues.forEach(i => counts[i.lvl] = (counts[i.lvl] || 0) + 1);
    const title = job.cert_type === "MW" ? "Minor Electrical Installation Works Certificate" : job.cert_type === "PAT" ? "Portable Appliance Test Certificate" : "Electrical Installation Condition Report";
    const P = g.PATRules, patx = job.cert_type === "PAT" ? { pat_pages: P.pages(job), pat_counts: P.counts(job), pat_failed: (job.pat.items || []).filter(r => String(r.result || "").toUpperCase() === "FAIL"), pat_env_label: P.envLabel(job.pat.environment) } : {};
    let body; try { body = getEnv().render(job.cert_type === "MW" ? "minor_works.html" : job.cert_type === "PAT" ? "pat.html" : "eicr.html", Object.assign({ job, c: g.TPL.company, cert_no: "DRAFT – number on issue", sample: false, logo: new URL("logo.png", location.href).href, items: g.TPL.items, title, counts }, patx)); }
    catch (e) { body = `<pre style="color:red;white-space:pre-wrap">Preview error: ${String(e.message || e)}</pre>`; }
    body = body.replace(/<link[^>]*base\.css[^>]*>/g, "");
    const css = g.TPL.templates["base.css"].replace(/@page[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, "");
    const extra = `body{background:#777;padding:12px 0}body>*{}.pv-doc{background:#fff;width:200mm;margin:0 auto;padding:9mm;box-shadow:0 2px 12px rgba(0,0,0,.5)}.pb{margin-top:9mm;border-top:3px dashed #999;padding-top:9mm}.pv-doc .land{width:277mm;margin-left:-38.5mm;background:#fff;padding:4mm;box-shadow:0 2px 12px rgba(0,0,0,.5)}
      .pv-ban{position:sticky;top:0;z-index:9;background:#fff3c4;color:#5a3d00;font:600 13px -apple-system,sans-serif;padding:8px 10px;text-align:center;border-bottom:1px solid #d9b94d}.wm{display:none}
      @media print{body{background:#fff;padding:0}.pv-doc{box-shadow:none;width:auto;padding:0}.pv-ban{display:none}.pb{border:0;margin:0;padding:0;break-before:page}}`;
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{font-family:-apple-system,"SF Pro Text","Inter",Arial,sans-serif}${extra}</style></head><body>
      <div class="pv-ban">DRAFT PREVIEW – not issued. Blue values are calculated automatically. Checks: ${counts.FAIL} fail · ${counts.BLANK} missing · ${counts.WARN} warning</div><div class="pv-doc">${body}</div></body></html>`; }
  g.Preview = { html, autofill };
})(window);
