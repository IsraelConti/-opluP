import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  GlobalSettings,
  GlobeMessage,
  GlobeNode,
  GlobeStatus,
  LocalFileArtifact,
  MainChatMessage,
  MedusaNode,
  MedusaStatus,
  TimelineTask,
  TimelineTaskStatus,
  WorkflowRun,
  WorkflowRunStatus,
} from '../types.ts';

const ROOT_DIR = process.cwd();
export const DB_PATH = path.join(ROOT_DIR, 'repositorio_local.db');
export const FILES_REPO_DIR = path.join(ROOT_DIR, 'repositorio_archivos');
export const CHATGPT_SESSIONS_DIR = path.join(FILES_REPO_DIR, 'sesiones_chatgpt');

fs.mkdirSync(FILES_REPO_DIR, { recursive: true });
fs.mkdirSync(CHATGPT_SESSIONS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

export function initDatabase(): void {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      profile_name TEXT NOT NULL DEFAULT 'Estación Central Local',
      provider TEXT NOT NULL DEFAULT 'Google Gemini',
      model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      thinking_level TEXT NOT NULL DEFAULT 'medium',
      default_delay_sec INTEGER NOT NULL DEFAULT 2,
      max_loop_iterations INTEGER NOT NULL DEFAULT 2,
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
      last_interaction_id TEXT,
      session_status TEXT NOT NULL DEFAULT 'pending_login',
      session_email TEXT,
      session_profile_dir TEXT NOT NULL DEFAULT '',
      session_last_verified_at TEXT,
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
      plan_json TEXT,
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
      depends_on_step_id TEXT,
      condition_type TEXT NOT NULL DEFAULT 'always',
      loop_target_globe_id TEXT,
      max_iterations INTEGER NOT NULL DEFAULT 2,
      current_iteration INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'idle',
      rule_description TEXT NOT NULL,
      instruction_template TEXT NOT NULL,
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
      delay_seconds REAL NOT NULL DEFAULT 0,
      start_offset_sec REAL NOT NULL DEFAULT 0,
      duration_sec REAL NOT NULL DEFAULT 4,
      depends_on_id TEXT,
      loop_to_globe_id TEXT,
      iteration INTEGER NOT NULL DEFAULT 1,
      output_excerpt TEXT,
      started_at TEXT,
      finished_at TEXT
    );
  `);

  // Safe migrations for existing repositorio_local.db
  const migrateCols = [
    `ALTER TABLE globes ADD COLUMN session_status TEXT NOT NULL DEFAULT 'pending_login'`,
    `ALTER TABLE globes ADD COLUMN session_email TEXT`,
    `ALTER TABLE globes ADD COLUMN session_profile_dir TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE globes ADD COLUMN session_last_verified_at TEXT`,
  ];
  for (const sql of migrateCols) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }

  const now = new Date().toISOString();

  const existingSettings = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!existingSettings) {
    db.prepare(`
      INSERT INTO settings (id, profile_name, provider, model, thinking_level, default_delay_sec, max_loop_iterations, updated_at)
      VALUES (1, 'Arquitectura Central Pulpo', 'Google Gemini', 'gemini-4-hydrogen', 'medium', 2, 2, ?)
    `).run(now);
  }

  const globeCountRow = db.prepare('SELECT COUNT(*) as cnt FROM globes').get() as { cnt: number };
  if (globeCountRow.cnt === 0) {
    const initialGlobes: Array<
      Omit<
        GlobeNode,
        | 'last_interaction_id'
        | 'created_at'
        | 'session_status'
        | 'session_email'
        | 'session_profile_dir'
        | 'session_last_verified_at'
      >
    > = [
      {
        id: 'G1',
        name: 'G1 - Redactor',
        role: 'Redacción estratégica, guiones y diseño conceptual',
        system_prompt:
          'Eres G1 (Redactor Estratégico). Tu especialidad es redactar guiones claros, especificaciones funcionales y propuestas estructuradas. Responde siempre en español con precisión y formato limpio.',
        accent_color: '#22d3ee',
        icon: 'pen-tool',
        status: 'idle',
        pos_x: 20,
        pos_y: 25,
      },
      {
        id: 'G2',
        name: 'G2 - Código',
        role: 'Implementación técnica, algoritmos y desarrollo',
        system_prompt:
          'Eres G2 (Ingeniero de Código). Tu misión es transformar especificaciones en código limpio, modular y listo para producción. Responde con explicaciones breves y bloques técnicos concretos.',
        accent_color: '#a78bfa',
        icon: 'code-2',
        status: 'idle',
        pos_x: 15,
        pos_y: 54,
      },
      {
        id: 'G3',
        name: 'G3 - Traductor',
        role: 'Adaptación, síntesis semántica y documentación multilingüe',
        system_prompt:
          'Eres G3 (Traductor y Sintetizador). Adaptas contenido técnico a lenguaje claro, ejecutable y multilenguaje manteniendo fidelidad absoluta.',
        accent_color: '#34d399',
        icon: 'languages',
        status: 'idle',
        pos_x: 22,
        pos_y: 80,
      },
      {
        id: 'G4',
        name: 'G4 - Auditor',
        role: 'Revisión crítica, control de fallos y validación de calidad',
        system_prompt:
          'Eres G4 (Auditor de Calidad). Analizas entregas buscando errores lógicos, vacíos técnicos o mejoras clave. Si encuentras fallos graves, empieza tu veredicto con "VEREDICTO: REQUIERE_CORRECCION" y explica exactamente qué corregir; si está listo, empieza con "VEREDICTO: APROBADO".',
        accent_color: '#fbbf24',
        icon: 'shield-check',
        status: 'idle',
        pos_x: 80,
        pos_y: 26,
      },
      {
        id: 'G5',
        name: 'G5 - Despliegue',
        role: 'Consolidación final, resumen ejecutivo y empaquetado',
        system_prompt:
          'Eres G5 (Especialista en Despliegue). Recibes los resultados validados y generas el entregable final consolidado, listo para el usuario.',
        accent_color: '#f472b6',
        icon: 'rocket',
        status: 'idle',
        pos_x: 83,
        pos_y: 58,
      },
    ];

    const insertGlobe = db.prepare(`
      INSERT INTO globes (
        id, name, role, system_prompt, accent_color, icon, status, pos_x, pos_y,
        last_interaction_id, session_status, session_email, session_profile_dir, session_last_verified_at, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_login', NULL, ?, NULL, ?)
    `);

    for (const g of initialGlobes) {
      const sessionRel = `repositorio_archivos/sesiones_chatgpt/${g.id}`;
      insertGlobe.run(
        g.id,
        g.name,
        g.role,
        g.system_prompt,
        g.accent_color,
        g.icon,
        g.status,
        g.pos_x,
        g.pos_y,
        sessionRel,
        now
      );
      ensureGlobeFolder(g.id);
    }
  } else {
    // Ensure any stale processing status from prior crash is reset to idle on boot
    db.prepare(`UPDATE globes SET status = 'idle' WHERE status IN ('processing', 'waiting')`).run();
    const allGlobes = db.prepare('SELECT id, session_profile_dir FROM globes').all() as Array<{
      id: string;
      session_profile_dir: string;
    }>;
    for (const g of allGlobes) {
      ensureGlobeFolder(g.id);
      if (!g.session_profile_dir) {
        db.prepare('UPDATE globes SET session_profile_dir = ? WHERE id = ?').run(
          `repositorio_archivos/sesiones_chatgpt/${g.id}`,
          g.id
        );
      }
    }
  }

  const medusaCountRow = db.prepare('SELECT COUNT(*) as cnt FROM medusas').get() as { cnt: number };
  if (medusaCountRow.cnt === 0) {
    const initialMedusas: Array<Omit<MedusaNode, 'created_at'>> = [
      {
        id: 'M1',
        run_id: null,
        name: 'M1: Scheduler',
        role_type: 'scheduler',
        source_globe_id: null,
        target_globe_id: 'G1',
        delay_seconds: 0,
        depends_on_step_id: null,
        condition_type: 'always',
        loop_target_globe_id: null,
        max_iterations: 2,
        current_iteration: 0,
        status: 'idle',
        rule_description: 'Programa el arranque inicial de nodos y coordina dependencias de entrada.',
        instruction_template: 'Recoge la estrategia del Pulpo y prepara el nodo objetivo.',
        pos_x: 37,
        pos_y: 23,
      },
      {
        id: 'M2',
        run_id: null,
        name: 'M2: Temporizador',
        role_type: 'timer',
        source_globe_id: 'G1',
        target_globe_id: 'G2',
        delay_seconds: 2,
        depends_on_step_id: null,
        condition_type: 'always',
        loop_target_globe_id: null,
        max_iterations: 2,
        current_iteration: 0,
        status: 'idle',
        rule_description: 'Espera finalización completa de G1 + delay de seguridad antes de avisar al Pulpo para lanzar G2.',
        instruction_template: 'Verifica salida de origen, espera delay y notifica al Pulpo.',
        pos_x: 29,
        pos_y: 66,
      },
      {
        id: 'M3',
        run_id: null,
        name: 'M3: Bucle Auditor',
        role_type: 'loop_auditor',
        source_globe_id: 'G4',
        target_globe_id: 'G1',
        delay_seconds: 1,
        depends_on_step_id: null,
        condition_type: 'needs_revision',
        loop_target_globe_id: 'G1',
        max_iterations: 2,
        current_iteration: 0,
        status: 'idle',
        rule_description: 'Supervisa auditoría; si detecta fallos, solicita al Pulpo retorno de corrección hacia el nodo origen.',
        instruction_template: 'Evalúa veredicto de auditoría y gestiona bucle de corrección.',
        pos_x: 68,
        pos_y: 39,
      },
      {
        id: 'M4',
        run_id: null,
        name: 'M4: Controlador',
        role_type: 'controller',
        source_globe_id: 'G4',
        target_globe_id: 'G5',
        delay_seconds: 1,
        depends_on_step_id: null,
        condition_type: 'approved',
        loop_target_globe_id: null,
        max_iterations: 2,
        current_iteration: 0,
        status: 'idle',
        rule_description: 'Recoge entregas aprobadas y recuerda al Pulpo consolidar el resultado final en G5.',
        instruction_template: 'Confirma aprobación y entrega paquete final al Pulpo.',
        pos_x: 67,
        pos_y: 72,
      },
    ];

    const insertMedusa = db.prepare(`
      INSERT INTO medusas (
        id, run_id, name, role_type, source_globe_id, target_globe_id,
        delay_seconds, depends_on_step_id, condition_type, loop_target_globe_id,
        max_iterations, current_iteration, status, rule_description, instruction_template,
        pos_x, pos_y, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of initialMedusas) {
      insertMedusa.run(
        m.id,
        m.run_id,
        m.name,
        m.role_type,
        m.source_globe_id,
        m.target_globe_id,
        m.delay_seconds,
        m.depends_on_step_id,
        m.condition_type,
        m.loop_target_globe_id,
        m.max_iterations,
        m.current_iteration,
        m.status,
        m.rule_description,
        m.instruction_template,
        m.pos_x,
        m.pos_y,
        now
      );
    }
  } else {
    db.prepare(`UPDATE medusas SET status = 'idle' WHERE status NOT IN ('idle', 'completed')`).run();
  }

  const chatCountRow = db.prepare('SELECT COUNT(*) as cnt FROM main_chat_messages').get() as { cnt: number };
  if (chatCountRow.cnt === 0) {
    addMainChatMessage({
      sender: 'octopus',
      sender_label: 'El Pulpo (IA)',
      globe_id: null,
      medusa_id: null,
      run_id: null,
      content:
        'Sistema OCTO-FLOW AI en línea. Mi lápiz luminoso está listo para diseñar estrategias.\n\n• **Orden directa:** escribe `Envía a G1: ...` o `@G2 analiza este código` para hablar con un globo específico.\n• **Proyecto autónomo:** descríbeme un flujo complejo (ej. *"Quiero que G1 cree el guion, luego G2 escriba el código, G4 lo audite y si hay fallos lo devuelva a G1"*) y desplegaré mi enjambre de Medusas para orquestarlo.',
      plan_json: null,
    });
  }
}

export function ensureGlobeFolder(globeId: string): string {
  const safeId = globeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(FILES_REPO_DIR, safeId);
  fs.mkdirSync(dir, { recursive: true });
  const sessionDir = path.join(CHATGPT_SESSIONS_DIR, safeId);
  fs.mkdirSync(sessionDir, { recursive: true });
  return dir;
}

export function saveArtifactToDisk(
  globeId: string,
  runId: string | null,
  fileName: string,
  content: string
): LocalFileArtifact {
  const globeDir = ensureGlobeFolder(globeId);
  const subDir = runId ? path.join(globeDir, runId.replace(/[^a-zA-Z0-9_-]/g, '_')) : globeDir;
  fs.mkdirSync(subDir, { recursive: true });
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fullPath = path.join(subDir, safeName);
  fs.writeFileSync(fullPath, content, 'utf-8');
  const stat = fs.statSync(fullPath);
  return {
    relativePath: path.relative(FILES_REPO_DIR, fullPath).replace(/\\/g, '/'),
    globeId,
    fileName: safeName,
    sizeBytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
  };
}

export function listLocalArtifacts(): LocalFileArtifact[] {
  const results: LocalFileArtifact[] = [];
  if (!fs.existsSync(FILES_REPO_DIR)) return results;

  function walk(currentDir: string, globeId: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, globeId || entry.name);
      } else if (entry.isFile()) {
        const stat = fs.statSync(fullPath);
        results.push({
          relativePath: path.relative(FILES_REPO_DIR, fullPath).replace(/\\/g, '/'),
          globeId: globeId || 'general',
          fileName: entry.name,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  const topEntries = fs.readdirSync(FILES_REPO_DIR, { withFileTypes: true });
  for (const entry of topEntries) {
    const full = path.join(FILES_REPO_DIR, entry.name);
    if (entry.isDirectory()) {
      walk(full, entry.name);
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      results.push({
        relativePath: entry.name,
        globeId: 'root',
        fileName: entry.name,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    }
  }

  return results.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function readLocalArtifact(relativePath: string): string | null {
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(FILES_REPO_DIR, normalized);
  if (!fullPath.startsWith(FILES_REPO_DIR) || !fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath, 'utf-8');
}

export function getSettings(): GlobalSettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as unknown as Omit<
    GlobalSettings,
    'api_connected'
  >;
  return {
    ...row,
    api_connected: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
  };
}

export function updateSettings(patch: Partial<Omit<GlobalSettings, 'id' | 'api_connected' | 'updated_at'>>): GlobalSettings {
  const current = getSettings();
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE settings
    SET profile_name = ?, provider = ?, model = ?, thinking_level = ?, default_delay_sec = ?, max_loop_iterations = ?, updated_at = ?
    WHERE id = 1
  `).run(
    patch.profile_name ?? current.profile_name,
    patch.provider ?? current.provider,
    patch.model ?? current.model,
    patch.thinking_level ?? current.thinking_level,
    patch.default_delay_sec ?? current.default_delay_sec,
    patch.max_loop_iterations ?? current.max_loop_iterations,
    now
  );
  return getSettings();
}

export function getGlobes(): GlobeNode[] {
  return db.prepare('SELECT * FROM globes ORDER BY id ASC').all() as unknown as GlobeNode[];
}

export function getGlobeById(id: string): GlobeNode | undefined {
  return db.prepare('SELECT * FROM globes WHERE id = ?').get(id) as unknown as GlobeNode | undefined;
}

export function createGlobe(input: {
  id?: string;
  name: string;
  role: string;
  system_prompt: string;
  accent_color?: string;
  icon?: string;
  pos_x?: number;
  pos_y?: number;
}): GlobeNode {
  const existing = getGlobes();
  let newId = input.id?.trim().toUpperCase();
  if (!newId) {
    let idx = existing.length + 1;
    while (existing.some((g) => g.id === `G${idx}`)) {
      idx++;
    }
    newId = `G${idx}`;
  }
  const now = new Date().toISOString();
  const angle = (existing.length * 1.15) % (Math.PI * 2);
  const posX = input.pos_x ?? Math.round(Math.max(12, Math.min(88, 50 + Math.cos(angle) * 33)));
  const posY = input.pos_y ?? Math.round(Math.max(16, Math.min(84, 50 + Math.sin(angle) * 32)));
  const color = input.accent_color || '#38bdf8';
  const icon = input.icon || 'sparkles';

  const profileRel = `repositorio_archivos/sesiones_chatgpt/${newId}`;
  db.prepare(`
    INSERT INTO globes (
      id, name, role, system_prompt, accent_color, icon, status, pos_x, pos_y,
      last_interaction_id, session_status, session_email, session_profile_dir, session_last_verified_at, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, ?, NULL, 'pending_login', NULL, ?, NULL, ?)
  `).run(newId, input.name, input.role, input.system_prompt, color, icon, posX, posY, profileRel, now);

  ensureGlobeFolder(newId);
  return getGlobeById(newId)!;
}

export function updateGlobe(
  id: string,
  patch: Partial<
    Pick<
      GlobeNode,
      | 'name'
      | 'role'
      | 'system_prompt'
      | 'accent_color'
      | 'icon'
      | 'pos_x'
      | 'pos_y'
      | 'status'
      | 'last_interaction_id'
      | 'session_status'
      | 'session_email'
      | 'session_last_verified_at'
    >
  >
): GlobeNode | undefined {
  const current = getGlobeById(id);
  if (!current) return undefined;
  db.prepare(`
    UPDATE globes
    SET name = ?, role = ?, system_prompt = ?, accent_color = ?, icon = ?, pos_x = ?, pos_y = ?, status = ?,
        last_interaction_id = ?, session_status = ?, session_email = ?, session_last_verified_at = ?
    WHERE id = ?
  `).run(
    patch.name ?? current.name,
    patch.role ?? current.role,
    patch.system_prompt ?? current.system_prompt,
    patch.accent_color ?? current.accent_color,
    patch.icon ?? current.icon,
    patch.pos_x ?? current.pos_x,
    patch.pos_y ?? current.pos_y,
    patch.status ?? current.status,
    patch.last_interaction_id === undefined ? current.last_interaction_id : patch.last_interaction_id,
    patch.session_status ?? current.session_status,
    patch.session_email === undefined ? current.session_email : patch.session_email,
    patch.session_last_verified_at === undefined ? current.session_last_verified_at : patch.session_last_verified_at,
    id
  );
  return getGlobeById(id);
}

export function setGlobeStatus(id: string, status: GlobeStatus): void {
  db.prepare('UPDATE globes SET status = ? WHERE id = ?').run(status, id);
}

export function deleteGlobe(id: string): boolean {
  const res = db.prepare('DELETE FROM globes WHERE id = ?').run(id);
  db.prepare('DELETE FROM globe_messages WHERE globe_id = ?').run(id);
  return res.changes > 0;
}

export function getGlobeMessages(globeId: string): GlobeMessage[] {
  return db
    .prepare('SELECT * FROM globe_messages WHERE globe_id = ? ORDER BY id ASC')
    .all(globeId) as unknown as GlobeMessage[];
}

export function addGlobeMessage(msg: Omit<GlobeMessage, 'id' | 'created_at'>): GlobeMessage {
  const now = new Date().toISOString();
  const res = db
    .prepare('INSERT INTO globe_messages (globe_id, run_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(msg.globe_id, msg.run_id, msg.role, msg.content, now);
  return {
    id: Number(res.lastInsertRowid),
    ...msg,
    created_at: now,
  };
}

export function clearGlobeMessages(globeId: string): void {
  db.prepare('DELETE FROM globe_messages WHERE globe_id = ?').run(globeId);
  db.prepare('UPDATE globes SET last_interaction_id = NULL WHERE id = ?').run(globeId);
}

export function getMainChatMessages(limit = 100): MainChatMessage[] {
  return db
    .prepare('SELECT * FROM main_chat_messages ORDER BY id ASC LIMIT ?')
    .all(limit) as unknown as MainChatMessage[];
}

export function addMainChatMessage(msg: Omit<MainChatMessage, 'id' | 'created_at'>): MainChatMessage {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      'INSERT INTO main_chat_messages (sender, sender_label, globe_id, medusa_id, run_id, content, plan_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(msg.sender, msg.sender_label, msg.globe_id, msg.medusa_id, msg.run_id, msg.content, msg.plan_json, now);
  return {
    id: Number(res.lastInsertRowid),
    ...msg,
    created_at: now,
  };
}

export function clearMainChat(): void {
  db.prepare('DELETE FROM main_chat_messages').run();
}

export function getMedusas(): MedusaNode[] {
  return db.prepare('SELECT * FROM medusas ORDER BY id ASC').all() as unknown as MedusaNode[];
}

export function createMedusa(input: Omit<MedusaNode, 'created_at'>): MedusaNode {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR REPLACE INTO medusas (
      id, run_id, name, role_type, source_globe_id, target_globe_id,
      delay_seconds, depends_on_step_id, condition_type, loop_target_globe_id,
      max_iterations, current_iteration, status, rule_description, instruction_template,
      pos_x, pos_y, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.run_id,
    input.name,
    input.role_type,
    input.source_globe_id,
    input.target_globe_id,
    input.delay_seconds,
    input.depends_on_step_id,
    input.condition_type,
    input.loop_target_globe_id,
    input.max_iterations,
    input.current_iteration,
    input.status,
    input.rule_description,
    input.instruction_template,
    input.pos_x,
    input.pos_y,
    now
  );
  return db.prepare('SELECT * FROM medusas WHERE id = ?').get(input.id) as unknown as MedusaNode;
}

export function updateMedusaStatus(
  id: string,
  status: MedusaStatus,
  extra?: Partial<Pick<MedusaNode, 'pos_x' | 'pos_y' | 'current_iteration' | 'rule_description'>>
): void {
  const current = db.prepare('SELECT * FROM medusas WHERE id = ?').get(id) as unknown as MedusaNode | undefined;
  if (!current) return;
  db.prepare(`
    UPDATE medusas
    SET status = ?, pos_x = ?, pos_y = ?, current_iteration = ?, rule_description = ?
    WHERE id = ?
  `).run(
    status,
    extra?.pos_x ?? current.pos_x,
    extra?.pos_y ?? current.pos_y,
    extra?.current_iteration ?? current.current_iteration,
    extra?.rule_description ?? current.rule_description,
    id
  );
}

export function deleteMedusa(id: string): boolean {
  const res = db.prepare('DELETE FROM medusas WHERE id = ?').run(id);
  return res.changes > 0;
}

export function createWorkflowRun(run: Omit<WorkflowRun, 'created_at' | 'completed_at'>): WorkflowRun {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO workflow_runs (id, title, goal, status, plan_summary, created_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
  `).run(run.id, run.title, run.goal, run.status, run.plan_summary, now);
  return db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(run.id) as unknown as WorkflowRun;
}

export function updateWorkflowRunStatus(id: string, status: WorkflowRunStatus): void {
  const completedAt = ['completed', 'stopped', 'error'].includes(status) ? new Date().toISOString() : null;
  db.prepare('UPDATE workflow_runs SET status = ?, completed_at = COALESCE(?, completed_at) WHERE id = ?').run(
    status,
    completedAt,
    id
  );
}

export function getLatestWorkflowRun(): WorkflowRun | null {
  const row = db.prepare('SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT 1').get();
  return (row as unknown as WorkflowRun) || null;
}

export function getAllWorkflowRuns(): WorkflowRun[] {
  return db.prepare('SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT 25').all() as unknown as WorkflowRun[];
}

export function insertTimelineTask(task: TimelineTask): void {
  db.prepare(`
    INSERT OR REPLACE INTO timeline_tasks (
      id, run_id, step_order, medusa_id, globe_id, title, status,
      delay_seconds, start_offset_sec, duration_sec, depends_on_id,
      loop_to_globe_id, iteration, output_excerpt, started_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    task.id,
    task.run_id,
    task.step_order,
    task.medusa_id,
    task.globe_id,
    task.title,
    task.status,
    task.delay_seconds,
    task.start_offset_sec,
    task.duration_sec,
    task.depends_on_id,
    task.loop_to_globe_id,
    task.iteration,
    task.output_excerpt,
    task.started_at,
    task.finished_at
  );
}

export function updateTimelineTask(
  id: string,
  patch: Partial<Pick<TimelineTask, 'status' | 'output_excerpt' | 'started_at' | 'finished_at' | 'duration_sec' | 'iteration'>>
): void {
  const current = db.prepare('SELECT * FROM timeline_tasks WHERE id = ?').get(id) as unknown as TimelineTask | undefined;
  if (!current) return;
  db.prepare(`
    UPDATE timeline_tasks
    SET status = ?, output_excerpt = ?, started_at = ?, finished_at = ?, duration_sec = ?, iteration = ?
    WHERE id = ?
  `).run(
    patch.status ?? current.status,
    patch.output_excerpt === undefined ? current.output_excerpt : patch.output_excerpt,
    patch.started_at === undefined ? current.started_at : patch.started_at,
    patch.finished_at === undefined ? current.finished_at : patch.finished_at,
    patch.duration_sec ?? current.duration_sec,
    patch.iteration ?? current.iteration,
    id
  );
}

export function getTimelineTasksForRun(runId: string): TimelineTask[] {
  return db
    .prepare('SELECT * FROM timeline_tasks WHERE run_id = ? ORDER BY step_order ASC, id ASC')
    .all(runId) as unknown as TimelineTask[];
}

export function getDatabaseSummary(): {
  tables: Array<{ name: string; count: number }>;
  runs: WorkflowRun[];
} {
  const tableNames = [
    'settings',
    'globes',
    'globe_messages',
    'main_chat_messages',
    'workflow_runs',
    'medusas',
    'timeline_tasks',
  ];
  const tables = tableNames.map((name) => {
    const row = db.prepare(`SELECT COUNT(*) as cnt FROM ${name}`).get() as { cnt: number };
    return { name, count: row.cnt };
  });
  return {
    tables,
    runs: getAllWorkflowRuns(),
  };
}
