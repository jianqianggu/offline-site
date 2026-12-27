# offline.sg

GitHub Pages source for https://offline.sg.

- `/` is the Offline Model Company terminal console (`index.html`, `styles.css`, `favicon.svg`, `fonts/`).
- `/uncaged/` offers six hours of DeepSeek V4.1 Flash Abliterated API access for solving a daily Python challenge. Python runs in a sandboxed browser worker. The separate pass service at `/models/uncaged/` grades answers, reports live decode speed and issues model-scoped keys.
- `/maps/` is pulled at build time from [jianqianggu/singapore-3d-map](https://github.com/jianqianggu/singapore-3d-map).
- `/operators/` is the public operator walkthrough. Serve the site with the map checkout at `/maps/` for the shared fare calculator and sample trip. Trial rates stay in page memory. Walkthrough requests are copied or shared by the visitor with their own contact. The site has no form inbox.
- `/llm/` is the LLM endpoints and status page. `llm/endpoints.json` and `llm/status.html`
  are regenerated on the GPU server by `~/.config/litellm/update_gh_pages.py`
  (user timer `llm-ghpages-sync`), which commits here at most hourly; each push redeploys the site.
- `tools/` holds the GPU server's monitoring scripts (`llm_observability.py`, run by the
  `llm-observability` user service). It is not published.
- `/models` (LiteLLM API) is served by the
  `offline-router` Cloudflare Worker through a Cloudflare Tunnel to the GPU server, not by this repo.

The old address https://jianqianggu.github.io/llm/ redirects here; the
[jianqianggu/llm](https://github.com/jianqianggu/llm) repo is archived.

The Python editor is bundled locally. To rebuild after changing `tools/uncaged-editor/editor.js`, run `npm ci` and `npm run build` in that folder. Commit the generated JS and license notices under `uncaged/`. The page loads status once on open and on manual refresh.

### Charter example

The operator and passenger demos share the map repository's hourly rates and flat long-trip rule. A trial change on the operator page stays in that tab. The schedule preview uses the trip minutes entered, including any stops or loading time the operator allows. It adds the empty drive to each pickup and a buffer per pickup. A suggested time keeps the proposed trip on its original day. It has no connection to a live roster.

Run `node --test tools/schedule.test.mjs` for the gap and overnight checks.
