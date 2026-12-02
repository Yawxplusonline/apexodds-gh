"""
Real-Time Push Alert Dispatcher (Telegram Bot API + Discord Rich Embed Webhooks)
with deduplication cooldown and live alert history log.
"""

from __future__ import annotations

import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

import httpx


def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S GMT")


class AlertNotifier:
    def __init__(self) -> None:
        self.history: deque[dict[str, Any]] = deque(maxlen=60)
        self._dedupe_cache: dict[str, float] = {}

    async def dispatch_alert(
        self,
        title: str,
        body_lines: list[str],
        config: dict[str, Any],
        dedupe_key: str | None = None,
        cooldown_sec: float = 180.0,
        force: bool = False,
    ) -> dict[str, Any]:
        now = time.time()
        if dedupe_key and not force:
            last = self._dedupe_cache.get(dedupe_key, 0.0)
            if (now - last) < cooldown_sec:
                return {"sent": False, "reason": "COOLDOWN"}
            self._dedupe_cache[dedupe_key] = now

        tg_token = (config.get("telegramBotToken") or "").strip()
        tg_chat = (config.get("telegramChatId") or "").strip()
        discord_url = (config.get("discordWebhookUrl") or "").strip()

        channels_attempted: list[str] = []
        results: list[dict[str, Any]] = []

        plain_text = f"⚡ {title}\n" + "\n".join(body_lines)

        async with httpx.AsyncClient(timeout=8.0) as client:
            if tg_token and tg_chat:
                channels_attempted.append("Telegram")
                try:
                    resp = await client.post(
                        f"https://api.telegram.org/bot{tg_token}/sendMessage",
                        json={"chat_id": tg_chat, "text": plain_text, "parse_mode": "HTML"},
                    )
                    results.append({"channel": "Telegram", "ok": resp.status_code == 200, "status": resp.status_code})
                except Exception as exc:
                    results.append({"channel": "Telegram", "ok": False, "error": str(exc)})

            if discord_url:
                channels_attempted.append("Discord")
                try:
                    embed = {
                        "title": f"⚡ {title}",
                        "description": "\n".join(body_lines),
                        "color": 1096065,  # Emerald green
                        "footer": {"text": f"ApexOdds GH Mission Machine • {_utc_hms()}"},
                    }
                    resp = await client.post(discord_url, json={"embeds": [embed]})
                    results.append({"channel": "Discord", "ok": resp.status_code in (200, 204), "status": resp.status_code})
                except Exception as exc:
                    results.append({"channel": "Discord", "ok": False, "error": str(exc)})

        if not channels_attempted:
            entry = {
                "id": f"alrt-{int(now * 1000)}",
                "ts": _utc_hms(),
                "title": title,
                "summary": body_lines[0] if body_lines else "",
                "channels": ["In-App Terminal"],
                "status": "LOCAL_LOGGED",
            }
            self.history.appendleft(entry)
            return {"sent": True, "mode": "LOCAL_ONLY", "entry": entry}

        all_ok = any(r.get("ok") for r in results)
        entry = {
            "id": f"alrt-{int(now * 1000)}",
            "ts": _utc_hms(),
            "title": title,
            "summary": body_lines[0] if body_lines else "",
            "channels": channels_attempted,
            "status": "DELIVERED" if all_ok else "FAILED",
            "details": results,
        }
        self.history.appendleft(entry)
        return {"sent": all_ok, "results": results, "entry": entry}
