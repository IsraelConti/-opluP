import asyncio
import json
import os
from typing import Any, Dict, Optional

from google import genai
from google.genai import types
from openai import OpenAI

from database import (
    add_globe_message,
    get_globe,
    get_globe_messages,
    get_settings,
)


def _use_openai(provider: str, model: str) -> bool:
    return "openai" in provider.lower() or model.startswith("gpt-")


def _get_gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY no está definida en el entorno (.env). Configúrala antes de ejecutar."
        )
    return genai.Client(api_key=api_key)


def _get_openai_client() -> OpenAI:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "OPENAI_API_KEY no está definida en el entorno (.env). Obtenla en https://platform.openai.com/api-keys"
        )
    return OpenAI(api_key=api_key)


async def invoke_octopus_json(system_instruction: str, prompt: str) -> Dict[str, Any]:
    cfg = get_settings()

    if _use_openai(cfg["provider"], cfg["model"]):
        client = _get_openai_client()

        def _call_oai() -> str:
            resp = client.chat.completions.create(
                model=cfg["model"] if cfg["model"].startswith("gpt-") else "gpt-4o-mini",
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": prompt},
                ],
            )
            return resp.choices[0].message.content or "{}"

        raw = await asyncio.to_thread(_call_oai)
        return json.loads(raw)

    client = _get_gemini_client()

    def _call_gem() -> str:
        resp = client.models.generate_content(
            model=cfg["model"],
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
            ),
        )
        return resp.text or "{}"

    raw = await asyncio.to_thread(_call_gem)
    return json.loads(raw)


async def invoke_octopus_text(system_instruction: str, prompt: str) -> str:
    cfg = get_settings()

    if _use_openai(cfg["provider"], cfg["model"]):
        client = _get_openai_client()

        def _call_oai() -> str:
            resp = client.chat.completions.create(
                model=cfg["model"] if cfg["model"].startswith("gpt-") else "gpt-4o-mini",
                messages=[
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": prompt},
                ],
            )
            return resp.choices[0].message.content or ""

        return await asyncio.to_thread(_call_oai)

    client = _get_gemini_client()

    def _call_gem() -> str:
        resp = client.models.generate_content(
            model=cfg["model"],
            contents=prompt,
            config=types.GenerateContentConfig(system_instruction=system_instruction),
        )
        return resp.text or ""

    return await asyncio.to_thread(_call_gem)


async def invoke_isolated_globe(
    globe_id: str, prompt: str, run_id: Optional[str] = None
) -> str:
    globe = get_globe(globe_id)
    if not globe:
        raise ValueError(f"Globo {globe_id} no encontrado.")

    cfg = get_settings()
    add_globe_message(globe_id, "user", prompt, run_id)
    history = get_globe_messages(globe_id)[-12:]
    sys_inst = f"{globe['system_prompt']}\n[Nodo: {globe['name']} | Cuenta Compartida: {cfg['profile_name']}]"

    if _use_openai(cfg["provider"], cfg["model"]):
        client = _get_openai_client()
        msgs = [{"role": "system", "content": sys_inst}] + [
            {"role": "assistant" if m["role"] == "assistant" else "user", "content": m["content"]}
            for m in history
        ]

        def _call_oai() -> str:
            resp = client.chat.completions.create(
                model=cfg["model"] if cfg["model"].startswith("gpt-") else "gpt-4o-mini",
                messages=msgs,  # type: ignore
            )
            return resp.choices[0].message.content or "Sin respuesta."

        output_text = await asyncio.to_thread(_call_oai)
        add_globe_message(globe_id, "assistant", output_text, run_id)
        return output_text

    client = _get_gemini_client()
    contents = [
        types.Content(
            role="model" if m["role"] == "assistant" else "user",
            parts=[types.Part.from_text(text=m["content"])],
        )
        for m in history
    ]

    def _call_gem() -> str:
        resp = client.models.generate_content(
            model=cfg["model"],
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=sys_inst),
        )
        return resp.text or "Sin respuesta."

    output_text = await asyncio.to_thread(_call_gem)
    add_globe_message(globe_id, "assistant", output_text, run_id)
    return output_text
