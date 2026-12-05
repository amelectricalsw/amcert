# AM Certs – iPad certificate app (AM Electrical (SW) Ltd)

Offline-first web app (PWA) for filling in **EICR**, **Minor Works** and **PAT (portable appliance test)** certificates on site
(BS 7671:2018+A4:2026). Live: https://amelectricalsw.github.io/amcert/

* Everything is saved on the iPad (IndexedDB) every few seconds. Customer data only leaves the iPad when
  you tap **Submit**, which emails the certificate data (certgen JSON) to the office for Tom's review.
* Nothing is issued from the app – the office generator (`certgen.py`) makes the PDF after approval.
* No customer data is stored in this repository.

Install on iPad: open the link in **Safari → Share → Add to Home Screen**.

Files: `index.html`, `app.js` (UI), `rules.js` (same checks as certgen), `pat.js` (PAT rules – mirrors `pat_rules.py` in certgen; keep the two in step), `preview.js` + `data/templates.js`
(same templates as the office PDFs, rendered with Nunjucks), `store.js` (IndexedDB), `sw.js` (offline).
Rebuild templates after changing the office templates: `python3 tools/build_templates.py`.
Bump `CACHE` in `sw.js` and `VERSION` in `app.js` on every release.

**v1.1.0 – PAT certificates:** appliance table with auto IDs (AME-001…), class / fuse pickers, keypad quick keys (>999, 1999, NA, <0.01, PASS/FAIL, + Row), pass/fail hints from the readings, remembered descriptions and PAT tester, next test date by environment, re-test copy of the previous appliance list. Offline, same submit flow.
