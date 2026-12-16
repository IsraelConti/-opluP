import {
  addMainChatMessage,
  getGlobeById,
  getGlobes,
  saveArtifactToDisk,
  setGlobeStatus,
} from './database.ts';
import { invokeIsolatedGlobe, invokeOctopusJson } from './aiClient.ts';
import { eventBus } from './eventBus.ts';
import { buildSystemSnapshot, jellyfishSwarm, type PlannedStep } from './jellyfishSwarm.ts';

interface OctopusPlanOutput {
  title: string;
  planSummary: string;
  planBullets: string[];
  steps: PlannedStep[];
}

function detectDirectGlobeCommand(message: string, availableIds: string[]): { globeId: string; task: string } | null {
  const trimmed = message.trim();

  // Patterns: "@G1 analiza esto", "Envía a G1: resume...", "Envia a G2 que ...", "/G3 ..."
  const atMatch = trimmed.match(/^@(G\d+)\b[:\s-]*(.*)$/i);
  if (atMatch) {
    const id = atMatch[1].toUpperCase();
    if (availableIds.includes(id) && atMatch[2].trim()) {
      return { globeId: id, task: atMatch[2].trim() };
    }
  }

  const slashMatch = trimmed.match(/^\/(G\d+)\b[:\s-]*(.*)$/i);
  if (slashMatch) {
    const id = slashMatch[1].toUpperCase();
    if (availableIds.includes(id) && slashMatch[2].trim()) {
      return { globeId: id, task: slashMatch[2].trim() };
    }
  }

  const sendMatch = trimmed.match(/^(?:env[ií]a|manda|pasa|dile|ordena)\s+a\s+(G\d+)\b[:\s,-]*(.*)$/i);
  if (sendMatch) {
    const id = sendMatch[1].toUpperCase();
    if (availableIds.includes(id) && sendMatch[2].trim()) {
      return { globeId: id, task: sendMatch[2].trim() };
    }
  }

  return null;
}

export async function handleUserChatOrder(userMessage: string): Promise<void> {
  const globes = getGlobes();
  const availableIds = globes.map((g) => g.id);

  addMainChatMessage({
    sender: 'user',
    sender_label: 'Usuario',
    globe_id: null,
    medusa_id: null,
    run_id: null,
    content: userMessage,
    plan_json: null,
  });
  eventBus.emitSnapshot(buildSystemSnapshot());

  // 1. Check if it's a Direct Command to a specific Globe
  const direct = detectDirectGlobeCommand(userMessage, availableIds);
  if (direct) {
    const target = getGlobeById(direct.globeId);
    if (!target) return;

    eventBus.emitOctopus('dispatching', `El Pulpo dirige su tentáculo hacia ${target.name}...`);
    eventBus.emitTentaclePulse({
      globeId: target.id,
      direction: 'octopus_to_globe',
      color: target.accent_color,
      label: 'Orden directa',
      timestamp: Date.now(),
    });
    setGlobeStatus(target.id, 'processing');
    eventBus.emitSnapshot(buildSystemSnapshot());

    try {
      const reply = await invokeIsolatedGlobe(target.id, direct.task, null);
      saveArtifactToDisk(
        target.id,
        'directo',
        `orden_${Date.now()}.md`,
        `# Orden Directa a ${target.name}\n\n**Prompt:** ${direct.task}\n\n## Respuesta\n${reply}\n`
      );
      setGlobeStatus(target.id, 'completed');
      eventBus.emitTentaclePulse({
        globeId: target.id,
        direction: 'globe_to_octopus',
        color: '#34d399',
        label: 'Respuesta recibida',
        timestamp: Date.now(),
      });

      addMainChatMessage({
        sender: 'globe',
        sender_label: target.name,
        globe_id: target.id,
        medusa_id: null,
        run_id: null,
        content: `[Respuesta de ${target.id}]:\n${reply}`,
        plan_json: null,
      });
      eventBus.emitOctopus('completed', `${target.name} entregó su respuesta.`);
      eventBus.emitSnapshot(buildSystemSnapshot());

      setTimeout(() => {
        if (!jellyfishSwarm.isRunning()) {
          setGlobeStatus(target.id, 'idle');
          eventBus.emitOctopus('idle', 'En reposo. Esperando instrucciones en el Chat Principal.');
          eventBus.emitSnapshot(buildSystemSnapshot());
        }
      }, 2500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setGlobeStatus(target.id, 'error');
      addMainChatMessage({
        sender: 'system',
        sender_label: `Error en ${target.id}`,
        globe_id: target.id,
        medusa_id: null,
        run_id: null,
        content: `No se pudo completar la orden en ${target.id}: ${msg}`,
        plan_json: null,
      });
      eventBus.emitOctopus('error', msg);
      eventBus.emitSnapshot(buildSystemSnapshot());
    }
    return;
  }

  // 2. Complex / Autonomous Multi-Agent Project -> Octopus takes glowing pencil and designs DAG
  eventBus.emitOctopus(
    'thinking_pencil',
    'El Pulpo toma su lápiz luminoso y diseña la arquitectura del flujo de trabajo...'
  );
  eventBus.emitSnapshot(buildSystemSnapshot());

  const globesCatalogue = globes
    .map((g) => `- ${g.id} ("${g.name}"): ${g.role}`)
    .join('\n');

  const systemInstruction = `Eres El Pulpo, el arquitecto estratégico central de OCTO-FLOW AI.
Cuando el usuario solicita un proyecto o flujo de trabajo, diseñas un plan DAG / Máquina de Estados claro para que tu enjambre de Medusas lo programe y ejecute usando los Globos disponibles.

Globos disponibles en el lienzo:
${globesCatalogue}

Reglas de diseño:
1. Usa entre 2 y ${Math.min(6, Math.max(3, globes.length))} pasos lógicos asignando cada paso a uno de los IDs de Globo existentes (${availableIds.join(', ')}).
2. Usa "dependsOnStepId" (por ejemplo "step_1") para encadenar dependencias estrictas, o null si puede iniciar de inmediato o en paralelo.
3. Configura "delaySeconds" entre 1 y 4 segundos para que las Medusas muestren control de tiempos realista.
4. Si el usuario pide revisión, auditoría o corrección (o si usas un Globo Auditor como G4), configura "loopToStepId" y "loopToGlobeId" apuntando al paso anterior a corregir y "maxIterations": 2.
5. Escribe todo en español claro y técnico.`;

  const planSchema = {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Título corto del proyecto' },
      planSummary: { type: 'string', description: 'Resumen de 1-2 frases de la estrategia global' },
      planBullets: {
        type: 'array',
        items: { type: 'string' },
        description: 'Lista de 3-5 puntos estratégicos para mostrar en el chat',
      },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            stepId: { type: 'string', description: 'Ej: step_1, step_2' },
            globeId: { type: 'string', description: 'ID exacto de globo, ej: G1' },
            title: { type: 'string', description: 'Nombre corto del paso' },
            instructionTemplate: { type: 'string', description: 'Instrucción detallada para el globo' },
            delaySeconds: { type: 'integer', description: 'Segundos de espera programados por la Medusa (1-5)' },
            dependsOnStepId: { type: ['string', 'null'], description: 'stepId previo requerido o null' },
            medusaName: { type: 'string', description: 'Ej: M1: Scheduler, M2: Temporizador' },
            medusaRoleType: {
              type: 'string',
              enum: ['scheduler', 'timer', 'loop_auditor', 'controller', 'collector'],
            },
            conditionType: { type: 'string', enum: ['always', 'needs_revision', 'approved'] },
            loopToStepId: { type: ['string', 'null'], description: 'stepId al que volver si requiere corrección, o null' },
            loopToGlobeId: { type: ['string', 'null'], description: 'globeId al que volver si requiere corrección, o null' },
            maxIterations: { type: 'integer', description: 'Máximo de iteraciones (ej. 2)' },
          },
          required: [
            'stepId',
            'globeId',
            'title',
            'instructionTemplate',
            'delaySeconds',
            'dependsOnStepId',
            'medusaName',
            'medusaRoleType',
            'conditionType',
            'loopToStepId',
            'loopToGlobeId',
            'maxIterations',
          ],
        },
      },
    },
    required: ['title', 'planSummary', 'planBullets', 'steps'],
  };

  try {
    const plan = await invokeOctopusJson<OctopusPlanOutput>(
      systemInstruction,
      `Solicitud del usuario:\n${userMessage}`,
      planSchema
    );

    const runId = `run_${Date.now()}`;
    // Normalize globeIds so every step points to a valid existing globe
    const normalizedSteps: PlannedStep[] = plan.steps.map((s, i) => ({
      ...s,
      globeId: availableIds.includes(s.globeId) ? s.globeId : availableIds[i % availableIds.length],
      delaySeconds: Math.max(0, Math.min(8, Number(s.delaySeconds) || 1)),
      maxIterations: Math.max(1, Math.min(4, Number(s.maxIterations) || 2)),
    }));

    const bulletText = plan.planBullets.map((b) => `• ${b}`).join('\n');
    addMainChatMessage({
      sender: 'octopus',
      sender_label: 'El Pulpo (IA)',
      globe_id: null,
      medusa_id: null,
      run_id: runId,
      content: `**${plan.title}**\n${plan.planSummary}\n\n${bulletText}`,
      plan_json: JSON.stringify(normalizedSteps),
    });

    eventBus.emitOctopus(
      'listening_medusa',
      `Plan trazado (${normalizedSteps.length} nodos). Desplegando enjambre de Medusas...`
    );

    await jellyfishSwarm.launchWorkflow(runId, plan.title, userMessage, plan.planSummary, normalizedSteps);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    addMainChatMessage({
      sender: 'system',
      sender_label: 'El Pulpo (Error de Planificación)',
      globe_id: null,
      medusa_id: null,
      run_id: null,
      content: `No se pudo diseñar el flujo de trabajo: ${msg}`,
      plan_json: null,
    });
    eventBus.emitOctopus('error', msg);
    eventBus.emitSnapshot(buildSystemSnapshot());
  }
}
