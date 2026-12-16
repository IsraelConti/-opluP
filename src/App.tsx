import { useCallback, useEffect, useState } from 'react';
import {
  Database,
  FileCode2,
  FolderOpen,
  HelpCircle,
  Home,
  Plus,
  Settings,
} from 'lucide-react';
import { OctopusStage } from './components/OctopusStage';
import { TimelineMonitor } from './components/TimelineMonitor';
import { MainChat } from './components/MainChat';
import { GlobeInspectorModal } from './components/GlobeInspectorModal';
import { MedusaInspectorModal } from './components/MedusaInspectorModal';
import { GlobalConfigModal } from './components/GlobalConfigModal';
import { LocalRepoViews } from './components/LocalRepoViews';
import type {
  GlobalSettings,
  GlobeNode,
  MedusaNode,
  MedusaPulseEvent,
  MedusaRoleType,
  OctopusState,
  SystemSnapshot,
  TentaclePulseEvent,
} from './types';

export default function App() {
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [tentaclePulses, setTentaclePulses] = useState<TentaclePulseEvent[]>([]);
  const [medusaPulses, setMedusaPulses] = useState<MedusaPulseEvent[]>([]);

  // Modal & Inspector States
  const [selectedGlobe, setSelectedGlobe] = useState<GlobeNode | null>(null);
  const [globeInitialTab, setGlobeInitialTab] = useState<'chat' | 'chatgpt' | 'config'>('chat');
  const [creatingGlobe, setCreatingGlobe] = useState(false);

  const [selectedMedusa, setSelectedMedusa] = useState<MedusaNode | null>(null);
  const [creatingMedusa, setCreatingMedusa] = useState(false);

  const [showGlobalConfig, setShowGlobalConfig] = useState(false);
  const [repoModal, setRepoModal] = useState<'sqlite' | 'files' | 'python' | 'help' | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = (await res.json()) as SystemSnapshot;
        setSnapshot(data);
      }
    } catch {
      // Ignore transient poll errors; SSE handles reconnection
    }
  }, []);

  useEffect(() => {
    void refreshState();

    const es = new EventSource('/api/events');

    es.addEventListener('snapshot', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as SystemSnapshot;
        setSnapshot(data);
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener('octopus_update', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          octopusState: OctopusState;
          octopusThought: string;
        };
        setSnapshot((prev) =>
          prev
            ? { ...prev, octopusState: data.octopusState, octopusThought: data.octopusThought }
            : prev
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('tentacle_pulse', (ev) => {
      try {
        const pulse = JSON.parse((ev as MessageEvent).data) as TentaclePulseEvent;
        setTentaclePulses((prev) => [...prev.slice(-12), pulse]);
      } catch {
        // ignore
      }
    });

    es.addEventListener('medusa_pulse', (ev) => {
      try {
        const pulse = JSON.parse((ev as MessageEvent).data) as MedusaPulseEvent;
        setMedusaPulses((prev) => [...prev.slice(-12), pulse]);
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
    };
  }, [refreshState]);

  const handleSendMessage = async (text: string) => {
    await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text }),
    });
  };

  const handleClearChat = async () => {
    await fetch('/api/chat', { method: 'DELETE' });
  };

  const handleMoveGlobe = async (globeId: string, posX: number, posY: number) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            globes: prev.globes.map((g) => (g.id === globeId ? { ...g, pos_x: posX, pos_y: posY } : g)),
          }
        : prev
    );
    await fetch(`/api/globes/${encodeURIComponent(globeId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pos_x: posX, pos_y: posY }),
    });
  };

  const handleCreateGlobe = async (data: {
    name: string;
    role: string;
    system_prompt: string;
    accent_color: string;
    icon: string;
  }) => {
    await fetch('/api/globes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    await refreshState();
  };

  const handleUpdateGlobe = async (
    id: string,
    data: {
      name: string;
      role: string;
      system_prompt: string;
      accent_color: string;
      icon: string;
    }
  ) => {
    await fetch(`/api/globes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    await refreshState();
  };

  const handleDeleteGlobe = async (id: string) => {
    await fetch(`/api/globes/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await refreshState();
  };

  const handleCreateMedusa = async (payload: {
    name: string;
    role_type: MedusaRoleType;
    source_globe_id: string | null;
    target_globe_id: string;
    delay_seconds: number;
    condition_type: 'always' | 'needs_revision' | 'approved';
    loop_target_globe_id: string | null;
    max_iterations: number;
    rule_description: string;
  }) => {
    await fetch('/api/medusas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refreshState();
  };

  const handleDeleteMedusa = async (id: string) => {
    await fetch(`/api/medusas/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await refreshState();
  };

  const handleSaveGlobalConfig = async (patch: Partial<GlobalSettings>) => {
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    await refreshState();
  };

  const handlePauseWorkflow = async () => {
    await fetch('/api/workflow/pause', { method: 'POST' });
  };

  const handleResumeWorkflow = async () => {
    await fetch('/api/workflow/resume', { method: 'POST' });
  };

  const handleStopWorkflow = async () => {
    await fetch('/api/workflow/stop', { method: 'POST' });
  };

  const handleTriggerSampleWorkflow = async () => {
    await handleSendMessage(
      'Quiero que G1 cree el guion técnico de una calculadora de interés compuesto, luego G2 genere el código limpio en Python, G4 lo audite y si encuentra fallos lo devuelva a G1 para corregirlo, y por último G5 entregue el resumen final.'
    );
  };

  if (!snapshot) {
    return (
      <div className="h-screen w-screen bg-[#050914] flex items-center justify-center text-cyan-200 text-sm font-display">
        Inicializando repositorio local y enjambre OCTO-FLOW AI...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#050914] text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-6 px-4 border-b border-cyan-500/20 bg-[#070e20]/95 backdrop-blur-md z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400/25 to-violet-500/30 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#67e8f9" strokeWidth="1.8">
              <circle cx="12" cy="9" r="5" />
              <path d="M7 13c-2 2-3 5-2 7M10 14c-1 2.5-1 5 0 7M14 14c1 2.5 1 5 0 7M17 13c2 2 3 5 2 7" />
            </svg>
          </div>
          <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
            OCTO-FLOW AI
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            |
          </span>
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 truncate">
            <span className="whitespace-nowrap">Repositorio Local (SQLite)</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              Cuenta Compartida:{' '}
              <strong className={snapshot.settings.api_connected ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                {snapshot.settings.api_connected ? 'Conectada' : 'Pendiente'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedGlobe(null);
              setCreatingGlobe(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/45 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo Globo
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMedusa(null);
              setCreatingMedusa(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/15 border border-violet-400/45 text-xs font-medium text-violet-200 hover:bg-violet-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Medusa
          </button>

          <button
            type="button"
            onClick={() => setShowGlobalConfig(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Configuración Global
          </button>
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Navigation Rail */}
        <nav className="w-14 shrink-0 border-r border-cyan-500/15 bg-[#060b19] flex flex-col items-center justify-between py-3 z-20">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setRepoModal(null)}
              title="Lienzo Interactivo Pulpo & Medusas"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                repoModal === null
                  ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
              }`}
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRepoModal('sqlite')}
              title="Base de Datos Local SQLite (repositorio_local.db)"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                repoModal === 'sqlite'
                  ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
              }`}
            >
              <Database className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRepoModal('files')}
              title="Archivos Locales (/repositorio_archivos/)"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                repoModal === 'files'
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRepoModal('python')}
              title="Proyecto Python FastAPI para Google Antigravity"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                repoModal === 'python'
                  ? 'bg-violet-500/20 border border-violet-400/50 text-violet-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
              }`}
            >
              <FileCode2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setRepoModal('help')}
              title="Guía de uso del circuito"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowGlobalConfig(true)}
              title="Configuración Global"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </nav>

        {/* Center Stage + Bottom Timeline Monitor */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="flex-1 min-h-0 relative">
            <OctopusStage
              globes={snapshot.globes}
              medusas={snapshot.medusas}
              octopusState={snapshot.octopusState}
              octopusThought={snapshot.octopusThought}
              tentaclePulses={tentaclePulses}
              medusaPulses={medusaPulses}
              onSelectGlobe={(g, initialTab = 'chat') => {
                setCreatingGlobe(false);
                setGlobeInitialTab(initialTab);
                setSelectedGlobe(g);
              }}
              onSelectMedusa={(m) => {
                setCreatingMedusa(false);
                setSelectedMedusa(m);
              }}
              onMoveGlobe={handleMoveGlobe}
            />
          </div>

          <TimelineMonitor
            activeRun={snapshot.activeRun}
            tasks={snapshot.timelineTasks}
            medusas={snapshot.medusas}
            onPause={handlePauseWorkflow}
            onResume={handleResumeWorkflow}
            onStop={handleStopWorkflow}
            onSelectMedusa={(m) => {
              setCreatingMedusa(false);
              setSelectedMedusa(m);
            }}
            onTriggerSampleWorkflow={handleTriggerSampleWorkflow}
          />
        </main>

        {/* Right Chat Panel */}
        <MainChat
          messages={snapshot.chatMessages}
          globes={snapshot.globes}
          medusas={snapshot.medusas}
          onSendMessage={handleSendMessage}
          onClearChat={handleClearChat}
          onSelectGlobeById={(id) => {
            const g = snapshot.globes.find((x) => x.id === id);
            if (g) {
              setCreatingGlobe(false);
              setSelectedGlobe(g);
            }
          }}
          onSelectMedusaById={(id) => {
            const m = snapshot.medusas.find((x) => x.id === id);
            if (m) {
              setCreatingMedusa(false);
              setSelectedMedusa(m);
            }
          }}
        />
      </div>

      {/* Modals */}
      {(selectedGlobe || creatingGlobe) && (
        <GlobeInspectorModal
          globe={snapshot.globes.find((x) => x.id === selectedGlobe?.id) || selectedGlobe}
          isCreating={creatingGlobe}
          initialTab={globeInitialTab}
          settings={snapshot.settings}
          onClose={() => {
            setSelectedGlobe(null);
            setCreatingGlobe(false);
          }}
          onCreate={handleCreateGlobe}
          onUpdate={handleUpdateGlobe}
          onDelete={handleDeleteGlobe}
          onOpenGlobalSettings={() => {
            setSelectedGlobe(null);
            setCreatingGlobe(false);
            setShowGlobalConfig(true);
          }}
        />
      )}

      {(selectedMedusa || creatingMedusa) && (
        <MedusaInspectorModal
          medusa={selectedMedusa}
          isCreating={creatingMedusa}
          globes={snapshot.globes}
          onClose={() => {
            setSelectedMedusa(null);
            setCreatingMedusa(false);
          }}
          onCreate={handleCreateMedusa}
          onDelete={handleDeleteMedusa}
        />
      )}

      {showGlobalConfig && (
        <GlobalConfigModal
          settings={snapshot.settings}
          onClose={() => setShowGlobalConfig(false)}
          onSave={handleSaveGlobalConfig}
        />
      )}

      {repoModal && <LocalRepoViews activeView={repoModal} onClose={() => setRepoModal(null)} />}
    </div>
  );
}
