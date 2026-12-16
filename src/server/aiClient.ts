import { GoogleGenAI } from '@google/genai';
import {
  addGlobeMessage,
  getGlobeById,
  getGlobeMessages,
  getSettings,
  updateGlobe,
} from './database.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY no está configurada en el entorno del servidor. Configúrala en Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveModel(configuredModel: string): string {
  const allowed = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  return allowed.has(configuredModel) ? configuredModel : 'gemini-4-hydrogen';
}

function buildThinkingConfig(model: string, level: 'low' | 'medium' | 'high') {
  if (model === 'gemini-3.5-flash-lite') {
    return undefined;
  }
  return { thinking_level: level };
}

export async function runWithRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('GEMINI_API_KEY')) {
        throw err;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

export async function invokeOctopusJson<T>(
  systemInstruction: string,
  prompt: string,
  schema: Record<string, unknown>
): Promise<T> {
  const settings = getSettings();
  const model = resolveModel(settings.model);
  const ai = getAiClient();

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: buildThinkingConfig(model, settings.thinking_level),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    })
  );

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('El Pulpo no recibió respuesta estructurada del modelo.');
  }
  return JSON.parse(raw) as T;
}

export async function invokeOctopusText(systemInstruction: string, prompt: string): Promise<string> {
  const settings = getSettings();
  const model = resolveModel(settings.model);
  const ai = getAiClient();

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: buildThinkingConfig(model, settings.thinking_level),
      store: false,
    })
  );

  return interaction.output_text?.trim() || 'Operación completada.';
}

export async function invokeIsolatedGlobe(
  globeId: string,
  prompt: string,
  runId: string | null = null
): Promise<string> {
  const globe = getGlobeById(globeId);
  if (!globe) {
    throw new Error(`El globo ${globeId} no existe.`);
  }

  const settings = getSettings();
  const model = resolveModel(settings.model);
  const ai = getAiClient();

  const systemInstruction = `${globe.system_prompt}\n\n[Identidad del Nodo: ${globe.name} | Rol: ${globe.role} | Perfil Compartido: ${settings.profile_name}]`;

  // Save incoming user/octopus prompt to this globe's isolated SQLite history
  addGlobeMessage({
    globe_id: globeId,
    run_id: runId,
    role: 'user',
    content: prompt,
  });

  // Build stateless replay from isolated globe history so sessions remain 100% encapsulated
  const history = getGlobeMessages(globeId).slice(-12);
  let interaction;

  if (globe.last_interaction_id) {
    try {
      interaction = await runWithRetry(() =>
        ai.interactions.create({
          model,
          input: prompt,
          previous_interaction_id: globe.last_interaction_id!,
          system_instruction: systemInstruction,
          generation_config: buildThinkingConfig(model, settings.thinking_level),
        })
      );
    } catch {
      // Fallback to stateless replay using isolated DB history
      const replayInput = history.map((m) => ({
        type: m.role === 'assistant' ? ('model_output' as const) : ('user_input' as const),
        content: [{ type: 'text' as const, text: m.content }],
      }));
      interaction = await runWithRetry(() =>
        ai.interactions.create({
          model,
          input: replayInput.length > 0 ? replayInput : prompt,
          system_instruction: systemInstruction,
          generation_config: buildThinkingConfig(model, settings.thinking_level),
          store: false,
        })
      );
    }
  } else {
    interaction = await runWithRetry(() =>
      ai.interactions.create({
        model,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: buildThinkingConfig(model, settings.thinking_level),
      })
    );
  }

  const outputText = interaction.output_text?.trim() || 'Sin respuesta generada.';

  if (interaction.id) {
    updateGlobe(globeId, { last_interaction_id: interaction.id });
  }

  addGlobeMessage({
    globe_id: globeId,
    run_id: runId,
    role: 'assistant',
    content: outputText,
  });

  return outputText;
}
