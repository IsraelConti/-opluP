const stageSvg = document.getElementById('stage-svg');
const nodesLayer = document.getElementById('nodes-layer');
const octoHud = document.getElementById('octopus-hud');
const apiStatus = document.getElementById('api-status');
const chatFeed = document.getElementById('chat-feed');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const tracksEl = document.getElementById('timeline-tracks');
const modalRoot = document.getElementById('modal-root');

let currentSnapshot = null;
let animTick = 0;

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onmessage = (ev) => {
    const payload = JSON.parse(ev.data);
    if (payload.event === 'snapshot') {
      currentSnapshot = payload.data;
      renderAll();
    }
  };
  ws.onclose = () => setTimeout(connectWebSocket, 1500);
}

async function fetchInitial() {
  const res = await fetch('/api/state');
  currentSnapshot = await res.json();
  renderAll();
}

function renderAll() {
  if (!currentSnapshot) return;
  const s = currentSnapshot;
  apiStatus.textContent = s.settings.api_connected ? 'Pulpo IA Conectado' : 'Sin GEMINI_API_KEY';
  octoHud.textContent = `${s.octopusState}: ${s.octopusThought}`;

  renderNodes(s);
  renderTimeline(s);
  renderChat(s);
}

function renderNodes(s) {
  nodesLayer.innerHTML = '';
  for (const g of s.globes) {
    const connected = g.session_status === 'connected';
    const div = document.createElement('div');
    div.className = 'globe-node';
    div.style.left = `${g.pos_x}%`;
    div.style.top = `${g.pos_y}%`;
    const borderCol = connected || g.status !== 'idle' ? g.accent_color : '#94a3b8';
    const dotCol = connected ? '#34d399' : '#fbbf24';
    div.innerHTML = `
      <div class="globe-sphere ${g.status === 'processing' ? 'processing' : ''}" style="border-color:${borderCol};position:relative;">
        <span style="position:absolute;top:8px;right:10px;width:9px;height:9px;border-radius:50%;background:${dotCol};box-shadow:0 0 8px ${dotCol};"></span>
        <span>${g.id}</span>
      </div>
      <span class="globe-label">${g.name}</span>
      <span style="font-size:10px;margin-top:2px;color:${connected ? '#34d399' : '#fbbf24'};">
        ${connected ? 'Sesión abierta' : 'Conectar ChatGPT'}
      </span>
    `;
    div.onclick = () => openGlobeModal(g);
    nodesLayer.appendChild(div);
  }

  for (const m of s.medusas) {
    const mDiv = document.createElement('div');
    mDiv.className = 'medusa-node';
    mDiv.style.left = `${m.pos_x}%`;
    mDiv.style.top = `${m.pos_y}%`;
    mDiv.textContent = `${m.name} (${m.status})`;
    nodesLayer.appendChild(mDiv);
  }
}

function buildTaperingArm(p0, p1, p2, p3, startW, endW, steps = 16) {
  const left = [];
  const right = [];
  const suckers = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
    const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
    const tx = 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
    const ty = 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const hw = endW + (startW - endW) * Math.pow(1 - t, 0.72);
    left.push(`${(x + nx * hw).toFixed(1)} ${(y + ny * hw).toFixed(1)}`);
    right.unshift(`${(x - nx * hw).toFixed(1)} ${(y - ny * hw).toFixed(1)}`);
    if (i >= 3 && i <= steps - 2 && i % 2 === 0) {
      suckers.push({ x: x + nx * hw * 0.65, y: y + ny * hw * 0.65, r: Math.max(1.4, hw * 0.4) });
    }
  }
  return {
    path: `M ${left.join(' L ')} L ${right.join(' L ')} Z`,
    suckers,
  };
}

function animateSvg() {
  animTick += 0.04;
  if (currentSnapshot) {
    const globes = currentSnapshot.globes || [];
    const octoY = 300 + Math.sin(animTick * 0.85) * 5;
    let svg = `
      <defs>
        <radialGradient id="mantleG" cx="42%" cy="28%" r="72%">
          <stop offset="0%" stop-color="#a5f3fc" />
          <stop offset="35%" stop-color="#38bdf8" />
          <stop offset="72%" stop-color="#6366f1" />
          <stop offset="100%" stop-color="#1e1b4b" />
        </radialGradient>
        <linearGradient id="armG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.9" />
          <stop offset="100%" stop-color="#6366f1" stop-opacity="0.88" />
        </linearGradient>
      </defs>`;

    globes.forEach((g, idx) => {
      const gx = g.pos_x * 10;
      const gy = g.pos_y * 6;
      const wave = Math.sin(animTick + idx * 1.2) * 20;
      const arm = buildTaperingArm(
        { x: 500, y: octoY + 10 },
        { x: 500 + (gx - 500) * 0.32 + wave, y: octoY + (gy - octoY) * 0.18 },
        { x: 500 + (gx - 500) * 0.68 - wave, y: octoY + (gy - octoY) * 0.82 },
        { x: gx, y: gy },
        10.5,
        2.2,
        18
      );
      svg += `<path d="${arm.path}" fill="url(#armG)" fill-opacity="${g.status === 'processing' ? 0.6 : 0.3}" stroke="${g.accent_color}" stroke-width="1" />`;
      arm.suckers.forEach((s) => {
        svg += `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r.toFixed(1)}" fill="#a5f3fc" opacity="0.55" />`;
      });
    });

    svg += `<g transform="translate(500, ${octoY})">
      <path d="M -38 4 C -48 -14, -56 -36, -46 -62 C -36 -86, -16 -96, 0 -96 C 16 -96, 36 -86, 46 -62 C 56 -36, 48 -14, 38 4 C 42 18, 32 32, 0 34 C -32 32, -42 18, -38 4 Z"
            fill="url(#mantleG)" stroke="#67e8f9" stroke-width="1.5" />
      <path d="M -4 -76 C -18 -76, -28 -64, -26 -48 C -24 -36, -12 -32, -4 -34 M 4 -76 C 18 -76, 28 -64, 26 -48 C 24 -36, 12 -32, 4 -34"
            fill="none" stroke="#a5f3fc" stroke-width="1.5" />
      <g transform="translate(-19,4)"><ellipse rx="10" ry="7" fill="#06142e" stroke="#67e8f9" /><rect x="-5" y="-1.5" width="10" height="3" rx="1.5" fill="#020617" /></g>
      <g transform="translate(19,4)"><ellipse rx="10" ry="7" fill="#06142e" stroke="#67e8f9" /><rect x="-5" y="-1.5" width="10" height="3" rx="1.5" fill="#020617" /></g>
      <g transform="translate(-62,-12) rotate(-36)">
        <rect x="-4" y="-36" width="8" height="46" rx="2" fill="#38bdf8" stroke="#a5f3fc" />
        <polygon points="-4,10 4,10 0,24" fill="#fef08a" />
      </g>
      <text x="0" y="64" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="600">El Pulpo (IA Arquitecta)</text>
    </g>`;

    stageSvg.innerHTML = svg;
  }
  requestAnimationFrame(animateSvg);
}

function renderTimeline(s) {
  const tasks = s.timelineTasks || [];
  if (tasks.length === 0) {
    tracksEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;">Sin tareas en curso.</div>';
    return;
  }
  tracksEl.innerHTML = tasks
    .map(
      (t) => `
      <div class="track-row">
        <span>${t.globe_id} · ${t.title}</span>
        <div class="track-bar-bg">
          <div class="track-bar" style="width:${t.status === 'completed' ? 100 : t.status === 'running' ? 65 : 25}%">${t.medusa_id} (${t.delay_seconds}s)</div>
        </div>
        <span>${t.status}</span>
      </div>`
    )
    .join('');
}

function renderChat(s) {
  chatFeed.innerHTML = (s.chatMessages || [])
    .map((m) => `<div class="msg ${m.sender}"><strong>${m.sender_label}</strong>\n${m.content}</div>`)
    .join('');
  chatFeed.scrollTop = chatFeed.scrollHeight;
}

function openGlobeModal(globe) {
  const connected = globe.session_status === 'connected';
  const awaiting2fa = globe.session_status === 'awaiting_2fa';
  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal-card">
      <h3>${globe.name} (${globe.id})</h3>
      <div style="font-size:11px;color:${connected ? '#34d399' : '#fbbf24'};">
        Sesión ChatGPT: ${connected ? 'Conectada y persistente' : awaiting2fa ? 'Esperando código 2FA' : 'Pendiente de login'}
      </div>
      <div style="border:1px solid #1e293b;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;">
        <strong style="font-size:12px;">Conexión ChatGPT (${globe.session_profile_dir || ''})</strong>
        ${
          connected
            ? `<div style="display:flex;gap:8px;">
                 <button id="cg-open" class="btn btn-cyan">Abrir Ventana ChatGPT</button>
                 <button id="cg-disc" class="btn btn-danger">Cerrar Sesión</button>
               </div>`
            : awaiting2fa
            ? `<input id="cg-code" placeholder="Código de verificación 2FA enviado al correo" />
               <button id="cg-verify" class="btn btn-cyan">Verificar Código y Guardar Sesión</button>`
            : `<input id="cg-email" type="email" value="${globe.session_email || ''}" placeholder="Correo electrónico de ChatGPT" />
               <input id="cg-pass" type="password" placeholder="Contraseña" />
               <button id="cg-login" class="btn btn-cyan">Iniciar sesión en ChatGPT</button>`
        }
      </div>
      <input id="g-name" value="${globe.name}" placeholder="Nombre" />
      <input id="g-role" value="${globe.role}" placeholder="Rol" />
      <textarea id="g-prompt" rows="3" placeholder="System prompt">${globe.system_prompt}</textarea>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button id="m-close" class="btn">Cerrar</button>
        <button id="m-save" class="btn btn-cyan">Guardar Config</button>
      </div>
    </div>`;

  document.getElementById('m-close').onclick = () => modalRoot.classList.add('hidden');
  document.getElementById('m-save').onclick = async () => {
    await fetch(`/api/globes/${globe.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: document.getElementById('g-name').value,
        role: document.getElementById('g-role').value,
        system_prompt: document.getElementById('g-prompt').value,
      }),
    });
    modalRoot.classList.add('hidden');
  };

  const loginBtn = document.getElementById('cg-login');
  if (loginBtn) {
    loginBtn.onclick = async () => {
      await fetch(`/api/globes/${globe.id}/chatgpt/start-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('cg-email').value,
          password: document.getElementById('cg-pass').value,
        }),
      });
      modalRoot.classList.add('hidden');
    };
  }

  const verifyBtn = document.getElementById('cg-verify');
  if (verifyBtn) {
    verifyBtn.onclick = async () => {
      await fetch(`/api/globes/${globe.id}/chatgpt/verify-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: document.getElementById('cg-code').value }),
      });
      modalRoot.classList.add('hidden');
    };
  }

  const openBtn = document.getElementById('cg-open');
  if (openBtn) {
    openBtn.onclick = async () => {
      await fetch(`/api/globes/${globe.id}/chatgpt/open-window`, { method: 'POST' });
    };
  }

  const discBtn = document.getElementById('cg-disc');
  if (discBtn) {
    discBtn.onclick = async () => {
      await fetch(`/api/globes/${globe.id}/chatgpt/disconnect`, { method: 'POST' });
      modalRoot.classList.add('hidden');
    };
  }
}

document.getElementById('btn-new-globe').onclick = () => {
  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal-card">
      <h3>Nuevo Globo ChatGPT</h3>
      <input id="new-g-name" placeholder="Ej: G6 - Analista" />
      <input id="new-g-role" placeholder="Rol operativo" />
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button id="ng-close" class="btn">Cancelar</button>
        <button id="ng-save" class="btn btn-cyan">Crear</button>
      </div>
    </div>`;
  document.getElementById('ng-close').onclick = () => modalRoot.classList.add('hidden');
  document.getElementById('ng-save').onclick = async () => {
    const name = document.getElementById('new-g-name').value.trim();
    const role = document.getElementById('new-g-role').value.trim();
    if (!name) return;
    await fetch('/api/globes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, role: role || 'Agente especializado' }),
    });
    modalRoot.classList.add('hidden');
  };
};

document.getElementById('btn-global-cfg').onclick = () => {
  if (!currentSnapshot) return;
  const cfg = currentSnapshot.settings;
  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal-card">
      <h3>Configuración del Pulpo Central</h3>
      <input id="cfg-profile" value="${cfg.profile_name}" placeholder="Perfil" />
      <input id="cfg-model" value="${cfg.model}" placeholder="Modelo Gemini" />
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button id="cfg-close" class="btn">Cancelar</button>
        <button id="cfg-save" class="btn btn-cyan">Guardar</button>
      </div>
    </div>`;
  document.getElementById('cfg-close').onclick = () => modalRoot.classList.add('hidden');
  document.getElementById('cfg-save').onclick = async () => {
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_name: document.getElementById('cfg-profile').value,
        model: document.getElementById('cfg-model').value,
      }),
    });
    modalRoot.classList.add('hidden');
  };
};

document.getElementById('btn-pause').onclick = () => fetch('/api/workflow/pause', { method: 'POST' });
document.getElementById('btn-resume').onclick = () => fetch('/api/workflow/resume', { method: 'POST' });
document.getElementById('btn-stop').onclick = () => fetch('/api/workflow/stop', { method: 'POST' });

chatForm.onsubmit = async (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  chatInput.value = '';
  await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: msg }),
  });
};

fetchInitial();
connectWebSocket();
requestAnimationFrame(animateSvg);
