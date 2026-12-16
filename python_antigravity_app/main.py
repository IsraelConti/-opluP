import asyncio
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ai_client import invoke_isolated_globe
from chatgpt_bridge import chatgpt_bridge
from database import (
    add_globe_message,
    create_globe,
    delete_globe,
    get_globe,
    get_globe_messages,
    get_globes,
    get_settings,
    init_database,
    list_local_artifacts,
    update_globe,
    update_settings,
)
from jellyfish_swarm import swarm_engine
from octopus_brain import handle_user_order

load_dotenv()
init_database()

app = FastAPI(title="OCTO-FLOW AI Local (FastAPI + Playwright)")
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

ws_clients: List[WebSocket] = []


async def broadcast(event: str, data: Any) -> None:
    payload = {"event": event, "data": data}
    dead: List[WebSocket] = []
    for ws in ws_clients:
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        if ws in ws_clients:
            ws_clients.remove(ws)


swarm_engine.set_broadcaster(broadcast)


class ChatRequest(BaseModel):
    message: str


class GlobeRequest(BaseModel):
    name: str
    role: str = "Agente especializado"
    system_prompt: str = "Responde en español con precisión."
    accent_color: str = "#22d3ee"
    icon: str = "sparkles"


class ChatGptLoginRequest(BaseModel):
    email: str
    password: str


class ChatGptVerifyRequest(BaseModel):
    code: str


@app.on_event("shutdown")
async def on_shutdown() -> None:
    await chatgpt_bridge.close_all()


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    ws_clients.append(ws)
    await ws.send_json({"event": "snapshot", "data": swarm_engine.build_snapshot()})
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        if ws in ws_clients:
            ws_clients.remove(ws)


@app.get("/api/state")
async def get_state() -> Dict[str, Any]:
    return swarm_engine.build_snapshot()


@app.post("/api/chat")
async def post_chat(req: ChatRequest) -> Dict[str, bool]:
    asyncio.create_task(handle_user_order(req.message))
    return {"ok": True}


@app.get("/api/settings")
async def api_get_settings() -> Dict[str, Any]:
    return get_settings()


@app.put("/api/settings")
async def api_update_settings(patch: Dict[str, Any]) -> Dict[str, Any]:
    updated = update_settings(patch)
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return updated


@app.get("/api/globes")
async def api_get_globes() -> List[Dict[str, Any]]:
    return get_globes()


@app.post("/api/globes")
async def api_create_globe(req: GlobeRequest) -> Dict[str, Any]:
    g = create_globe(req.model_dump())
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return g


@app.put("/api/globes/{globe_id}")
async def api_update_globe(globe_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    g = update_globe(globe_id, patch)
    if not g:
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return g


@app.delete("/api/globes/{globe_id}")
async def api_delete_globe(globe_id: str) -> Dict[str, bool]:
    await chatgpt_bridge.close_globe_context(globe_id)
    if not delete_globe(globe_id):
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"ok": True}


@app.get("/api/globes/{globe_id}/messages")
async def api_globe_messages(globe_id: str) -> List[Dict[str, Any]]:
    return get_globe_messages(globe_id)


@app.post("/api/globes/{globe_id}/message")
async def api_globe_direct_message(globe_id: str, req: ChatRequest) -> Dict[str, Any]:
    g = get_globe(globe_id)
    if not g:
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    if g.get("session_status") == "connected":
        add_globe_message(globe_id, "user", req.message)
        reply = await chatgpt_bridge.send_prompt_and_wait(globe_id, req.message, g["system_prompt"])
        add_globe_message(globe_id, "assistant", reply)
    else:
        reply = await invoke_isolated_globe(globe_id, req.message)
    return {"reply": reply, "messages": get_globe_messages(globe_id)}


@app.post("/api/globes/{globe_id}/chatgpt/start-login")
async def api_chatgpt_start_login(globe_id: str, req: ChatGptLoginRequest) -> Dict[str, Any]:
    if not get_globe(globe_id):
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    status = await chatgpt_bridge.start_login_flow(globe_id, req.email, req.password)
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"status": status, "globe": get_globe(globe_id)}


@app.post("/api/globes/{globe_id}/chatgpt/verify-code")
async def api_chatgpt_verify(globe_id: str, req: ChatGptVerifyRequest) -> Dict[str, Any]:
    if not get_globe(globe_id):
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    status = await chatgpt_bridge.submit_verification_code(globe_id, req.code)
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"status": status, "globe": get_globe(globe_id)}


@app.post("/api/globes/{globe_id}/chatgpt/open-window")
async def api_chatgpt_open_window(globe_id: str) -> Dict[str, bool]:
    if not get_globe(globe_id):
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    await chatgpt_bridge.open_manual_browser(globe_id)
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"ok": True}


@app.post("/api/globes/{globe_id}/chatgpt/disconnect")
async def api_chatgpt_disconnect(globe_id: str) -> Dict[str, Any]:
    if not get_globe(globe_id):
        raise HTTPException(status_code=404, detail="Globo no encontrado")
    await chatgpt_bridge.close_globe_context(globe_id)
    updated = update_globe(globe_id, {"session_status": "pending_login"})
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return updated  # type: ignore


@app.post("/api/workflow/pause")
async def api_pause() -> Dict[str, bool]:
    swarm_engine.pause()
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"ok": True}


@app.post("/api/workflow/resume")
async def api_resume() -> Dict[str, bool]:
    swarm_engine.resume()
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"ok": True}


@app.post("/api/workflow/stop")
async def api_stop() -> Dict[str, bool]:
    swarm_engine.stop()
    await broadcast("snapshot", swarm_engine.build_snapshot())
    return {"ok": True}


@app.get("/api/repository/files")
async def api_files() -> Dict[str, Any]:
    return {"files": list_local_artifacts()}
