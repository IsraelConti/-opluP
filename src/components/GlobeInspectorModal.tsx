import React, { useEffect, useState } from 'react';
import {
  X,
  Send,
  Trash2,
  Settings,
  Check,
  AlertCircle,
  Link2,
  ShieldCheck,
  FolderLock,
} from 'lucide-react';
import type { GlobalSettings, GlobeMessage, GlobeNode } from '../types';

interface GlobeInspectorModalProps {
  globe: GlobeNode | null;
  isCreating: boolean;
  initialTab?: 'chat' | 'chatgpt' | 'config';
  settings: GlobalSettings;
  onClose: () => void;
  onCreate: (data: {
    name: string;
    role: string;
    system_prompt: string;
    accent_color: string;
    icon: string;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    data: {
      name: string;
      role: string;
      system_prompt: string;
      accent_color: string;
      icon: string;
    }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenGlobalSettings: () => void;
}

const ACCENT_PRESETS = ['#22d3ee', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#38bdf8', '#fb7185'];
const ICON_OPTIONS = [
  { id: 'pen-tool', label: 'Redacción' },
  { id: 'code-2', label: 'Código' },
  { id: 'languages', label: 'Idiomas' },
  { id: 'shield-check', label: 'Auditoría' },
  { id: 'rocket', label: 'Despliegue' },
  { id: 'cpu', label: 'Cómputo' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'sparkles', label: 'IA General' },
];

export const GlobeInspectorModal: React.FC<GlobeInspectorModalProps> = ({
  globe,
  isCreating,
  initialTab = 'chat',
  settings,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onOpenGlobalSettings,
}) => {
  const [tab, setTab] = useState<'chat' | 'chatgpt' | 'config'>(isCreating ? 'config' : initialTab);
  const [name, setName] = useState(globe?.name || '');
  const [role, setRole] = useState(globe?.role || '');
  const [systemPrompt, setSystemPrompt] = useState(globe?.system_prompt || '');
  const [accentColor, setAccentColor] = useState(globe?.accent_color || '#22d3ee');
  const [icon, setIcon] = useState(globe?.icon || 'sparkles');

  const [messages, setMessages] = useState<GlobeMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [directInput, setDirectInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setTab(isCreating ? 'config' : initialTab);
  }, [initialTab, isCreating, globe?.id]);

  useEffect(() => {
    if (globe && !isCreating) {
      setName(globe.name);
      setRole(globe.role);
      setSystemPrompt(globe.system_prompt);
      setAccentColor(globe.accent_color);
      setIcon(globe.icon);
      setLoadingMsgs(true);
      fetch(`/api/globes/${encodeURIComponent(globe.id)}/messages`)
        .then((r) => r.json())
        .then((data) => setMessages(Array.isArray(data) ? data : []))
        .catch(() => setMessages([]))
        .finally(() => setLoadingMsgs(false));
    }
  }, [globe, isCreating]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg('El nombre del globo es obligatorio.');
      return;
    }
    if (isCreating) {
      await onCreate({
        name: name.trim(),
        role: role.trim() || 'Agente especializado',
        system_prompt: systemPrompt.trim() || `Eres ${name.trim()}. Responde en español con precisión.`,
        accent_color: accentColor,
        icon,
      });
      onClose();
    } else if (globe) {
      await onUpdate(globe.id, {
        name: name.trim(),
        role: role.trim(),
        system_prompt: systemPrompt.trim(),
        accent_color: accentColor,
        icon,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    }
  };

  const handleSendIsolated = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!globe || !directInput.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/globes/${encodeURIComponent(globe.id)}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: directInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Error al comunicarse con el globo.');
      } else {
        setMessages(data.messages || []);
        setDirectInput('');
      }
    } catch {
      setErrorMsg('Error de red al contactar con el servidor.');
    } finally {
      setSending(false);
    }
  };

  const handleClearIsolated = async () => {
    if (!globe) return;
    await fetch(`/api/globes/${encodeURIComponent(globe.id)}/messages`, { method: 'DELETE' });
    setMessages([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#091227] border border-cyan-500/35 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: accentColor, boxShadow: `0 0 12px ${accentColor}` }}
            />
            <div className="min-w-0">
              <h3 className="text-sm font-display font-semibold text-white truncate">
                {isCreating ? 'Crear Nuevo Globo ChatGPT' : `Inspector de Globo · ${globe?.name}`}
              </h3>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <Link2 className="w-3 h-3 text-cyan-400" />
                <span>
                  Pulpo Central: {settings.profile_name} ({settings.model})
                </span>
                <button
                  type="button"
                  onClick={onOpenGlobalSettings}
                  className="text-cyan-300 hover:underline cursor-pointer"
                >
                  Cambiar
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        {!isCreating && (
          <div className="flex items-center gap-1 px-5 pt-2.5 border-b border-slate-800/70">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'chat'
                  ? 'border-cyan-400 text-cyan-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Historial Aislado ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('chatgpt')}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'chatgpt'
                  ? 'border-emerald-400 text-emerald-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  globe?.session_status === 'connected'
                    ? 'bg-emerald-400'
                    : globe?.session_status === 'awaiting_2fa'
                    ? 'bg-cyan-400'
                    : 'bg-amber-400'
                }`}
              />
              Sesión ChatGPT
            </button>
            <button
              type="button"
              onClick={() => setTab('config')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'config'
                  ? 'border-cyan-400 text-cyan-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Configuración y Rol
            </button>
          </div>
        )}

        {/* Tab 1: Isolated Chat */}
        {tab === 'chat' && !isCreating && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingMsgs ? (
                <p className="text-xs text-slate-400">Cargando historial aislado...</p>
              ) : messages.length === 0 ? (
                <div className="py-10 text-center space-y-1">
                  <p className="text-xs font-medium text-slate-300">
                    Memoria interna vacía para {globe?.id}
                  </p>
                  <p className="text-xs text-slate-500">
                    Cada globo mantiene su conversación y sesión independiente de los demás globos.
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-50 ml-8'
                        : 'bg-slate-900/90 border border-slate-700/70 text-slate-200 mr-8'
                    }`}
                  >
                    <span className="block text-[10px] font-mono uppercase tracking-wide text-slate-400 mb-1">
                      {m.role === 'user' ? 'Entrada al Globo' : globe?.name}
                    </span>
                    {m.content}
                  </div>
                ))
              )}
            </div>

            {errorMsg && (
              <div className="mx-4 mb-2 flex items-center gap-2 rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSendIsolated} className="p-4 border-t border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearIsolated}
                title="Limpiar memoria aislada del globo"
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={directInput}
                onChange={(e) => setDirectInput(e.target.value)}
                placeholder={`Enviar mensaje directo a ${globe?.id}...`}
                className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={!directInput.trim() || sending}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? 'Procesando...' : 'Enviar'}
              </button>
            </form>
          </div>
        )}

        {/* Tab 2: Connection Mode (API Live vs Local Playwright) */}
        {tab === 'chatgpt' && !isCreating && globe && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
            <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Opción 1 — Modo API (Activo ahora mismo)</span>
                </div>
                <span className="font-mono text-[11px] text-emerald-300">Operativo</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>{globe.name}</strong> ya está listo y operativo con su propia sesión aislada e historial
                independiente en SQLite. No necesitas códigos 2FA ni claves separadas por cada Globo: todos comparten la
                conexión del servidor manteniendo sus conversaciones encapsuladas.
              </p>
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-cyan-300 font-semibold">
                <FolderLock className="w-4 h-4" />
                <span>Opción 2 — ChatGPT Web con Playwright (Solo en tu PC)</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Desde este entorno web en la nube no se puede abrir un navegador Chromium externo hacia{' '}
                <code className="text-cyan-300">chatgpt.com</code> (por eso no llegan códigos 2FA desde aquí).
              </p>
              <p className="text-slate-400 leading-relaxed">
                Para usar sesiones web oficiales de ChatGPT o la API directa de OpenAI (<code className="text-cyan-300">OPENAI_API_KEY</code>),
                descarga el proyecto local desde el icono <strong className="text-violet-300">Python</strong> de la barra
                izquierda y ejecútalo en tu ordenador con <code className="text-cyan-300">uvicorn main:app</code>. Allí
                Playwright abrirá el navegador real en <code className="text-cyan-300">/{globe.session_profile_dir}/</code>{' '}
                y OpenAI enviará el código a tu correo si usas login web.
              </p>
            </div>
          </div>
        )}

        {/* Tab 3: Config */}
        {(tab === 'config' || isCreating) && (
          <form onSubmit={handleSaveConfig} className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Nombre del Globo</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: G6 - Analista de Datos"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Rol Operativo</label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Ej: Procesamiento estadístico y síntesis"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Instrucción Base / System Prompt Aislado
              </label>
              <textarea
                rows={4}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Define las instrucciones exactas que seguirá este globo..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Color de Acento Neón</label>
                <div className="flex items-center gap-2">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                        accentColor === c ? 'border-white scale-110' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Icono del Nodo</label>
                <select
                  value={icon}
                  onChange={(e) => setIcon(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              {!isCreating && globe ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(globe.id);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/40 text-xs font-medium text-rose-300 hover:bg-rose-950/50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar Globo
                </button>
              ) : (
                <span className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5" />
                  Sesión independiente en perfil local
                </span>
              )}

              <div className="flex items-center gap-2">
                {savedNotice && (
                  <span className="flex items-center gap-1 text-xs text-emerald-300">
                    <Check className="w-3.5 h-3.5" />
                    Guardado
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer"
                >
                  {isCreating ? 'Crear Globo' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
