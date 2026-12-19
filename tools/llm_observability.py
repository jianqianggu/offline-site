#!/usr/bin/env python3
"""LLM Observability Monitor - polls services, logs to SQLite/JSONL, generates status dashboard.

Read-only: performs GET-only health/readiness/catalog probes, never chat completions or model loads.
"""
from contextlib import closing
from html import escape
import json
import os
import socket
import sqlite3
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

CHECK_INTERVAL = int(os.environ.get("OBS_INTERVAL", "60"))
DB_PATH = Path(
    os.environ.get(
        "OBS_DB",
        os.path.expanduser("~/.local/share/llm-observability/status.db"),
    )
)
HTML_PATH = Path(
    os.environ.get(
        "OBS_HTML",
        os.path.expanduser("~/.local/share/llm-observability/status.html"),
    )
)
LOG_PATH = Path(
    os.environ.get(
        "OBS_LOG",
        os.path.expanduser("~/.local/share/llm-observability/status.jsonl"),
    )
)

def load_keys() -> Dict[str, str]:
    """Load API keys from environment or config files securely."""
    backend_key = ""
    bk_file = Path("~/.config/qwen35-server/api-key").expanduser()
    if bk_file.is_file():
        try:
            backend_key = bk_file.read_text(encoding="utf-8").strip()
        except Exception:
            pass

    return {"backend": backend_key}


KEYS = load_keys()
SPARK_MODEL = "DeepSeek V4.1 Flash Abliterated"


def spark_health_url():
    # Resolve the health endpoint on the monitor host. Never publish its address.
    try:
        import yaml
        cfg = yaml.safe_load((Path.home() / ".config/litellm/config.yaml").read_bytes())
        params = next(m["litellm_params"] for m in cfg["model_list"] if m["model_name"] == SPARK_MODEL)
        return params["api_base"].rstrip("/").removesuffix("/v1") + "/health"
    except Exception:  # Config may be absent or invalid during a reload.
        return None


SERVICES = [
    {
        "name": "LiteLLM Proxy",
        "url": "http://127.0.0.1:8000/health/readiness",
        "auth": None,
        "port": 8000,
        "role": "litellm",
    },
    {
        "name": "Ollama",
        "url": "http://127.0.0.1:11434/api/tags",
        "auth": None,
        "port": 11434,
        "role": "embeddings",
    },
    {
        "name": "Whisper Server",
        "url": "http://127.0.0.1:8001/healthz",
        "auth": None,
        "port": 8001,
        "role": "service",
    },
    {
        "name": "XTX model router",
        "url": "http://127.0.0.1:8082/health",
        "auth": None,
        "port": 8082,
        "role": "proxy",
        "unit": "xtx-model-router.service",
    },
    {
        "name": "llama-backend",
        "url": "http://127.0.0.1:8081/health",
        "auth": "backend",
        "port": 8081,
        "role": "backend",
        "unit": "llama-backend.service",
    },
    {"name": SPARK_MODEL, "role": "spark", "label": "2 × DGX Spark"},
    {"name": "Uncaged", "role": "passes", "label": "Public challenge API",
     "url": "https://offline.sg/models/uncaged/status"},
]

def db_init():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_PATH)
    c.executescript('''
        CREATE TABLE IF NOT EXISTS checks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts TEXT NOT NULL,
            target TEXT NOT NULL,
            kind TEXT NOT NULL,
            ok INTEGER NOT NULL,
            latency_ms INTEGER,
            detail TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_checks_ts ON checks(ts);
        CREATE INDEX IF NOT EXISTS idx_checks_target ON checks(target);
    ''')
    c.commit()
    c.close()

def db_record(target: str, kind: str, ok: bool, latency_ms: int, detail: str):
    c = sqlite3.connect(DB_PATH)
    c.execute(
        "INSERT INTO checks(ts,target,kind,ok,latency_ms,detail) VALUES(?,?,?,?,?,?)",
        (
            datetime.now(timezone.utc).isoformat(),
            target,
            kind,
            1 if ok else 0,
            latency_ms,
            detail,
        ),
    )
    c.commit()
    c.close()

def log_json(record: Dict[str, Any]):
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOG_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")

def check_tcp(port: int, timeout: float = 3.0) -> Tuple[bool, int, str]:
    """Plain TCP connection check without sending any byte/newline to avoid invalid HTTP traffic."""
    t0 = time.time()
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            pass
        return True, int((time.time() - t0) * 1000), "open"
    except Exception as e:
        return False, int((time.time() - t0) * 1000), str(e)

def check_http(url: str, auth_type: Optional[str] = None, timeout: float = 5.0) -> Tuple[bool, int, str, Optional[Any]]:
    """Perform read-only GET request and parse whole response JSON without truncation."""
    t0 = time.time()
    headers = {"User-Agent": "offline.sg status monitor/1.0"}
    if auth_type and KEYS.get(auth_type):
        headers["Authorization"] = f"Bearer {KEYS[auth_type]}"

    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read()  # Read whole response, never truncate before JSON parse
            parsed = None
            try:
                parsed = json.loads(body.decode("utf-8", errors="replace"))
            except Exception:
                pass
            return True, int((time.time() - t0) * 1000), f"HTTP {r.status}", parsed
    except urllib.error.HTTPError as e:
        return False, int((time.time() - t0) * 1000), f"HTTP {e.code}", None
    except Exception as e:
        return False, int((time.time() - t0) * 1000), str(e), None

def get_systemd_unit_state(unit: str) -> Tuple[str, str]:
    """Read-only check of systemd ActiveState and SubState (unprivileged)."""
    try:
        out = subprocess.check_output(
            ["systemctl", "show", "-p", "ActiveState", "-p", "SubState", "--value", unit],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=2.0,
        ).splitlines()
        active = out[0].strip() if len(out) > 0 else "unknown"
        sub = out[1].strip() if len(out) > 1 else "unknown"
        return active, sub
    except Exception:
        return "unknown", "unknown"

def poll_once() -> Dict[str, Any]:
    results = {"services": [], "ts": datetime.now(timezone.utc).isoformat()}
    for svc in SERVICES:
        role = svc["role"]
        port = svc.get("port")
        remote = port is None
        tcp_ok, tcp_lat, tcp_det = (None, 0, "") if remote else check_tcp(port)
        http_ok, http_lat, detail, parsed_body = False, 0, tcp_det, None
        state = "down"
        http_det = "No response"
        if tcp_ok or remote:
            url = spark_health_url() if role == "spark" else svc["url"]
            if url:
                http_ok, http_lat, http_det, parsed_body = check_http(
                    url, svc.get("auth"), timeout=4.0
                )
            detail = http_det if http_det.startswith("HTTP ") else "No response"

        # Evaluate exact health & standby states per contract
        if role == "spark":
            record_ok = http_ok and isinstance(parsed_body, dict) and parsed_body.get("status") == "ok"
            state = "ok" if record_ok else "down"
            detail = "Inference server ready" if record_ok else "Health check failed"
        elif role == "passes":
            data = parsed_body if isinstance(parsed_body, dict) else {}
            seats, problem = data.get("seats"), data.get("problem")
            record_ok = bool(http_ok and isinstance(seats, dict) and
                             isinstance(seats.get("available"), int) and
                             isinstance(problem, dict) and problem.get("title"))
            state = "ok" if record_ok else "down"
            detail = "Daily problem available" if record_ok else "Challenge unavailable"
        elif role == "embeddings":
            models = parsed_body.get("models") if isinstance(parsed_body, dict) else None
            if http_ok and isinstance(models, list):
                names = [m.get("name") for m in models if isinstance(m, dict)]
                record_ok = "bge-small-en-v1.5-f16.gguf:latest" in names
                state = "ok" if record_ok else "degraded"
                detail = "Embedding model listed" if record_ok else "Online · embedding model missing"
            else:
                record_ok = False
                detail = "Model catalog unavailable"
        elif role == "litellm":
            # HTTP 200 readiness must require actual status healthy
            if (
                http_ok
                and isinstance(parsed_body, dict)
                and parsed_body.get("status") == "healthy"
            ):
                state = "ok"
                detail = "healthy"
                record_ok = True
            else:
                state = "down"
                detail = http_det or "not healthy"
                record_ok = False

        elif role == "proxy":
            # Proxy inactive is always service down
            if http_ok:
                state = "ok"
                if isinstance(parsed_body, dict) and parsed_body.get("loaded_model"):
                    detail = f"Loaded {Path(str(parsed_body['loaded_model'])).name}"
                else:
                    detail = "idle (no model loaded)"
                record_ok = True
            else:
                state = "down"
                detail = "service down" if not tcp_ok else http_det
                record_ok = False

        elif role == "backend":
            # Backend unit: port open vs port closed
            if tcp_ok:
                if http_ok and isinstance(parsed_body, dict) and parsed_body.get("status") == "ok":
                    state = "ok"
                    detail = "ready"
                    record_ok = True
                else:
                    state = "down"
                    detail = http_det
                    record_ok = False
            else:
                # Port closed: inspect read-only systemd unit state
                unit = svc.get("unit", "")
                active_state, sub_state = get_systemd_unit_state(unit) if unit else ("unknown", "unknown")
                if active_state == "failed" or sub_state == "failed":
                    state = "down"
                    detail = f"unit failed ({sub_state})"
                    record_ok = False
                elif active_state == "inactive":
                    state = "standby"
                    detail = "standby (inactive)"
                    record_ok = True
                else:
                    state = "standby"
                    detail = f"standby ({active_state}/{sub_state})"
                    record_ok = True

        else:  # Whisper
            if http_ok:
                state = "ok"
                record_ok = True
            else:
                state = "down"
                record_ok = False

        if state == "down" and not detail.startswith("HTTP ") and role in {"litellm", "proxy", "backend", "service"}:
            detail = "Health check failed"
        db_record(
            svc["name"],
            "http" if tcp_ok or remote else "tcp",
            record_ok,
            http_lat if tcp_ok or remote else tcp_lat,
            detail,
        )
        results["services"].append({
            "name": svc["name"],
            "port": port,
            "label": svc["label"] if remote else f":{port}",
            "state": state,
            "tcp_ok": tcp_ok,
            "http_ok": http_ok,
            "latency_ms": http_lat if tcp_ok or remote else tcp_lat,
            "detail": detail,
        })

    log_json(results)
    return results

ACTIONS = {
    "LiteLLM Proxy": "Check proxy readiness before retrying API requests.",
    "Ollama": "Restore the Ollama model catalog and verify the embedding route.",
    "Whisper Server": "Check the transcription service before retrying audio uploads.",
    "XTX model router": "Check the local model router and its upstream connection.",
    "llama-backend": "Check the inference process and available GPU memory.",
    SPARK_MODEL: "Check both Spark workers and verify the inference server is ready.",
    "Uncaged": "Check the public challenge endpoint and its connection to the pass service.",
}


def render_html(latest: Dict[str, Any]):
    names = tuple(s["name"] for s in latest["services"])
    with closing(sqlite3.connect(DB_PATH)) as c:
        placeholders = ",".join("?" for _ in names)
        rows = c.execute(
            f"SELECT ts,target,kind,ok,latency_ms FROM checks WHERE target IN ({placeholders}) "
            "ORDER BY id DESC LIMIT 240", names
        ).fetchall()

    items = []
    for svc in latest["services"]:
        if svc["state"] in {"down", "degraded"}:
            name = svc["name"]
            action = ACTIONS[name]
            if name == "Ollama" and svc["state"] == "degraded":
                action = "Restore bge-small-en-v1.5-f16 in Ollama and verify embeddings."
            items.append(f'<li><strong>{escape(name)}</strong> {escape(action)}</li>')
    actions = "<ul>" + "".join(items) + "</ul>" if items else "<p>No open items.</p>"

    cards = ""
    for svc in latest["services"]:
        st = svc["state"]
        cards += f'''<div class="card {st}">
<h3>{escape(svc["name"])}</h3>
<div class="port">{escape(svc["label"])}</div>
<div class="status">{st.upper()}</div>
<div class="lat">{svc["latency_ms"]} ms</div>
<div class="det">{escape(svc["detail"])}</div>
</div>'''

    spark = ""
    for ts, target, kind, ok, lat in reversed(rows):
        cls = "g" if ok else "r"
        spark += f'<span class="dot {cls}" title="{escape(ts)} {escape(target)} {escape(kind)} {lat}ms"></span>'

    html = f'''<!doctype html>
<html lang="en">
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta charset="utf-8">
<meta http-equiv="refresh" content="60">
<title>LLM Observability</title>
<style>
body{{font-family:-apple-system,system-ui,sans-serif;background:#0d1117;color:#c9d1d9;max-width:1080px;margin:24px auto;padding:0 18px;}}
a{{color:#79c0ff;}} h2{{font-size:19px;margin:24px 0 10px;}} h1{{font-size:26px;margin:20px 0 6px;}}
.actions{{border-left:3px solid #d29922;background:#161b22;padding:12px 16px;border-radius:4px;line-height:1.5;}}
.actions p,.actions ul{{margin:0;}} .actions ul{{padding-left:18px;}} .actions strong{{margin-right:8px;}}
.actions.clear{{border-color:#2ea043;}}
h1{{color:#58a6ff;}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,235px),1fr));gap:12px;margin:16px 0;}}
.card{{background:#161b22;border:1px solid #30363d;border-radius:8px;padding:12px;}}
.card.ok{{border-color:#2ea043;}}
.card.degraded,.card.standby{{border-color:#d29922;background:#18160f;}}
.card.down{{border-color:#da3633;background:#1c0e0e;}}
.card h3{{margin:0 0 4px 0;font-size:14px;}}
.port{{color:#8b949e;font-size:12px;}}
.status{{font-weight:bold;font-size:13px;margin:4px 0;}}
.card.ok .status{{color:#3fb950;}}
.card.degraded .status,.card.standby .status{{color:#e3b341;}}
.card.down .status{{color:#f85149;}}
.lat{{color:#8b949e;font-size:12px;}}
.det{{color:#a4afbd;font-size:12px;overflow-wrap:anywhere;}}
.spark{{display:flex;flex-wrap:wrap;gap:2px;margin:12px 0;}}
.dot{{width:8px;height:18px;border-radius:2px;}}
.dot.g{{background:#3fb950;}}
.dot.r{{background:#f85149;}}
.ts{{color:#a4afbd;font-size:13px;margin-top:8px;}}
</style>
</head>
<body>
<nav><a href="/llm/">Models</a> · <a href="/uncaged/">Uncaged availability and speed</a></nav>
<h1>LLM Observability</h1>
<div class="ts">Checked {escape(latest["ts"][:19].replace("T", " "))} UTC</div>
<h2>Action items</h2>
<div class="actions{'' if items else ' clear'}">{actions}</div>
<h2>Services</h2>
<div class="grid">{cards}</div>
<h2>Recent history · last {len(rows)} checks</h2>
<div class="ts">Green means healthy or on standby. Red means a check needs attention.</div>
<div class="spark">{spark}</div>
</body>
</html>'''

    HTML_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = HTML_PATH.with_suffix(".tmp")
    tmp.write_text(html, encoding="utf-8")
    tmp.replace(HTML_PATH)

def main():
    db_init()
    print(
        f"[obs] starting, interval={CHECK_INTERVAL}s db={DB_PATH} html={HTML_PATH}",
        flush=True,
    )
    while True:
        try:
            r = poll_once()
            render_html(r)
            up = sum(1 for s in r["services"] if s["state"] in {"ok", "standby"})
            total = len(r["services"])
            print(f"[obs] {r['ts']} {up}/{total} operational", flush=True)
        except Exception as e:
            print(f"[obs] error: {e}", flush=True)
        time.sleep(CHECK_INTERVAL)

if __name__ == "__main__":
    main()
