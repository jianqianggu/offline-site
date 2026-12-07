# offline.sg

GitHub Pages source for https://offline.sg.

- `/` is `index.html` in this repo.
- `/llm/` is copied from [jianqianggu/llm](https://github.com/jianqianggu/llm) on every push here and hourly.
- `/models` (LiteLLM API) and `/unsloth` (redirect to unsloth.offline.sg) are served by the `offline-router` Cloudflare Worker through a Cloudflare Tunnel to the GPU server, not by this repo.

To move to another host, serve this folder plus the llm repo under `llm/`, and point the Worker or DNS at it.
