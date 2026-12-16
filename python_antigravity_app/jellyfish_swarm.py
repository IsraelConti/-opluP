import asyncio
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

from ai_client import invoke_isolated_globe, invoke_octopus_text
from chatgpt_bridge import chatgpt_bridge
from database import (
    add_globe_message,
    add_main_chat,
    create_run,
    get_globe,
    get_globes,
    get_latest_run,
    get_main_chat,
    get_medusas,
    get_settings,
    get_timeline_tasks,
    save_artifact_to_disk,
    save_medusa,
    update_globe,
    update_medusa_status,
    update_run_status,
    upsert_timeline_task,
)


class JellyfishSwarmEngine:
    def __init__(self) -> None:
        self.paused = False
        self.stopped = False
        self.active_task: Optional[asyncio.Task[Any]] = None
        self.active_run_id: Optional[str] = None
        self.octopus_state = "idle"
        self.octopus_thought = "En reposo. Esperando órdenes en el Chat Principal."
        self.broadcaster: Optional[Callable[[str, Any], Awaitable[None]]] = None

    def set_broadcaster(self, fn: Callable[[str, Any], Awaitable[None]]) -> None:
        self.broadcaster = fn

    async def emit(self, event: str, data: Any) -> None:
        if self.broadcaster:
            await self.broadcaster(event, data)

    def build_snapshot(self) -> Dict[str, Any]:
        latest = get_latest_run()
        run_id = self.active_run_id or (latest["id"] if latest else None)
        return {
            "settings": get_settings(),
            "octopusState": self.octopus_state,
            "octopusThought": self.octopus_thought,
            "globes": get_globes(),
            "medusas": get_medusas(),
            "activeRun": latest,
            "timelineTasks": get_timeline_tasks(run_id),
            "chatMessages": get_main_chat(),
        }

    def pause(self) -> None:
        self.paused = True
        if self.active_run_id:
            update_run_status(self.active_run_id, "paused")

    def resume(self) -> None:
        self.paused = False
        if self.active_run_id:
            update_run_status(self.active_run_id, "running")

    def stop(self) -> None:
        self.stopped = True
        self.paused = False
        if self.active_run_id:
            update_run_status(self.active_run_id, "stopped")
        for g in get_globes():
            if g["status"] in ("processing", "waiting"):
                update_globe(g["id"], {"status": "idle"})

    async def _wait_delay_and_pause(self, seconds: float, medusa_id: str, task_row: Dict[str, Any]) -> bool:
        elapsed = 0.0
        step = 0.2
        if seconds > 0:
            update_medusa_status(medusa_id, "waiting_delay")
            task_row["status"] = "waiting_delay"
            upsert_timeline_task(task_row)
            await self.emit("snapshot", self.build_snapshot())
        while elapsed < seconds or self.paused:
            if self.stopped:
                return False
            await asyncio.sleep(step)
            if not self.paused:
                elapsed += step
        return not self.stopped

    async def launch_workflow(
        self, run_id: str, title: str, goal: str, plan_summary: str, steps: List[Dict[str, Any]]
    ) -> None:
        if self.active_task and not self.active_task.done():
            self.stop()
            await asyncio.sleep(0.3)

        self.paused = False
        self.stopped = False
        self.active_run_id = run_id
        create_run(run_id, title, goal, plan_summary)

        globes = get_globes()
        offset = 0.0
        tasks_map: Dict[str, Dict[str, Any]] = {}

        for idx, s in enumerate(steps):
            mid = f"M{idx + 1}"
            target_g = get_globe(s["globeId"]) or globes[0]
            delay = float(s.get("delaySeconds", 1))
            save_medusa({
                "id": mid,
                "run_id": run_id,
                "name": s.get("medusaName", f"{mid}: Control {target_g['id']}"),
                "role_type": s.get("medusaRoleType", "controller"),
                "source_globe_id": None,
                "target_globe_id": target_g["id"],
                "delay_seconds": delay,
                "condition_type": s.get("conditionType", "always"),
                "loop_target_globe_id": s.get("loopToGlobeId"),
                "max_iterations": s.get("maxIterations", 2),
                "current_iteration": 1,
                "status": "swimming",
                "rule_description": f"Controla {target_g['id']} con delay {delay}s.",
                "pos_x": (50 + target_g["pos_x"]) / 2,
                "pos_y": (50 + target_g["pos_y"]) / 2,
            })
            t_row = {
                "id": f"{run_id}_{s['stepId']}",
                "run_id": run_id,
                "step_order": idx + 1,
                "medusa_id": mid,
                "globe_id": target_g["id"],
                "title": s["title"],
                "status": "pending",
                "delay_seconds": delay,
                "start_offset_sec": offset + delay,
                "duration_sec": 5.0,
                "loop_to_globe_id": s.get("loopToGlobeId"),
                "iteration": 1,
                "output_excerpt": None,
            }
            upsert_timeline_task(t_row)
            tasks_map[s["stepId"]] = t_row
            offset += delay + 5.0
            update_globe(target_g["id"], {"status": "waiting"})

        await self.emit("snapshot", self.build_snapshot())
        self.active_task = asyncio.create_task(self._execute_dag(run_id, goal, steps, tasks_map))

    async def _execute_dag(
        self, run_id: str, goal: str, steps: List[Dict[str, Any]], tasks_map: Dict[str, Dict[str, Any]]
    ) -> None:
        status_map = {s["stepId"]: "pending" for s in steps}
        iter_map = {s["stepId"]: 1 for s in steps}
        outputs: Dict[str, str] = {}

        async def run_step(step: Dict[str, Any]) -> None:
            sid = step["stepId"]
            idx = steps.index(step)
            mid = f"M{idx + 1}"
            t_row = tasks_map[sid]
            gid = step["globeId"]
            status_map[sid] = "running"

            ok = await self._wait_delay_and_pause(float(step.get("delaySeconds", 1)), mid, t_row)
            if not ok:
                return

            update_medusa_status(mid, "notifying_octopus", iter_map[sid])
            add_main_chat("medusa", f"Medusa {mid}", f"[Medusa {mid}: Recordando al Pulpo lanzar {gid}]", gid, mid, run_id)
            self.octopus_state = "dispatching"
            self.octopus_thought = f"El Pulpo recibe aviso de {mid} y envía tarea a {gid}."
            await self.emit("tentacle_pulse", {"globeId": gid, "direction": "octopus_to_globe", "timestamp": time.time()})

            update_globe(gid, {"status": "processing"})
            t_row["status"] = "running"
            t_row["iteration"] = iter_map[sid]
            upsert_timeline_task(t_row)
            await self.emit("snapshot", self.build_snapshot())

            dep_id = step.get("dependsOnStepId")
            dep_ctx = f"\n\n[Resultado previo de {dep_id}]:\n{outputs.get(dep_id, '')}" if dep_id else ""
            prompt = f"OBJETIVO:\n{goal}\n\nTAREA ({gid}):\n{step['instructionTemplate']}{dep_ctx}"

            globe_info = get_globe(gid)
            if globe_info and globe_info.get("session_status") == "connected":
                add_globe_message(gid, "user", prompt, run_id)
                result = await chatgpt_bridge.send_prompt_and_wait(gid, prompt, globe_info["system_prompt"])
                add_globe_message(gid, "assistant", result, run_id)
            else:
                result = await invoke_isolated_globe(gid, prompt, run_id)

            outputs[sid] = result
            save_artifact_to_disk(gid, run_id, f"paso_{idx + 1}_iter_{iter_map[sid]}.md", result)

            update_medusa_status(mid, "collecting")
            update_globe(gid, {"status": "completed"})
            t_row["status"] = "completed"
            t_row["output_excerpt"] = result[:160]
            upsert_timeline_task(t_row)
            add_main_chat("globe", gid, f"[Respuesta de {gid}]:\n{result}", gid, mid, run_id)

            loop_step_id = step.get("loopToStepId")
            if loop_step_id and "REQUIERE_CORRECCION" in result.upper() and iter_map[sid] < int(step.get("maxIterations", 2)):
                iter_map[sid] += 1
                iter_map[loop_step_id] += 1
                status_map[loop_step_id] = "pending"
                status_map[sid] = "pending"
                t_row["status"] = "looped"
                upsert_timeline_task(t_row)
                add_main_chat("medusa", f"Medusa {mid} (Bucle)", f"Bucle activado hacia {step.get('loopToGlobeId')}.", gid, mid, run_id)
            else:
                status_map[sid] = "done"
                update_medusa_status(mid, "completed")
            await self.emit("snapshot", self.build_snapshot())

        for _ in range(18):
            if self.stopped:
                return
            ready = [
                s for s in steps
                if status_map[s["stepId"]] == "pending"
                and (not s.get("dependsOnStepId") or status_map.get(s["dependsOnStepId"]) == "done")
            ]
            if not ready:
                if not any(v == "running" for v in status_map.values()):
                    break
                await asyncio.sleep(0.25)
                continue
            await asyncio.gather(*(run_step(s) for s in ready))

        if not self.stopped:
            self.octopus_state = "thinking_pencil"
            summary = await invoke_octopus_text(
                "Eres El Pulpo. Consolida el entregable final en español.",
                f"Objetivo: {goal}\n\nResultados:\n" + "\n\n".join(f"{k}: {v}" for k, v in outputs.items()),
            )
            save_artifact_to_disk("OCTOPUS", run_id, "entregable_final.md", summary)
            add_main_chat("octopus", "El Pulpo (Entrega Final)", summary, None, None, run_id)
            update_run_status(run_id, "completed")
            self.octopus_state = "completed"
            self.octopus_thought = "Proyecto completado."
            await self.emit("snapshot", self.build_snapshot())


swarm_engine = JellyfishSwarmEngine()
