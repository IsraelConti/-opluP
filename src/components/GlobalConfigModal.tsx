import React, { useState } from 'react';
import { X, ShieldCheck, Check } from 'lucide-react';
import type { GlobalSettings } from '../types';

interface GlobalConfigModalProps {
  settings: GlobalSettings;
  onClose: () => void;
  onSave: (patch: Partial<GlobalSettings>) => Promise<void>;
}

export const GlobalConfigModal: React.FC<GlobalConfigModalProps> = ({ settings, onClose, onSave }) => {
  const [profileName, setProfileName] = useState(settings.profile_name);
  const [model, setModel] = useState(settings.model);
  const [thinkingLevel, setThinkingLevel] = useState<'low' | 'medium' | 'high'>(settings.thinking_level);
  const [defaultDelay, setDefaultDelay] = useState(settings.default_delay_sec);
  const [maxLoopIterations, setMaxLoopIterations] = useState(settings.max_loop_iterations);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      profile_name: profileName.trim() || 'Arquitectura Central Pulpo',
      provider: 'Google Gemini',
      model,
      thinking_level: thinkingLevel,
      default_delay_sec: Number(defaultDelay) || 2,
      max_loop_iterations: Number(maxLoopIterations) || 2,
    });
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#091227] border border-cyan-500/35 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-display font-semibold text-white">
              Configuración Global de Cuenta Compartida
            </h3>
            <p className="text-[11px] text-slate-400">
              El Pulpo, las Medusas y todos los Globos heredan estos parámetros manteniendo sesiones aisladas
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Server-Side Credential Status */}
          <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-emerald-500/30 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <span className="font-medium text-slate-100 block">Credencial de Servidor Compartida</span>
                <span className="text-[11px] text-slate-400">
                  Gestionada automáticamente mediante secretos del entorno del servidor
                </span>
              </div>
            </div>
            <span
              className={`font-semibold ${settings.api_connected ? 'text-emerald-300' : 'text-amber-300'}`}
            >
              {settings.api_connected ? 'Conectada' : 'Sin clave en entorno'}
            </span>
          </div>

          <div>
            <label className="block text-slate-300 mb-1">Identificador de Perfil Compartido</label>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 mb-1">Modelo de IA Compartido</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Flash (Hydrogen)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Profundidad de Razonamiento</label>
              <select
                value={thinkingLevel}
                onChange={(e) => setThinkingLevel(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="low">Bajo (Baja latencia)</option>
                <option value="medium">Medio (Equilibrado)</option>
                <option value="high">Alto (Análisis profundo)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 mb-1">Delay Base de Medusas (seg)</label>
              <input
                type="number"
                min={0}
                max={15}
                value={defaultDelay}
                onChange={(e) => setDefaultDelay(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white font-mono focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Límite de Bucles (Iteraciones)</label>
              <input
                type="number"
                min={1}
                max={6}
                value={maxLoopIterations}
                onChange={(e) => setMaxLoopIterations(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white font-mono focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400 cursor-pointer"
            >
              {saved ? <Check className="w-3.5 h-3.5" /> : null}
              {saved ? 'Aplicado' : 'Guardar Configuración'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
