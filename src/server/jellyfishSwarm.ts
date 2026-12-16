import {
  addMainChatMessage,
  createMedusa,
  createWorkflowRun,
  getGlobeById,
  getGlobes,
  getLatestWorkflowRun,
  getMainChatMessages,
  getMedusas,
  getSettings,
  getTimelineTasksForRun,
  insertTimelineTask,
  saveArtifactToDisk,
  setGlobeStatus,
  updateMedusaStatus,
  updateTimelineTask,
  updateWorkflowRunStatus,
} from './database.ts';
import { invokeIsolatedGlobe, invokeOctopusText } from './aiClient.ts';
import { eventBus } from './eventBus.ts';
import type {
  MedusaNode,
  MedusaRoleType,
  SystemSnapshot,
  TimelineTask,
} from '../types.ts';

export interface PlannedStep {
  stepId: string;
  globeId: string;
  title: string;
  instructionTemplate: string;
  delaySeconds: number;
  dependsOnStepId: string | null;
  medusaName: string;
  medusaRoleType: MedusaRoleType;
  conditionType: 'always' | 'needs_revision' | 'approved';
  loopToStepId: string | null;
  loopToGlobeId: string | null;
  maxIterations: number;
}

export function buildSystemSnapshot(): SystemSnapshot {
  const activeRun = getLatestWorkflowRun();
  const activeRunId = eventBus.activeRunId || activeRun?.id || null;
  return {
    settings: getSettings(),
    octopusState: eventBus.octopusState,
    octopusThought: eventBus.octopusThought,
    globes: getGlobes(),
    medusas: getMedusas(),
    activeRun,
    timelineTasks: activeRunId ? getTimelineTasksForRun(activeRunId) : [],
    chatMessages: getMainChatMessages(120),
    activeRunId,
  };
}

class JellyfishSwarmEngine {
  private paused = false;
  private stopped = false;
  private activePromise: Promise<void> | null = null;
  private activeRunId: string | null = null;

  isRunning(): boolean {
    return this.activePromise !== null;
  }

  isPaused(): boolean {
    return this.paused;
  }

  pause(): void {
    if (!this.activeRunId) return;
    this.paused = true;
    updateWorkflowRunStatus(this.activeRunId, 'paused');
    eventBus.emitOctopus('idle', 'Ejecución pausada por el usuario. Medusas en espera.');
    const medusas = getMedusas().filter((m) => m.run_id === this.activeRunId);
    for (const m of medusas) {
      if (m.status !== 'completed') {
        updateMedusaStatus(m.id, 'paused');
      }
    }
    eventBus.emitSnapshot(buildSystemSnapshot());
  }

  resume(): void {
    if (!this.activeRunId) return;
    this.paused = false;
    updateWorkflowRunStatus(this.activeRunId, 'running');
    eventBus.emitOctopus('listening_medusa', 'Reanudando enjambre de Medusas...');
    eventBus.emitSnapshot(buildSystemSnapshot());
  }

  stop(): void {
    if (!this.activeRunId) return;
    this.stopped = true;
    this.paused = false;
    updateWorkflowRunStatus(this.activeRunId, 'stopped');
    const medusas = getMedusas().filter((m) => m.run_id === this.activeRunId);
    for (const m of medusas) {
      if (m.status !== 'completed') {
        updateMedusaStatus(m.id, 'stopped');
      }
    }
    const globes = getGlobes();
    for (const g of globes) {
      if (g.status === 'processing' || g.status === 'waiting') {
        setGlobeStatus(g.id, 'idle');
      }
    }
    const tasks = getTimelineTasksForRun(this.activeRunId);
    for (const t of tasks) {
      if (t.status === 'running' || t.status === 'waiting_delay' || t.status === 'pending') {
        updateTimelineTask(t.id, { status: 'stopped', finished_at: new Date().toISOString() });
      }
    }
    addMainChatMessage({
      sender: 'system',
      sender_label: 'Monitor de Enjambre',
      globe_id: null,
      medusa_id: null,
      run_id: this.activeRunId,
      content: 'Ejecución detenida manualmente por el usuario.',
      plan_json: null,
    });
    eventBus.emitOctopus('idle', 'Flujo detenido. Pulpo listo para nuevas órdenes.');
    eventBus.emitSnapshot(buildSystemSnapshot());
  }

  private async waitIfPausedOrDelay(seconds: number, medusaId: string, taskId: string): Promise<boolean> {
    const totalMs = Math.max(0, seconds * 1000);
    const stepMs = 200;
    let elapsed = 0;

    if (totalMs > 0) {
      updateMedusaStatus(medusaId, 'waiting_delay');
      updateTimelineTask(taskId, { status: 'waiting_delay' });
      eventBus.emitSnapshot(buildSystemSnapshot());
    }

    while (elapsed < totalMs || this.paused) {
      if (this.stopped) return false;
      await new Promise((r) => setTimeout(r, stepMs));
      if (!this.paused) {
        elapsed += stepMs;
      }
    }
    return !this.stopped;
  }

  private async checkPauseGate(): Promise<boolean> {
    while (this.paused) {
      if (this.stopped) return false;
      await new Promise((r) => setTimeout(r, 200));
    }
    return !this.stopped;
  }

  async launchWorkflow(
    runId: string,
    title: string,
    goal: string,
    planSummary: string,
    steps: PlannedStep[]
  ): Promise<void> {
    if (this.activePromise) {
      this.stop();
      await this.activePromise.catch(() => {});
    }

    this.paused = false;
    this.stopped = false;
    this.activeRunId = runId;
    eventBus.activeRunId = runId;

    createWorkflowRun({
      id: runId,
      title,
      goal,
      status: 'running',
      plan_summary: planSummary,
    });

    const settings = getSettings();
    const globes = getGlobes();
    let offsetSec = 0;

    const tasks: TimelineTask[] = [];
    const createdMedusas: MedusaNode[] = [];

    steps.forEach((step, idx) => {
      const targetGlobe = globes.find((g) => g.id === step.globeId) || globes[0];
      const medusaId = `M${idx + 1}`;
      const posX = targetGlobe ? Math.round((50 + targetGlobe.pos_x) / 2) : 45;
      const posY = targetGlobe ? Math.round((50 + targetGlobe.pos_y) / 2) : 30 + idx * 12;

      const medusa = createMedusa({
        id: medusaId,
        run_id: runId,
        name: step.medusaName || `${medusaId}: Control ${targetGlobe.id}`,
        role_type: step.medusaRoleType || (idx === 0 ? 'scheduler' : 'controller'),
        source_globe_id: step.dependsOnStepId
          ? steps.find((s) => s.stepId === step.dependsOnStepId)?.globeId || null
          : null,
        target_globe_id: targetGlobe.id,
        delay_seconds: step.delaySeconds ?? settings.default_delay_sec,
        depends_on_step_id: step.dependsOnStepId,
        condition_type: step.conditionType || 'always',
        loop_target_globe_id: step.loopToGlobeId || null,
        max_iterations: step.maxIterations || settings.max_loop_iterations,
        current_iteration: 0,
        status: 'swimming',
        rule_description: step.dependsOnStepId
          ? `Espera a ${step.dependsOnStepId}${step.delaySeconds > 0 ? ` + delay ${step.delaySeconds}s` : ''} antes de notificar al Pulpo para ${targetGlobe.id}.`
          : `Programa lanzamiento inmediato en ${targetGlobe.id}${step.delaySeconds > 0 ? ` tras ${step.delaySeconds}s` : ''}.`,
        instruction_template: step.instructionTemplate,
        pos_x: posX,
        pos_y: posY,
      });
      createdMedusas.push(medusa);

      const startOffset = step.dependsOnStepId ? offsetSec : 0;
      const taskDuration = 5;
      const task: TimelineTask = {
        id: `${runId}_${step.stepId}`,
        run_id: runId,
        step_order: idx + 1,
        medusa_id: medusaId,
        globe_id: targetGlobe.id,
        title: step.title,
        status: 'pending',
        delay_seconds: step.delaySeconds ?? 0,
        start_offset_sec: startOffset + (step.delaySeconds ?? 0),
        duration_sec: taskDuration,
        depends_on_id: step.dependsOnStepId ? `${runId}_${step.dependsOnStepId}` : null,
        loop_to_globe_id: step.loopToGlobeId || null,
        iteration: 1,
        output_excerpt: null,
        started_at: null,
        finished_at: null,
      };
      insertTimelineTask(task);
      tasks.push(task);

      offsetSec = startOffset + (step.delaySeconds ?? 0) + taskDuration;

      if (targetGlobe) {
        setGlobeStatus(targetGlobe.id, 'waiting');
      }
    });

    eventBus.emitSnapshot(buildSystemSnapshot());

    this.activePromise = this.executeDag(runId, goal, steps, tasks).finally(() => {
      this.activePromise = null;
    });
  }

  private async executeDag(
    runId: string,
    goal: string,
    steps: PlannedStep[],
    tasks: TimelineTask[]
  ): Promise<void> {
    const stepOutputs = new Map<string, string>();
    const stepStatus = new Map<string, 'pending' | 'running' | 'done' | 'error'>();
    const stepIterations = new Map<string, number>();

    for (const s of steps) {
      stepStatus.set(s.stepId, 'pending');
      stepIterations.set(s.stepId, 1);
    }

    let safetyCounter = 0;
    const maxTotalDispatches = 18;

    try {
      while (safetyCounter < maxTotalDispatches) {
        if (this.stopped) return;
        const ok = await this.checkPauseGate();
        if (!ok) return;

        const readySteps = steps.filter((s) => {
          if (stepStatus.get(s.stepId) !== 'pending') return false;
          if (!s.dependsOnStepId) return true;
          return stepStatus.get(s.dependsOnStepId) === 'done';
        });

        if (readySteps.length === 0) {
          const anyRunning = Array.from(stepStatus.values()).some((st) => st === 'running');
          if (!anyRunning) break;
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }

        // Execute ready steps concurrently (true parallel support for independent DAG branches)
        await Promise.all(
          readySteps.map(async (step) => {
            safetyCounter++;
            stepStatus.set(step.stepId, 'running');
            const idx = steps.findIndex((x) => x.stepId === step.stepId);
            const medusaId = `M${idx + 1}`;
            const taskId = `${runId}_${step.stepId}`;
            const targetGlobe = getGlobeById(step.globeId) || getGlobes()[0];
            const iter = stepIterations.get(step.stepId) || 1;

            // 1. Delay timer managed by Medusa
            const delayOk = await this.waitIfPausedOrDelay(step.delaySeconds, medusaId, taskId);
            if (!delayOk) return;

            // 2. Medusa notifies / reminds El Pulpo
            updateMedusaStatus(medusaId, 'notifying_octopus', { current_iteration: iter });
            const reminderMsg = step.dependsOnStepId
              ? `Dependencia ${step.dependsOnStepId} completada. Recordando al Pulpo enviar tarea a ${targetGlobe.id}.`
              : `Tiempo programado cumplido. Solicitando al Pulpo iniciar ${targetGlobe.id}.`;

            eventBus.emitMedusaPulse({
              medusaId,
              from: step.dependsOnStepId
                ? steps.find((x) => x.stepId === step.dependsOnStepId)?.globeId || 'octopus'
                : 'octopus',
              to: 'octopus',
              message: reminderMsg,
              color: targetGlobe.accent_color,
              timestamp: Date.now(),
            });

            addMainChatMessage({
              sender: 'medusa',
              sender_label: `Medusa ${medusaId}`,
              globe_id: targetGlobe.id,
              medusa_id: medusaId,
              run_id: runId,
              content: `[Medusa ${medusaId}: ${reminderMsg}]`,
              plan_json: null,
            });

            eventBus.emitOctopus(
              'dispatching',
              `El Pulpo recibe aviso de ${medusaId} y despacha orden hacia ${targetGlobe.name}...`
            );
            eventBus.emitTentaclePulse({
              globeId: targetGlobe.id,
              direction: 'octopus_to_globe',
              color: targetGlobe.accent_color,
              label: step.title,
              timestamp: Date.now(),
            });

            // 3. Dispatch task to isolated Globe LLM
            setGlobeStatus(targetGlobe.id, 'processing');
            const startedAt = new Date().toISOString();
            updateTimelineTask(taskId, { status: 'running', started_at: startedAt, iteration: iter });
            eventBus.emitSnapshot(buildSystemSnapshot());

            const depContext = step.dependsOnStepId
              ? `\n\n--- RESULTADO PREVIO RECOPILADO POR MEDUSA ${medusaId} (${step.dependsOnStepId}) ---\n${stepOutputs.get(step.dependsOnStepId) || ''}`
              : '';

            const promptForGlobe = `OBJETIVO GLOBAL DEL PROYECTO:\n${goal}\n\nINSTRUCCIÓN ESPECÍFICA PARA TU NODO (${targetGlobe.name}, Iteración #${iter}):\n${step.instructionTemplate}${depContext}`;

            let resultText = '';
            try {
              const t0 = Date.now();
              resultText = await invokeIsolatedGlobe(targetGlobe.id, promptForGlobe, runId);
              const elapsedSec = Math.max(2, Math.round((Date.now() - t0) / 1000));

              if (this.stopped) return;

              stepOutputs.set(step.stepId, resultText);
              saveArtifactToDisk(
                targetGlobe.id,
                runId,
                `paso_${idx + 1}_iter_${iter}.md`,
                `# ${step.title} (${targetGlobe.name})\nIteración: ${iter}\n\n${resultText}\n`
              );

              // 4. Medusa collects result from Globe
              updateMedusaStatus(medusaId, 'collecting');
              eventBus.emitTentaclePulse({
                globeId: targetGlobe.id,
                direction: 'globe_to_octopus',
                color: '#34d399',
                label: 'Entrega completada',
                timestamp: Date.now(),
              });
              eventBus.emitMedusaPulse({
                medusaId,
                from: targetGlobe.id,
                to: 'octopus',
                message: `Resultado recogido de ${targetGlobe.id}`,
                color: '#34d399',
                timestamp: Date.now(),
              });

              setGlobeStatus(targetGlobe.id, 'completed');
              updateTimelineTask(taskId, {
                status: 'completed',
                finished_at: new Date().toISOString(),
                duration_sec: elapsedSec,
                output_excerpt: resultText.slice(0, 180),
              });

              addMainChatMessage({
                sender: 'globe',
                sender_label: targetGlobe.name,
                globe_id: targetGlobe.id,
                medusa_id: medusaId,
                run_id: runId,
                content: `[Respuesta de ${targetGlobe.id}]:\n${resultText}`,
                plan_json: null,
              });

              // 5. Check Loop / Correction condition (e.g. G4 -> G1 or G3 -> G1)
              const upper = resultText.toUpperCase();
              const needsRevision =
                upper.includes('REQUIERE_CORRECCION') ||
                upper.includes('NEEDS_REVISION') ||
                (step.loopToStepId &&
                  (upper.includes('FALLO') || upper.includes('ERROR CRÍTICO')) &&
                  !upper.includes('APROBADO'));

              if (step.loopToStepId && needsRevision && iter < (step.maxIterations || 2)) {
                const targetStep = steps.find((x) => x.stepId === step.loopToStepId);
                if (targetStep) {
                  const nextIter = iter + 1;
                  stepIterations.set(step.stepId, nextIter);
                  stepIterations.set(targetStep.stepId, nextIter);
                  stepStatus.set(targetStep.stepId, 'pending');
                  stepStatus.set(step.stepId, 'pending');

                  // Also reset intermediate steps that depend on targetStep
                  for (const depS of steps) {
                    if (depS.dependsOnStepId === targetStep.stepId && depS.stepId !== step.stepId) {
                      stepStatus.set(depS.stepId, 'pending');
                    }
                  }

                  // Inject feedback into targetStep's instruction
                  targetStep.instructionTemplate = `${targetStep.instructionTemplate}\n\n[CORRECCIÓN SOLICITADA POR ${targetGlobe.id} EN ITERACIÓN ${iter}]:\n${resultText}`;

                  updateTimelineTask(taskId, { status: 'looped' });
                  updateMedusaStatus(medusaId, 'notifying_octopus', { current_iteration: nextIter });
                  eventBus.emitMedusaPulse({
                    medusaId,
                    from: targetGlobe.id,
                    to: targetStep.globeId,
                    message: `Bucle de corrección ${targetGlobe.id} → ${targetStep.globeId} (Intento ${nextIter})`,
                    color: '#fbbf24',
                    timestamp: Date.now(),
                  });

                  addMainChatMessage({
                    sender: 'medusa',
                    sender_label: `Medusa ${medusaId} (Bucle)`,
                    globe_id: targetStep.globeId,
                    medusa_id: medusaId,
                    run_id: runId,
                    content: `[Medusa ${medusaId}: Bucle ${targetGlobe.id} → ${targetStep.globeId}] Se detectaron observaciones. Devolviendo trabajo a ${targetStep.globeId} para corrección (Iteración ${nextIter}/${step.maxIterations}).`,
                    plan_json: null,
                  });

                  eventBus.emitSnapshot(buildSystemSnapshot());
                  return;
                }
              }

              stepStatus.set(step.stepId, 'done');
              updateMedusaStatus(medusaId, 'completed');
              eventBus.emitSnapshot(buildSystemSnapshot());
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : String(err);
              stepStatus.set(step.stepId, 'error');
              setGlobeStatus(targetGlobe.id, 'error');
              updateMedusaStatus(medusaId, 'error');
              updateTimelineTask(taskId, {
                status: 'error',
                finished_at: new Date().toISOString(),
                output_excerpt: errMsg,
              });
              addMainChatMessage({
                sender: 'system',
                sender_label: `Error en ${targetGlobe.id}`,
                globe_id: targetGlobe.id,
                medusa_id: medusaId,
                run_id: runId,
                content: `Error ejecutando ${targetGlobe.name}: ${errMsg}`,
                plan_json: null,
              });
              eventBus.emitSnapshot(buildSystemSnapshot());
            }
          })
        );
      }

      if (this.stopped) return;

      // Final synthesis by El Pulpo
      eventBus.emitOctopus('thinking_pencil', 'El Pulpo consolida todas las entregas recogidas por las Medusas...');
      const allOutputsSummary = steps
        .map((s) => `### ${s.globeId} — ${s.title}\n${stepOutputs.get(s.stepId) || '(Sin salida)'}`)
        .join('\n\n');

      let finalReport = '';
      try {
        finalReport = await invokeOctopusText(
          'Eres El Pulpo (IA Arquitecta Central de OCTO-FLOW AI). Presenta un resumen ejecutivo claro en español integrando los resultados obtenidos por tu equipo de Globos y Medusas.',
          `Objetivo original del usuario:\n${goal}\n\nEntregas recopiladas por las Medusas:\n${allOutputsSummary}`
        );
      } catch {
        finalReport = `Flujo completado. Se han guardado todos los artefactos individuales en /repositorio_archivos/.`;
      }

      saveArtifactToDisk('OCTOPUS', runId, 'entregable_final.md', `# Entregable Final — ${runId}\n\n**Objetivo:** ${goal}\n\n${finalReport}\n`);

      addMainChatMessage({
        sender: 'octopus',
        sender_label: 'El Pulpo (Entrega Final)',
        globe_id: null,
        medusa_id: null,
        run_id: runId,
        content: finalReport,
        plan_json: null,
      });

      updateWorkflowRunStatus(runId, 'completed');
      eventBus.emitOctopus('completed', 'Proyecto completado. Artefactos archivados en repositorio local.');
      eventBus.emitSnapshot(buildSystemSnapshot());

      // Return globes to serene idle glow after brief celebration flash
      setTimeout(() => {
        if (!this.isRunning()) {
          for (const g of getGlobes()) {
            if (g.status === 'completed') setGlobeStatus(g.id, 'idle');
          }
          eventBus.emitOctopus('idle', 'En reposo. Esperando instrucciones en el Chat Principal.');
          eventBus.emitSnapshot(buildSystemSnapshot());
        }
      }, 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      updateWorkflowRunStatus(runId, 'error');
      eventBus.emitOctopus('error', `Error en orquestación: ${msg}`);
      eventBus.emitSnapshot(buildSystemSnapshot());
    }
  }
}

export const jellyfishSwarm = new JellyfishSwarmEngine();
