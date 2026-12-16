import React from 'react';
import { Pause, Play, Square, RotateCcw, Clock, Zap } from 'lucide-react';
import type { MedusaNode, TimelineTask, WorkflowRun } from '../types';

interface TimelineMonitorProps {
  activeRun: WorkflowRun | null;
  tasks: TimelineTask[];
  medusas: MedusaNode[];
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onSelectMedusa: (medusa: MedusaNode) => void;
  onTriggerSampleWorkflow: () => void;
}

export const TimelineMonitor: React.FC<TimelineMonitorProps> = ({
  activeRun,
  tasks,
  medusas,
  onPause,
  onResume,
  onStop,
  onSelectMedusa,
  onTriggerSampleWorkflow,
}) => {
  const isRunning = activeRun?.status === 'running' || activeRun?.status === 'planning';
  const isPaused = activeRun?.status === 'paused';

  const maxSpan = Math.max(
    18,
    ...tasks.map((t) => (t.start_offset_sec || 0) + (t.duration_sec || 5) + 3)
  );

  const statusBadge =
    activeRun?.status === 'running'
      ? { label: 'En ejecución', cls: 'text-cyan-300' }
      : activeRun?.status === 'paused'
      ? { label: 'Pausado', cls: 'text-amber-300' }
      : activeRun?.status === 'completed'
      ? { label: 'Completado', cls: 'text-emerald-300' }
      : activeRun?.status === 'stopped'
      ? { label: 'Detenido', cls: 'text-rose-300' }
      : activeRun?.status === 'error'
      ? { label: 'Con error', cls: 'text-rose-400' }
      : { label: 'En espera', cls: 'text-slate-400' };

  return (
    <section className="h-52 shrink-0 border-t border-cyan-500/20 bg-[#060c1d]/92 backdrop-blur-xl flex flex-col px-4 py-2.5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-xs font-display font-semibold tracking-wide text-slate-100 whitespace-nowrap">
            Monitor de Línea de Tiempo — Enjambre de Medusas
          </h2>
          <span className="text-xs text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className={`text-xs font-medium whitespace-nowrap ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
          {activeRun && (
            <>
              <span className="text-xs text-slate-500 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-400 truncate hidden md:inline">{activeRun.title}</span>
            </>
          )}
        </div>

        {/* Execution Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPause}
            disabled={!isRunning}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-slate-800/90 border border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-amber-200 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            Pausar
          </button>
          <button
            type="button"
            onClick={onResume}
            disabled={!isPaused}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Reanudar
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={!isRunning && !isPaused}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-rose-950/60 border border-rose-500/40 text-rose-200 hover:bg-rose-900/60 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            Detener
          </button>
        </div>
      </div>

      {/* Gantt / Swarm Tracks */}
      <div className="flex-1 overflow-y-auto pt-2 pr-1">
        {tasks.length === 0 ? (
          <div className="h-full flex items-center justify-between gap-4 px-3 rounded-lg border border-slate-800/70 bg-slate-950/40">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-slate-200">
                Ningún flujo autónomo programado todavía
              </p>
              <p className="text-xs text-slate-400">
                Escribe un proyecto complejo en el Chat Principal para que El Pulpo diseñe el plan y despliegue las Medusas.
              </p>
            </div>
            <button
              type="button"
              onClick={onTriggerSampleWorkflow}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Probar flujo autónomo
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {tasks.map((task) => {
              const medusa = medusas.find((m) => m.id === task.medusa_id);
              const delayWidthPct = Math.max(0, (task.delay_seconds / maxSpan) * 100);
              const barLeftPct = Math.max(0, ((task.start_offset_sec - task.delay_seconds) / maxSpan) * 100);
              const taskWidthPct = Math.max(8, (task.duration_sec / maxSpan) * 100);

              const barColor =
                task.status === 'completed'
                  ? 'from-emerald-500/80 to-teal-400/80 border-emerald-400/70'
                  : task.status === 'running'
                  ? 'from-cyan-500/90 to-violet-500/90 border-cyan-300'
                  : task.status === 'waiting_delay'
                  ? 'from-amber-500/70 to-orange-500/70 border-amber-400'
                  : task.status === 'looped'
                  ? 'from-amber-400/85 to-pink-500/85 border-amber-300'
                  : task.status === 'error'
                  ? 'from-rose-600/85 to-red-500/85 border-rose-400'
                  : 'from-slate-700/70 to-slate-600/70 border-slate-500/60';

              return (
                <div key={task.id} className="grid grid-cols-[180px_1fr_115px] items-center gap-3 text-xs">
                  {/* Left Track Info */}
                  <button
                    type="button"
                    onClick={() => medusa && onSelectMedusa(medusa)}
                    className="flex items-center gap-2 text-left truncate hover:text-cyan-300 transition-colors cursor-pointer"
                    title="Click para inspeccionar Medusa programadora"
                  >
                    <span className="font-mono font-semibold text-cyan-300 w-7 shrink-0">{task.globe_id}</span>
                    <span className="text-slate-300 truncate">{task.title}</span>
                  </button>

                  {/* Timeline Track */}
                  <div className="relative h-6 rounded-md bg-slate-900/80 border border-slate-800/80 overflow-hidden">
                    {/* Vertical grid ticks */}
                    <div
                      className="absolute inset-0 opacity-20 pointer-events-none"
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, rgba(148,163,184,0.3) 1px, transparent 1px)',
                        backgroundSize: '12.5% 100%',
                      }}
                    />

                    {/* Delay Segment */}
                    {task.delay_seconds > 0 && (
                      <div
                        style={{ left: `${barLeftPct}%`, width: `${Math.max(4, delayWidthPct)}%` }}
                        className="absolute top-1 bottom-1 rounded-l border border-dashed border-amber-400/60 bg-amber-500/15 flex items-center justify-center text-[10px] font-mono text-amber-200 tabular-nums"
                      >
                        <Clock className="w-2.5 h-2.5 mr-0.5 shrink-0" />
                        {task.delay_seconds}s
                      </div>
                    )}

                    {/* Task Execution Bar */}
                    <div
                      style={{
                        left: `${barLeftPct + (task.delay_seconds > 0 ? Math.max(4, delayWidthPct) : 0)}%`,
                        width: `${taskWidthPct}%`,
                      }}
                      className={`absolute top-1 bottom-1 rounded bg-gradient-to-r border ${barColor} flex items-center justify-between px-2 transition-all duration-300`}
                    >
                      <span className="text-[10px] font-mono text-white/95 truncate">
                        {task.medusa_id}
                      </span>
                      {task.loop_to_globe_id && (
                        <span className="flex items-center gap-0.5 text-[10px] font-mono text-amber-200 shrink-0">
                          <RotateCcw className="w-2.5 h-2.5" />
                          {task.globe_id}→{task.loop_to_globe_id}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Status / Iteration */}
                  <div className="flex items-center justify-end gap-1.5 font-mono tabular-nums text-[11px] text-slate-400">
                    <span>
                      {task.status === 'running'
                        ? 'Ejecutando'
                        : task.status === 'waiting_delay'
                        ? 'Esperando'
                        : task.status === 'completed'
                        ? 'Listo'
                        : task.status === 'looped'
                        ? 'Bucle'
                        : task.status === 'paused'
                        ? 'Pausa'
                        : task.status === 'stopped'
                        ? 'Detenido'
                        : task.status === 'error'
                        ? 'Error'
                        : 'En cola'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>#{task.iteration}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
