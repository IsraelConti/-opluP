import React, { useState } from 'react';
import { X, Clock, RotateCcw, Trash2 } from 'lucide-react';
import type { GlobeNode, MedusaNode, MedusaRoleType } from '../types';

interface MedusaInspectorModalProps {
  medusa: MedusaNode | null;
  isCreating: boolean;
  globes: GlobeNode[];
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    role_type: MedusaRoleType;
    source_globe_id: string | null;
    target_globe_id: string;
    delay_seconds: number;
    condition_type: 'always' | 'needs_revision' | 'approved';
    loop_target_globe_id: string | null;
    max_iterations: number;
    rule_description: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const MedusaInspectorModal: React.FC<MedusaInspectorModalProps> = ({
  medusa,
  isCreating,
  globes,
  onClose,
  onCreate,
  onDelete,
}) => {
  const [name, setName] = useState(medusa?.name || '');
  const [roleType, setRoleType] = useState<MedusaRoleType>(medusa?.role_type || 'timer');
  const [sourceGlobeId, setSourceGlobeId] = useState(medusa?.source_globe_id || '');
  const [targetGlobeId, setTargetGlobeId] = useState(medusa?.target_globe_id || globes[0]?.id || 'G1');
  const [delaySeconds, setDelaySeconds] = useState(medusa?.delay_seconds ?? 2);
  const [conditionType, setConditionType] = useState<'always' | 'needs_revision' | 'approved'>(
    medusa?.condition_type || 'always'
  );
  const [loopTargetGlobeId, setLoopTargetGlobeId] = useState(medusa?.loop_target_globe_id || '');
  const [maxIterations, setMaxIterations] = useState(medusa?.max_iterations ?? 2);
  const [ruleDescription, setRuleDescription] = useState(medusa?.rule_description || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreate({
      name: name.trim() || 'Medusa Vigía',
      role_type: roleType,
      source_globe_id: sourceGlobeId || null,
      target_globe_id: targetGlobeId,
      delay_seconds: Number(delaySeconds) || 0,
      condition_type: conditionType,
      loop_target_globe_id: loopTargetGlobeId || null,
      max_iterations: Number(maxIterations) || 2,
      rule_description: ruleDescription.trim() || 'Supervisa tiempos y dependencias entre globos.',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#091227] border border-violet-500/35 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-display font-semibold text-white">
              {isCreating ? 'Desplegar Nueva Medusa Programadora' : `Inspector de Medusa · ${medusa?.name}`}
            </h3>
            <p className="text-[11px] text-slate-400">
              Control autónomo de tiempos, dependencias, recogida y recordatorios al Pulpo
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

        {!isCreating && medusa ? (
          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
                <span className="text-slate-400 block mb-0.5">Estado Actual</span>
                <span className="font-mono font-semibold text-violet-300">{medusa.status}</span>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
                <span className="text-slate-400 block mb-0.5">Temporizador (Delay)</span>
                <span className="font-mono font-semibold text-amber-300 flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {medusa.delay_seconds}s
                </span>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
                <span className="text-slate-400 block mb-0.5">Flujo Vigilado</span>
                <span className="font-mono text-cyan-200">
                  {medusa.source_globe_id ? `${medusa.source_globe_id} → ` : 'Pulpo → '}
                  {medusa.target_globe_id || 'General'}
                </span>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
                <span className="text-slate-400 block mb-0.5">Bucle / Iteraciones</span>
                <span className="font-mono text-slate-200 flex items-center gap-1 tabular-nums">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                  {medusa.loop_target_globe_id
                    ? `Retorno a ${medusa.loop_target_globe_id} (${medusa.current_iteration}/${medusa.max_iterations})`
                    : `Sin bucle (${medusa.current_iteration}/${medusa.max_iterations})`}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-1.5">
              <span className="text-slate-400 block font-medium">Regla Programada por El Pulpo</span>
              <p className="text-slate-200 leading-relaxed">{medusa.rule_description}</p>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-1.5">
              <span className="text-slate-400 block font-medium">Instrucción de Recordatorio al Pulpo</span>
              <p className="text-slate-300 leading-relaxed">{medusa.instruction_template}</p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={async () => {
                  await onDelete(medusa.id);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-950/50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Retirar Medusa
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-violet-500 text-white font-semibold hover:bg-violet-400 transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1">Nombre de la Medusa</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: M5: Temporizador G2"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-violet-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Especialidad</label>
                <select
                  value={roleType}
                  onChange={(e) => setRoleType(e.target.value as MedusaRoleType)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-violet-400"
                >
                  <option value="scheduler">Scheduler (Planificadora)</option>
                  <option value="timer">Temporizador (Delay)</option>
                  <option value="loop_auditor">Bucle Auditor</option>
                  <option value="controller">Controlador</option>
                  <option value="collector">Recolectora</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-300 mb-1">Globo Origen</label>
                <select
                  value={sourceGlobeId}
                  onChange={(e) => setSourceGlobeId(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white focus:outline-none focus:border-violet-400"
                >
                  <option value="">Ninguno (Pulpo)</option>
                  {globes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Globo Destino</label>
                <select
                  value={targetGlobeId}
                  onChange={(e) => setTargetGlobeId(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white focus:outline-none focus:border-violet-400"
                >
                  {globes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Delay (seg)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white font-mono focus:outline-none focus:border-violet-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-300 mb-1">Condición</label>
                <select
                  value={conditionType}
                  onChange={(e) => setConditionType(e.target.value as 'always' | 'needs_revision' | 'approved')}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white focus:outline-none focus:border-violet-400"
                >
                  <option value="always">Siempre</option>
                  <option value="needs_revision">Si requiere corrección</option>
                  <option value="approved">Si aprobado</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Retorno Bucle</label>
                <select
                  value={loopTargetGlobeId}
                  onChange={(e) => setLoopTargetGlobeId(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white focus:outline-none focus:border-violet-400"
                >
                  <option value="">Sin bucle</option>
                  {globes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Máx. Iteraciones</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={maxIterations}
                  onChange={(e) => setMaxIterations(Number(e.target.value))}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white font-mono focus:outline-none focus:border-violet-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 mb-1">Descripción de la Regla</label>
              <textarea
                rows={2}
                value={ruleDescription}
                onChange={(e) => setRuleDescription(e.target.value)}
                placeholder="Ej: Espera a que G1 termine, aplica 2s de margen y notifica al Pulpo..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white focus:outline-none focus:border-violet-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-violet-500 text-white font-semibold hover:bg-violet-400 cursor-pointer"
              >
                Añadir Medusa
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
