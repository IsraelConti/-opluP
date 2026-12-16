import type { Response } from 'express';
import type {
  MedusaPulseEvent,
  OctopusState,
  SystemSnapshot,
  TentaclePulseEvent,
} from '../types.ts';

class EventBus {
  private clients: Set<Response> = new Set();
  public octopusState: OctopusState = 'idle';
  public octopusThought = 'En reposo. Esperando instrucciones en el Chat Principal.';
  public activeRunId: string | null = null;

  addClient(res: Response): void {
    this.clients.add(res);
  }

  removeClient(res: Response): void {
    this.clients.delete(res);
  }

  emit(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(payload);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  emitOctopus(state: OctopusState, thought: string): void {
    this.octopusState = state;
    this.octopusThought = thought;
    this.emit('octopus_update', { octopusState: state, octopusThought: thought });
  }

  emitTentaclePulse(pulse: TentaclePulseEvent): void {
    this.emit('tentacle_pulse', pulse);
  }

  emitMedusaPulse(pulse: MedusaPulseEvent): void {
    this.emit('medusa_pulse', pulse);
  }

  emitSnapshot(snapshot: SystemSnapshot): void {
    this.emit('snapshot', snapshot);
  }
}

export const eventBus = new EventBus();
