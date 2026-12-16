import re
import time
from typing import Optional, Tuple

from ai_client import invoke_isolated_globe, invoke_octopus_json
from chatgpt_bridge import chatgpt_bridge
from database import add_globe_message, add_main_chat, get_globe, get_globes, save_artifact_to_disk, update_globe
from jellyfish_swarm import swarm_engine


def detect_direct_command(message: str, valid_ids: list[str]) -> Optional[Tuple[str, str]]:
    text = message.strip()
    m1 = re.match(r"^[@/](G\d+)\b[:\s-]*(.*)$", text, re.IGNORECASE | re.DOTALL)
    if m1 and m1.group(1).upper() in valid_ids and m1.group(2).strip():
        return m1.group(1).upper(), m1.group(2).strip()

    m2 = re.match(r"^(?:env[ií]a|manda|pasa|dile)\s+a\s+(G\d+)\b[:\s,-]*(.*)$", text, re.IGNORECASE | re.DOTALL)
    if m2 and m2.group(1).upper() in valid_ids and m2.group(2).strip():
        return m2.group(1).upper(), m2.group(2).strip()
    return None


async def handle_user_order(user_message: str) -> None:
    globes = get_globes()
    valid_ids = [g["id"] for g in globes]
    add_main_chat("user", "Usuario", user_message)
    await swarm_engine.emit("snapshot", swarm_engine.build_snapshot())

    direct = detect_direct_command(user_message, valid_ids)
    if direct:
        gid, task = direct
        target = get_globe(gid)
        if not target:
            return
        swarm_engine.octopus_state = "dispatching"
        swarm_engine.octopus_thought = f"Enviando orden directa a {target['name']}..."
        update_globe(gid, {"status": "processing"})
        await swarm_engine.emit("snapshot", swarm_engine.build_snapshot())

        if target.get("session_status") == "connected":
            add_globe_message(gid, "user", task)
            reply = await chatgpt_bridge.send_prompt_and_wait(gid, task, target["system_prompt"])
            add_globe_message(gid, "assistant", reply)
        else:
            reply = await invoke_isolated_globe(gid, task)
        save_artifact_to_disk(gid, "directo", f"orden_{int(time.time())}.md", reply)
        update_globe(gid, {"status": "completed"})
        add_main_chat("globe", target["name"], f"[Respuesta de {gid}]:\n{reply}", gid)
        swarm_engine.octopus_state = "idle"
        await swarm_engine.emit("snapshot", swarm_engine.build_snapshot())
        return

    swarm_engine.octopus_state = "thinking_pencil"
    swarm_engine.octopus_thought = "El Pulpo toma su lápiz luminoso para diseñar el flujo de trabajo..."
    await swarm_engine.emit("snapshot", swarm_engine.build_snapshot())

    catalogue = "\n".join(f"- {g['id']} ({g['name']}): {g['role']}" for g in globes)
    sys_prompt = f"""Eres El Pulpo de OCTO-FLOW AI. Devuelve JSON estricto con:
{{
  "title": "string",
  "planSummary": "string",
  "planBullets": ["string"],
  "steps": [
    {{
      "stepId": "step_1",
      "globeId": "G1",
      "title": "string",
      "instructionTemplate": "string",
      "delaySeconds": 2,
      "dependsOnStepId": null,
      "medusaName": "M1: Scheduler",
      "medusaRoleType": "scheduler",
      "conditionType": "always",
      "loopToStepId": null,
      "loopToGlobeId": null,
      "maxIterations": 2
    }}
  ]
}}
Globos disponibles:\n{catalogue}"""

    plan = await invoke_octopus_json(sys_prompt, f"Petición del usuario:\n{user_message}")
    run_id = f"run_{int(time.time())}"
    bullets = "\n".join(f"• {b}" for b in plan.get("planBullets", []))
    add_main_chat("octopus", "El Pulpo (IA)", f"**{plan['title']}**\n{plan['planSummary']}\n\n{bullets}", run_id=run_id)
    await swarm_engine.launch_workflow(run_id, plan["title"], user_message, plan["planSummary"], plan["steps"])
