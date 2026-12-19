# offline.sg

GitHub Pages source for https://offline.sg.

- `/` is the Offline Model Company terminal console (`index.html`, `styles.css`, `favicon.svg`, `fonts/`).
- `/uncaged/` is the dual-DGX Spark page for hosting Abliterated V4.1 (`uncaged/index.html`).
- `/maps/` is pulled at build time from [jianqianggu/singapore-3d-map](https://github.com/jianqianggu/singapore-3d-map).
- `/llm/` is the LLM endpoints and status page. `llm/endpoints.json` and `llm/status.html`
  are regenerated on the GPU server by `~/.config/litellm/update_gh_pages.py`
  (user timer `llm-ghpages-sync`), which commits here at most hourly; each push redeploys the site.
- `tools/` holds the GPU server's monitoring scripts (`llm_observability.py`, run by the
  `llm-observability` user service). It is not published.
- `/models` (LiteLLM API) is served by the
  `offline-router` Cloudflare Worker through a Cloudflare Tunnel to the GPU server, not by this repo.

The old address https://jianqianggu.github.io/llm/ redirects here; the
[jianqianggu/llm](https://github.com/jianqianggu/llm) repo is archived.
