import React, { useEffect, useState } from 'react';
import { Database, FolderOpen, FileCode2, Download, Copy, Check, X, FileText } from 'lucide-react';
import type { LocalFileArtifact, WorkflowRun } from '../types';

interface LocalRepoViewsProps {
  activeView: 'sqlite' | 'files' | 'python' | 'help';
  onClose: () => void;
}

export const LocalRepoViews: React.FC<LocalRepoViewsProps> = ({ activeView, onClose }) => {
  const [dbSummary, setDbSummary] = useState<{
    tables: Array<{ name: string; count: number }>;
    runs: WorkflowRun[];
  } | null>(null);

  const [files, setFiles] = useState<LocalFileArtifact[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedFileContent, setSelectedFileContent] = useState<string>('');

  const [pyFiles, setPyFiles] = useState<Array<{ path: string; content: string }>>([]);
  const [selectedPyPath, setSelectedPyPath] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (activeView === 'sqlite') {
      fetch('/api/repository/db')
        .then((r) => r.json())
        .then(setDbSummary)
        .catch(() => {});
    } else if (activeView === 'files') {
      fetch('/api/repository/files')
        .then((r) => r.json())
        .then((d) => {
          const list = d.files || [];
          setFiles(list);
          if (list.length > 0 && !selectedFilePath) {
            void loadDiskFile(list[0].relativePath);
          }
        })
        .catch(() => {});
    } else if (activeView === 'python') {
      fetch('/api/python-bundle')
        .then((r) => r.json())
        .then((d) => {
          const list = d.files || [];
          setPyFiles(list);
          if (list.length > 0 && !selectedPyPath) {
            setSelectedPyPath(list[0].path);
          }
        })
        .catch(() => {});
    }
  }, [activeView]);

  const loadDiskFile = async (relPath: string) => {
    setSelectedFilePath(relPath);
    try {
      const res = await fetch(`/api/repository/file?path=${encodeURIComponent(relPath)}`);
      const data = await res.json();
      setSelectedFileContent(data.content || '');
    } catch {
      setSelectedFileContent('Error leyendo archivo local.');
    }
  };

  const activePyFile = pyFiles.find((f) => f.path === selectedPyPath);

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadFile = (fileName: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.split('/').pop() || fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl h-[82vh] flex flex-col rounded-2xl bg-[#091227] border border-cyan-500/35 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            {activeView === 'sqlite' && <Database className="w-4 h-4 text-cyan-400" />}
            {activeView === 'files' && <FolderOpen className="w-4 h-4 text-emerald-400" />}
            {activeView === 'python' && <FileCode2 className="w-4 h-4 text-violet-400" />}
            <h3 className="text-sm font-display font-semibold text-white">
              {activeView === 'sqlite'
                ? 'Repositorio Local SQLite (repositorio_local.db)'
                : activeView === 'files'
                ? 'Repositorio Local en Disco (/repositorio_archivos/)'
                : activeView === 'python'
                ? 'Proyecto Modular Python FastAPI para Google Antigravity'
                : 'Guía Rápida de OCTO-FLOW AI'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {activeView === 'sqlite' && (
            <div className="h-full overflow-y-auto p-5 space-y-5 text-xs">
              <div>
                <h4 className="font-semibold text-slate-200 mb-2">Tablas Persistentes en Disco</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {(dbSummary?.tables || []).map((t) => (
                    <div
                      key={t.name}
                      className="rounded-xl bg-slate-900/85 border border-slate-800 p-3 flex items-center justify-between"
                    >
                      <span className="font-mono text-slate-300">{t.name}</span>
                      <span className="font-mono font-semibold text-cyan-300 tabular-nums">{t.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-slate-200 mb-2">Historial de Ejecuciones Autónomas</h4>
                {!dbSummary || dbSummary.runs.length === 0 ? (
                  <p className="text-slate-400">No hay ejecuciones registradas aún.</p>
                ) : (
                  <div className="border border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left">
                      <thead className="bg-slate-900 text-slate-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Proyecto</th>
                          <th className="px-3 py-2 font-medium">Estado</th>
                          <th className="px-3 py-2 font-medium text-right">Fecha</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {dbSummary.runs.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-900/40">
                            <td className="px-3 py-2 text-slate-200 font-medium">{r.title}</td>
                            <td className="px-3 py-2 font-mono text-cyan-300">{r.status}</td>
                            <td className="px-3 py-2 font-mono text-slate-400 text-right tabular-nums">
                              {new Date(r.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeView === 'files' && (
            <div className="h-full grid grid-cols-1 md:grid-cols-[260px_1fr]">
              <div className="border-r border-slate-800 overflow-y-auto p-3 space-y-1">
                {files.length === 0 ? (
                  <p className="text-xs text-slate-400 p-2">
                    Aún no se han exportado artefactos. Envía una orden a cualquier Globo para generar archivos en disco.
                  </p>
                ) : (
                  files.map((f) => (
                    <button
                      key={f.relativePath}
                      type="button"
                      onClick={() => loadDiskFile(f.relativePath)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                        selectedFilePath === f.relativePath
                          ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-200'
                          : 'text-slate-300 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-mono truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate">{f.relativePath}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                        {f.sizeBytes} bytes
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="flex flex-col min-h-0 p-4">
                {selectedFilePath ? (
                  <>
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800 text-xs">
                      <span className="font-mono text-emerald-300">{selectedFilePath}</span>
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(selectedFilePath, selectedFileContent)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Descargar
                      </button>
                    </div>
                    <pre className="flex-1 overflow-auto rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs font-mono text-slate-200 whitespace-pre-wrap">
                      {selectedFileContent}
                    </pre>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">Selecciona un archivo para inspeccionar su contenido.</p>
                )}
              </div>
            </div>
          )}

          {activeView === 'python' && (
            <div className="h-full grid grid-cols-1 md:grid-cols-[240px_1fr]">
              <div className="border-r border-slate-800 overflow-y-auto p-3 space-y-1">
                <p className="text-[11px] text-slate-400 px-2 pb-2">
                  Código completo en carpeta <code className="text-violet-300">python_antigravity_app/</code> listo para
                  ejecutar en local sin GitHub.
                </p>
                {pyFiles.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedPyPath(f.path)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono truncate transition-colors cursor-pointer ${
                      selectedPyPath === f.path
                        ? 'bg-violet-500/20 border border-violet-400/40 text-violet-200'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    {f.path}
                  </button>
                ))}
              </div>
              <div className="flex flex-col min-h-0 p-4">
                {activePyFile ? (
                  <>
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800 text-xs">
                      <span className="font-mono text-violet-300">python_antigravity_app/{activePyFile.path}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(activePyFile.content)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
                        >
                          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copied ? 'Copiado' : 'Copiar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadFile(activePyFile.path, activePyFile.content)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-violet-600 text-white hover:bg-violet-500 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar
                        </button>
                      </div>
                    </div>
                    <pre className="flex-1 overflow-auto rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-[11px] font-mono text-slate-200 leading-relaxed">
                      {activePyFile.content}
                    </pre>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">Cargando archivos Python...</p>
                )}
              </div>
            </div>
          )}

          {activeView === 'help' && (
            <div className="h-full overflow-y-auto p-6 space-y-4 text-xs text-slate-300 leading-relaxed">
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4">
                <h4 className="font-display font-semibold text-cyan-300 text-sm mb-1">
                  1. El Pulpo (IA Arquitecta con Lápiz)
                </h4>
                <p>
                  En el centro del lienzo, El Pulpo recibe tus peticiones desde el Chat Principal. Si detecta un
                  proyecto complejo, enciende su lápiz luminoso, diseña el flujo DAG y despliega las Medusas
                  programadoras.
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4">
                <h4 className="font-display font-semibold text-violet-300 text-sm mb-1">
                  2. Las Medusas (Enjambre Programador)
                </h4>
                <p>
                  Cada Medusa controla esperas en segundos (delay), dependencias estrictas entre globos, recolección de
                  resultados, recordatorios al Pulpo para lanzar el siguiente paso y bucles de corrección (por ejemplo
                  G4 → G1) con límite de iteraciones.
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4">
                <h4 className="font-display font-semibold text-emerald-300 text-sm mb-1">
                  3. Los Globos (Cápsulas Aisladas)
                </h4>
                <p>
                  Haz clic sobre cualquier Globo para abrir su historial encapsulado, editar su system prompt o cambiar
                  su color/nombre. También puedes arrastrarlos libremente por el lienzo.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
