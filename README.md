# AM Certs – iPad certificate app (AM Electrical (SW) Ltd)

Offline-first web app (PWA) for filling in **EICR** and **Minor Works** certificates on site
(BS 7671:2018+A4:2026). Live: https://amelectricalsw.github.io/amcert/

* Everything is saved on the iPad (IndexedDB) every few seconds. Customer data only leaves the iPad when
  you tap **Submit**, which emails the certificate data (certgen JSON) to the office for Tom's review.
* Nothing is issued from the app – the office generator (`certgen.py`) makes the PDF after approval.
* No customer data is stored in this repository.

Install on iPad: open the link in **Safari → Share → Add to Home Screen**.

Files: `index.html`, `app.js` (UI), `rules.js` (same checks as certgen), `preview.js` + `data/templates.js`
(same templates as the office PDFs, rendered with Nunjucks), `store.js` (IndexedDB), `sw.js` (offline).
Rebuild templates after changing the office templates: `python3 tools/build_templates.py`.
Bump `CACHE` in `sw.js` and `VERSION` in `app.js` on every release.
