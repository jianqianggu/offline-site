# offline.sg

GitHub Pages source for https://offline.sg.

- `/` is `index.html`.
- `/maps/` is pulled at build time from [jianqianggu/singapore-3d-map](https://github.com/jianqianggu/singapore-3d-map).
- `/llm/` is the LLM endpoints and status page. `llm/endpoints.json` and `llm/status.html`
  are regenerated on the GPU server by `~/.config/litellm/update_gh_pages.py`
  (user timer `llm-ghpages-sync`), which commits here at most hourly; each push redeploys the site.
- `tools/` holds the GPU server's monitoring scripts (`llm_observability.py`, run by the
  `llm-observability` user service). It is not published.
- `/models` (LiteLLM API) and `/unsloth` (redirect to unsloth.offline.sg) are served by the
  `offline-router` Cloudflare Worker through a Cloudflare Tunnel to the GPU server, not by this repo.

The old address https://jianqianggu.github.io/llm/ redirects here; the
[jianqianggu/llm](https://github.com/jianqianggu/llm) repo is archived.
