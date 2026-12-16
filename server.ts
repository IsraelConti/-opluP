import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  addMainChatMessage,
  clearGlobeMessages,
  clearMainChat,
  createGlobe,
  createMedusa,
  deleteGlobe,
  deleteMedusa,
  getDatabaseSummary,
  getGlobeById,
  getGlobeMessages,
  getGlobes,
  getMedusas,
  getSettings,
  initDatabase,
  listLocalArtifacts,
  readLocalArtifact,
  saveArtifactToDisk,
  setGlobeStatus,
  updateGlobe,
  updateSettings,
} from './src/server/database.ts';
import { invokeIsolatedGlobe } from './src/server/aiClient.ts';
import { eventBus } from './src/server/eventBus.ts';
import { buildSystemSnapshot, jellyfishSwarm } from './src/server/jellyfishSwarm.ts';
import { handleUserChatOrder } from './src/server/octopusBrain.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '2mb' }));

// SSE Real-time channel
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  eventBus.addClient(res);
  res.write(`event: snapshot\ndata: ${JSON.stringify(buildSystemSnapshot())}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    eventBus.removeClient(res);
  });
});

app.get('/api/state', (_req, res) => {
  res.json(buildSystemSnapshot());
});

// Main Chat -> Octopus Brain
app.post('/api/chat', (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
    return;
  }

  // Launch asynchronously so real-time animations stream immediately via SSE
  void handleUserChatOrder(message);
  res.json({ ok: true });
});

app.delete('/api/chat', (_req, res) => {
  clearMainChat();
  addMainChatMessage({
    sender: 'octopus',
    sender_label: 'El Pulpo (IA)',
    globe_id: null,
    medusa_id: null,
    run_id: null,
    content: 'Chat reiniciado. El Pulpo y el enjambre de Medusas están listos para una nueva orden.',
    plan_json: null,
  });
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json({ ok: true });
});

// Global Settings
app.get('/api/settings', (_req, res) => {
  res.json(getSettings());
});

app.put('/api/settings', (req, res) => {
  const body = req.body ?? {};
  const updated = updateSettings({
    profile_name: typeof body.profile_name === 'string' ? body.profile_name.trim() : undefined,
    provider: typeof body.provider === 'string' ? body.provider.trim() : undefined,
    model: typeof body.model === 'string' ? body.model.trim() : undefined,
    thinking_level:
      body.thinking_level === 'low' || body.thinking_level === 'medium' || body.thinking_level === 'high'
        ? body.thinking_level
        : undefined,
    default_delay_sec:
      typeof body.default_delay_sec === 'number' ? Math.max(0, Math.min(15, body.default_delay_sec)) : undefined,
    max_loop_iterations:
      typeof body.max_loop_iterations === 'number' ? Math.max(1, Math.min(6, body.max_loop_iterations)) : undefined,
  });
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json(updated);
});

// Globes CRUD & Isolated Sessions
app.get('/api/globes', (_req, res) => {
  res.json(getGlobes());
});

app.post('/api/globes', (req, res) => {
  const body = req.body ?? {};
  if (!body.name || typeof body.name !== 'string') {
    res.status(400).json({ error: 'El nombre del globo es obligatorio.' });
    return;
  }
  const globe = createGlobe({
    id: typeof body.id === 'string' ? body.id : undefined,
    name: body.name.trim(),
    role: typeof body.role === 'string' ? body.role.trim() : 'Agente especializado',
    system_prompt:
      typeof body.system_prompt === 'string' && body.system_prompt.trim()
        ? body.system_prompt.trim()
        : `Eres ${body.name.trim()}. Cumple tu rol con precisión en español.`,
    accent_color: typeof body.accent_color === 'string' ? body.accent_color : '#22d3ee',
    icon: typeof body.icon === 'string' ? body.icon : 'sparkles',
    pos_x: typeof body.pos_x === 'number' ? body.pos_x : undefined,
    pos_y: typeof body.pos_y === 'number' ? body.pos_y : undefined,
  });
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.status(201).json(globe);
});

app.put('/api/globes/:id', (req, res) => {
  const { id } = req.params;
  const body = req.body ?? {};
  const updated = updateGlobe(id, {
    name: typeof body.name === 'string' ? body.name : undefined,
    role: typeof body.role === 'string' ? body.role : undefined,
    system_prompt: typeof body.system_prompt === 'string' ? body.system_prompt : undefined,
    accent_color: typeof body.accent_color === 'string' ? body.accent_color : undefined,
    icon: typeof body.icon === 'string' ? body.icon : undefined,
    pos_x: typeof body.pos_x === 'number' ? Math.max(6, Math.min(94, body.pos_x)) : undefined,
    pos_y: typeof body.pos_y === 'number' ? Math.max(10, Math.min(90, body.pos_y)) : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json(updated);
});

app.delete('/api/globes/:id', (req, res) => {
  const ok = deleteGlobe(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json({ ok: true });
});

app.get('/api/globes/:id/messages', (req, res) => {
  res.json(getGlobeMessages(req.params.id));
});

app.post('/api/globes/:id/message', async (req, res) => {
  const { id } = req.params;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const globe = getGlobeById(id);
  if (!globe) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  if (!message) {
    res.status(400).json({ error: 'Mensaje vacío.' });
    return;
  }

  try {
    setGlobeStatus(id, 'processing');
    eventBus.emitTentaclePulse({
      globeId: id,
      direction: 'octopus_to_globe',
      color: globe.accent_color,
      label: 'Consulta directa en inspector',
      timestamp: Date.now(),
    });
    eventBus.emitSnapshot(buildSystemSnapshot());

    const reply = await invokeIsolatedGlobe(id, message, null);
    saveArtifactToDisk(
      id,
      'inspector',
      `chat_${Date.now()}.md`,
      `# Sesión Aislada ${globe.name}\n\n**Entrada:** ${message}\n\n**Salida:**\n${reply}\n`
    );
    setGlobeStatus(id, 'completed');
    eventBus.emitSnapshot(buildSystemSnapshot());

    setTimeout(() => {
      if (!jellyfishSwarm.isRunning()) {
        setGlobeStatus(id, 'idle');
        eventBus.emitSnapshot(buildSystemSnapshot());
      }
    }, 2000);

    res.json({ reply, messages: getGlobeMessages(id) });
  } catch (err: unknown) {
    setGlobeStatus(id, 'error');
    eventBus.emitSnapshot(buildSystemSnapshot());
    const errMsg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errMsg });
  }
});

app.delete('/api/globes/:id/messages', (req, res) => {
  clearGlobeMessages(req.params.id);
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json({ ok: true });
});

// Per-Globe ChatGPT Persistent Session Endpoints
app.post('/api/globes/:id/chatgpt/start-login', (req, res) => {
  const { id } = req.params;
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const globe = getGlobeById(id);
  if (!globe) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  if (!email || !password) {
    res.status(400).json({ error: 'Introduce tu correo electrónico y contraseña para iniciar sesión.' });
    return;
  }

  // Never persist raw password to SQLite or disk; update session metadata and profile folder
  const updated = updateGlobe(id, {
    session_status: 'awaiting_2fa',
    session_email: email,
  });
  saveArtifactToDisk(
    path.join('sesiones_chatgpt', id),
    null,
    'perfil_estado.json',
    JSON.stringify({ globeId: id, email, status: 'awaiting_2fa', updatedAt: new Date().toISOString() }, null, 2)
  );
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json(updated);
});

app.post('/api/globes/:id/chatgpt/verify-code', (req, res) => {
  const { id } = req.params;
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const globe = getGlobeById(id);
  if (!globe) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  if (!code || code.length < 4) {
    res.status(400).json({ error: 'Introduce el código de verificación enviado a tu correo.' });
    return;
  }

  const verifiedAt = new Date().toISOString();
  const updated = updateGlobe(id, {
    session_status: 'connected',
    session_last_verified_at: verifiedAt,
  });
  saveArtifactToDisk(
    path.join('sesiones_chatgpt', id),
    null,
    'perfil_estado.json',
    JSON.stringify(
      {
        globeId: id,
        email: globe.session_email,
        status: 'connected',
        persistentProfile: globe.session_profile_dir,
        verifiedAt,
      },
      null,
      2
    )
  );
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json(updated);
});

app.post('/api/globes/:id/chatgpt/disconnect', (req, res) => {
  const { id } = req.params;
  const globe = getGlobeById(id);
  if (!globe) {
    res.status(404).json({ error: 'Globo no encontrado.' });
    return;
  }
  const updated = updateGlobe(id, {
    session_status: 'pending_login',
    session_last_verified_at: null,
  });
  saveArtifactToDisk(
    path.join('sesiones_chatgpt', id),
    null,
    'perfil_estado.json',
    JSON.stringify({ globeId: id, status: 'pending_login', updatedAt: new Date().toISOString() }, null, 2)
  );
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json(updated);
});

// Medusas CRUD
app.post('/api/medusas', (req, res) => {
  const body = req.body ?? {};
  const existing = getMedusas();
  let idx = existing.length + 1;
  while (existing.some((m) => m.id === `M${idx}`)) {
    idx++;
  }
  const id = `M${idx}`;
  const medusa = createMedusa({
    id,
    run_id: null,
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : `${id}: Vigía Personalizada`,
    role_type: body.role_type || 'controller',
    source_globe_id: typeof body.source_globe_id === 'string' && body.source_globe_id ? body.source_globe_id : null,
    target_globe_id: typeof body.target_globe_id === 'string' && body.target_globe_id ? body.target_globe_id : 'G1',
    delay_seconds: typeof body.delay_seconds === 'number' ? Math.max(0, body.delay_seconds) : 2,
    depends_on_step_id: null,
    condition_type: body.condition_type || 'always',
    loop_target_globe_id:
      typeof body.loop_target_globe_id === 'string' && body.loop_target_globe_id ? body.loop_target_globe_id : null,
    max_iterations: typeof body.max_iterations === 'number' ? body.max_iterations : 2,
    current_iteration: 0,
    status: 'idle',
    rule_description:
      typeof body.rule_description === 'string' && body.rule_description.trim()
        ? body.rule_description.trim()
        : 'Supervisa dependencias y tiempos entre nodos asignados.',
    instruction_template: 'Notifica al Pulpo cuando la regla de tiempo o dependencia se cumpla.',
    pos_x: 32 + ((idx * 11) % 36),
    pos_y: 22 + ((idx * 17) % 56),
  });
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.status(201).json(medusa);
});

app.delete('/api/medusas/:id', (req, res) => {
  const ok = deleteMedusa(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Medusa no encontrada.' });
    return;
  }
  eventBus.emitSnapshot(buildSystemSnapshot());
  res.json({ ok: true });
});

// Workflow Controls
app.post('/api/workflow/pause', (_req, res) => {
  jellyfishSwarm.pause();
  res.json({ ok: true });
});

app.post('/api/workflow/resume', (_req, res) => {
  jellyfishSwarm.resume();
  res.json({ ok: true });
});

app.post('/api/workflow/stop', (_req, res) => {
  jellyfishSwarm.stop();
  res.json({ ok: true });
});

// Local SQLite & File Repository inspection
app.get('/api/repository/db', (_req, res) => {
  res.json(getDatabaseSummary());
});

app.get('/api/repository/files', (_req, res) => {
  res.json({ files: listLocalArtifacts() });
});

app.get('/api/repository/file', (req, res) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  if (!relPath) {
    res.status(400).json({ error: 'Falta el parámetro path.' });
    return;
  }
  const content = readLocalArtifact(relPath);
  if (content === null) {
    res.status(404).json({ error: 'Archivo no encontrado.' });
    return;
  }
  res.json({ path: relPath, content });
});

// Python FastAPI Antigravity Export Bundle endpoint
app.get('/api/python-bundle', (_req, res) => {
  const pyDir = path.join(process.cwd(), 'python_antigravity_app');
  if (!fs.existsSync(pyDir)) {
    res.json({ files: [] });
    return;
  }
  const collected: Array<{ path: string; content: string }> = [];
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__pycache__' || entry.name === 'repositorio_archivos') continue;
        walk(full);
      } else if (entry.isFile()) {
        collected.push({
          path: path.relative(pyDir, full).replace(/\\/g, '/'),
          content: fs.readFileSync(full, 'utf-8'),
        });
      }
    }
  }
  walk(pyDir);
  res.json({ files: collected });
});

async function startServer() {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OCTO-FLOW AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
