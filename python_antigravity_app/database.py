import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "repositorio_local.db"
FILES_REPO_DIR = BASE_DIR / "repositorio_archivos"
CHATGPT_SESSIONS_DIR = FILES_REPO_DIR / "sesiones_chatgpt"
FILES_REPO_DIR.mkdir(parents=True, exist_ok=True)
CHATGPT_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def ensure_globe_folder(globe_id: str) -> Path:
    safe_id = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in globe_id)
    folder = FILES_REPO_DIR / safe_id
    folder.mkdir(parents=True, exist_ok=True)
    (CHATGPT_SESSIONS_DIR / safe_id).mkdir(parents=True, exist_ok=True)
    return folder


def save_artifact_to_disk(globe_id: str, run_id: Optional[str], filename: str, content: str) -> str:
    folder = ensure_globe_folder(globe_id)
    target_dir = folder / (run_id or "general")
    target_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(c if c.isalnum() or c in (".", "-", "_") else "_" for c in filename)
    file_path = target_dir / safe_name
    file_path.write_text(content, encoding="utf-8")
    return str(file_path.relative_to(FILES_REPO_DIR))


def list_local_artifacts() -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    if not FILES_REPO_DIR.exists():
        return items
    for p in sorted(FILES_REPO_DIR.rglob("*"), key=lambda x: x.stat().st_mtime if x.is_file() else 0, reverse=True):
        if p.is_file():
            rel = str(p.relative_to(FILES_REPO_DIR))
            parts = rel.split(os.sep)
            items.append({
                "relativePath": rel.replace("\\", "/"),
                "globeId": parts[0] if len(parts) > 1 else "root",
                "fileName": p.name,
                "sizeBytes": p.stat().st_size,
                "modifiedAt": datetime.fromtimestamp(p.stat().st_mtime, tz=timezone.utc).isoformat(),
            })
    return items


def init_database() -> None:
    conn = get_conn()
    cur = conn.cursor()
    cur.executescript("""
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            profile_name TEXT NOT NULL,
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            thinking_level TEXT NOT NULL,
            default_delay_sec INTEGER NOT NULL,
            max_loop_iterations INTEGER NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS globes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            system_prompt TEXT NOT NULL,
            accent_color TEXT NOT NULL,
            icon TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'idle',
            pos_x REAL NOT NULL,
            pos_y REAL NOT NULL,
            session_status TEXT NOT NULL DEFAULT 'pending_login',
            session_email TEXT,
            session_profile_dir TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS globe_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            globe_id TEXT NOT NULL,
            run_id TEXT,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS main_chat_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender TEXT NOT NULL,
            sender_label TEXT NOT NULL,
            globe_id TEXT,
            medusa_id TEXT,
            run_id TEXT,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workflow_runs (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            goal TEXT NOT NULL,
            status TEXT NOT NULL,
            plan_summary TEXT NOT NULL,
            created_at TEXT NOT NULL,
            completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS medusas (
            id TEXT PRIMARY KEY,
            run_id TEXT,
            name TEXT NOT NULL,
            role_type TEXT NOT NULL,
            source_globe_id TEXT,
            target_globe_id TEXT,
            delay_seconds REAL NOT NULL DEFAULT 0,
            condition_type TEXT NOT NULL DEFAULT 'always',
            loop_target_globe_id TEXT,
            max_iterations INTEGER NOT NULL DEFAULT 2,
            current_iteration INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'idle',
            rule_description TEXT NOT NULL,
            pos_x REAL NOT NULL,
            pos_y REAL NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS timeline_tasks (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            step_order INTEGER NOT NULL,
            medusa_id TEXT NOT NULL,
            globe_id TEXT NOT NULL,
            title TEXT NOT NULL,
            status TEXT NOT NULL,
            delay_seconds REAL NOT NULL,
            start_offset_sec REAL NOT NULL,
            duration_sec REAL NOT NULL,
            loop_to_globe_id TEXT,
            iteration INTEGER NOT NULL DEFAULT 1,
            output_excerpt TEXT
        );
    """)

    now = utc_now()
    if not cur.execute("SELECT id FROM settings WHERE id = 1").fetchone():
        cur.execute(
            "INSERT INTO settings VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
            ("Arquitectura Central Pulpo", "Google Gemini", "gemini-2.5-flash", "medium", 2, 2, now),
        )

    if cur.execute("SELECT COUNT(*) FROM globes").fetchone()[0] == 0:
        defaults = [
            ("G1", "G1 - Redactor", "Redacción estratégica y guiones",
             "Eres G1 (Redactor). Redactas propuestas y guiones claros en español.", "#22d3ee", "pen", "idle", 20, 26, "pending_login", None, "repositorio_archivos/sesiones_chatgpt/G1", now),
            ("G2", "G2 - Código", "Implementación técnica y código limpio",
             "Eres G2 (Código). Generas implementaciones modulares y limpias en español.", "#a78bfa", "code", "idle", 16, 54, "pending_login", None, "repositorio_archivos/sesiones_chatgpt/G2", now),
            ("G3", "G3 - Traductor", "Síntesis y adaptación multilingüe",
             "Eres G3 (Traductor). Adaptas y documentas entregas con precisión.", "#34d399", "globe", "idle", 22, 80, "pending_login", None, "repositorio_archivos/sesiones_chatgpt/G3", now),
            ("G4", "G4 - Auditor", "Revisión crítica y detección de fallos",
             "Eres G4 (Auditor). Si hay fallos críticos empieza con 'VEREDICTO: REQUIERE_CORRECCION'; si está correcto empieza con 'VEREDICTO: APROBADO'.",
             "#fbbf24", "shield", "idle", 80, 26, "pending_login", None, "repositorio_archivos/sesiones_chatgpt/G4", now),
            ("G5", "G5 - Despliegue", "Consolidación final y resumen ejecutivo",
             "Eres G5 (Despliegue). Consolidas los resultados validados para entrega final.", "#f472b6", "rocket", "idle", 83, 58, "pending_login", None, "repositorio_archivos/sesiones_chatgpt/G5", now),
        ]
        cur.executemany("INSERT INTO globes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", defaults)
        for d in defaults:
            ensure_globe_folder(d[0])

    if cur.execute("SELECT COUNT(*) FROM main_chat_messages").fetchone()[0] == 0:
        cur.execute(
            "INSERT INTO main_chat_messages (sender, sender_label, globe_id, medusa_id, run_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("octopus", "El Pulpo (IA)", None, None, None,
             "Sistema local OCTO-FLOW AI listo. Usa '@G1 ...' para orden directa o describe un proyecto complejo para desplegar las Medusas.", now),
        )

    conn.commit()
    conn.close()


def get_settings() -> Dict[str, Any]:
    conn = get_conn()
    row = dict(conn.execute("SELECT * FROM settings WHERE id = 1").fetchone())
    conn.close()
    row["api_connected"] = bool(os.getenv("GEMINI_API_KEY", "").strip())
    return row


def update_settings(patch: Dict[str, Any]) -> Dict[str, Any]:
    cur_cfg = get_settings()
    conn = get_conn()
    conn.execute(
        """UPDATE settings SET profile_name=?, provider=?, model=?, thinking_level=?,
           default_delay_sec=?, max_loop_iterations=?, updated_at=? WHERE id=1""",
        (
            patch.get("profile_name", cur_cfg["profile_name"]),
            patch.get("provider", cur_cfg["provider"]),
            patch.get("model", cur_cfg["model"]),
            patch.get("thinking_level", cur_cfg["thinking_level"]),
            patch.get("default_delay_sec", cur_cfg["default_delay_sec"]),
            patch.get("max_loop_iterations", cur_cfg["max_loop_iterations"]),
            utc_now(),
        ),
    )
    conn.commit()
    conn.close()
    return get_settings()


def get_globes() -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM globes ORDER BY id ASC").fetchall()]
    conn.close()
    return rows


def get_globe(globe_id: str) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM globes WHERE id = ?", (globe_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def create_globe(data: Dict[str, Any]) -> Dict[str, Any]:
    existing = get_globes()
    idx = len(existing) + 1
    existing_ids = {g["id"] for g in existing}
    while f"G{idx}" in existing_ids:
        idx += 1
    gid = (data.get("id") or f"G{idx}").upper()
    conn = get_conn()
    conn.execute(
        "INSERT INTO globes VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, ?, 'pending_login', NULL, ?, ?)",
        (
            gid,
            data["name"],
            data.get("role", "Agente especializado"),
            data.get("system_prompt", f"Eres {data['name']}."),
            data.get("accent_color", "#22d3ee"),
            data.get("icon", "sparkles"),
            data.get("pos_x", 50),
            data.get("pos_y", 20),
            f"repositorio_archivos/sesiones_chatgpt/{gid}",
            utc_now(),
        ),
    )
    conn.commit()
    conn.close()
    ensure_globe_folder(gid)
    return get_globe(gid)  # type: ignore


def update_globe(globe_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    g = get_globe(globe_id)
    if not g:
        return None
    conn = get_conn()
    conn.execute(
        """UPDATE globes SET name=?, role=?, system_prompt=?, accent_color=?, icon=?, status=?, pos_x=?, pos_y=?,
           session_status=?, session_email=? WHERE id=?""",
        (
            patch.get("name", g["name"]),
            patch.get("role", g["role"]),
            patch.get("system_prompt", g["system_prompt"]),
            patch.get("accent_color", g["accent_color"]),
            patch.get("icon", g["icon"]),
            patch.get("status", g["status"]),
            patch.get("pos_x", g["pos_x"]),
            patch.get("pos_y", g["pos_y"]),
            patch.get("session_status", g.get("session_status", "pending_login")),
            patch.get("session_email", g.get("session_email")),
            globe_id,
        ),
    )
    conn.commit()
    conn.close()
    return get_globe(globe_id)


def delete_globe(globe_id: str) -> bool:
    conn = get_conn()
    cur = conn.execute("DELETE FROM globes WHERE id = ?", (globe_id,))
    conn.execute("DELETE FROM globe_messages WHERE globe_id = ?", (globe_id,))
    conn.commit()
    deleted = cur.rowcount > 0
    conn.close()
    return deleted


def get_globe_messages(globe_id: str) -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM globe_messages WHERE globe_id = ? ORDER BY id ASC", (globe_id,)).fetchall()]
    conn.close()
    return rows


def add_globe_message(globe_id: str, role: str, content: str, run_id: Optional[str] = None) -> None:
    conn = get_conn()
    conn.execute(
        "INSERT INTO globe_messages (globe_id, run_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        (globe_id, run_id, role, content, utc_now()),
    )
    conn.commit()
    conn.close()


def get_main_chat() -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM main_chat_messages ORDER BY id ASC LIMIT 120").fetchall()]
    conn.close()
    return rows


def add_main_chat(sender: str, sender_label: str, content: str, globe_id: Optional[str] = None,
                  medusa_id: Optional[str] = None, run_id: Optional[str] = None) -> None:
    conn = get_conn()
    conn.execute(
        "INSERT INTO main_chat_messages (sender, sender_label, globe_id, medusa_id, run_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (sender, sender_label, globe_id, medusa_id, run_id, content, utc_now()),
    )
    conn.commit()
    conn.close()


def get_medusas() -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM medusas ORDER BY id ASC").fetchall()]
    conn.close()
    return rows


def save_medusa(m: Dict[str, Any]) -> None:
    conn = get_conn()
    conn.execute(
        """INSERT OR REPLACE INTO medusas
           (id, run_id, name, role_type, source_globe_id, target_globe_id, delay_seconds,
            condition_type, loop_target_globe_id, max_iterations, current_iteration, status,
            rule_description, pos_x, pos_y, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            m["id"], m.get("run_id"), m["name"], m.get("role_type", "controller"),
            m.get("source_globe_id"), m.get("target_globe_id"), m.get("delay_seconds", 0),
            m.get("condition_type", "always"), m.get("loop_target_globe_id"),
            m.get("max_iterations", 2), m.get("current_iteration", 0), m.get("status", "idle"),
            m.get("rule_description", ""), m.get("pos_x", 50), m.get("pos_y", 50), utc_now(),
        ),
    )
    conn.commit()
    conn.close()


def update_medusa_status(medusa_id: str, status: str, iteration: Optional[int] = None) -> None:
    conn = get_conn()
    if iteration is not None:
        conn.execute("UPDATE medusas SET status = ?, current_iteration = ? WHERE id = ?", (status, iteration, medusa_id))
    else:
        conn.execute("UPDATE medusas SET status = ? WHERE id = ?", (status, medusa_id))
    conn.commit()
    conn.close()


def create_run(run_id: str, title: str, goal: str, plan_summary: str) -> None:
    conn = get_conn()
    conn.execute(
        "INSERT INTO workflow_runs VALUES (?, ?, ?, 'running', ?, ?, NULL)",
        (run_id, title, goal, plan_summary, utc_now()),
    )
    conn.commit()
    conn.close()


def update_run_status(run_id: str, status: str) -> None:
    conn = get_conn()
    completed = utc_now() if status in ("completed", "stopped", "error") else None
    conn.execute("UPDATE workflow_runs SET status = ?, completed_at = COALESCE(?, completed_at) WHERE id = ?", (status, completed, run_id))
    conn.commit()
    conn.close()


def get_latest_run() -> Optional[Dict[str, Any]]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT 1").fetchone()
    conn.close()
    return dict(row) if row else None


def upsert_timeline_task(t: Dict[str, Any]) -> None:
    conn = get_conn()
    conn.execute(
        """INSERT OR REPLACE INTO timeline_tasks
           (id, run_id, step_order, medusa_id, globe_id, title, status, delay_seconds,
            start_offset_sec, duration_sec, loop_to_globe_id, iteration, output_excerpt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            t["id"], t["run_id"], t["step_order"], t["medusa_id"], t["globe_id"],
            t["title"], t["status"], t.get("delay_seconds", 0), t.get("start_offset_sec", 0),
            t.get("duration_sec", 4), t.get("loop_to_globe_id"), t.get("iteration", 1),
            t.get("output_excerpt"),
        ),
    )
    conn.commit()
    conn.close()


def get_timeline_tasks(run_id: Optional[str]) -> List[Dict[str, Any]]:
    if not run_id:
        return []
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM timeline_tasks WHERE run_id = ? ORDER BY step_order ASC", (run_id,)).fetchall()]
    conn.close()
    return rows
