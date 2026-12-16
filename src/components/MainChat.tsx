import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, User, Sparkles } from 'lucide-react';
import type { GlobeNode, MainChatMessage, MedusaNode } from '../types';

interface MainChatProps {
  messages: MainChatMessage[];
  globes: GlobeNode[];
  medusas: MedusaNode[];
  onSendMessage: (text: string) => Promise<void>;
  onClearChat: () => Promise<void>;
  onSelectGlobeById: (globeId: string) => void;
  onSelectMedusaById: (medusaId: string) => void;
}

export const MainChat: React.FC<MainChatProps> = ({
  messages,
  globes,
  onSendMessage,
  onClearChat,
  onSelectGlobeById,
  onSelectMedusaById,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setInput('');
    try {
      await onSendMessage(trimmed);
    } finally {
      setSending(false);
    }
  };

  const quickExamples = [
    {
      label: 'Orden directa @G1',
      text: 'Envía a G1: Redacta una propuesta breve de 3 puntos para una app educativa interactiva.',
    },
    {
      label: 'Flujo autónomo con bucle',
      text: 'Quiero que G1 cree el guion de una función de validación en Python, cuando acabe que G2 escriba el código, luego que G4 lo audite y si encuentra fallos lo devuelva a G1 para corregirlo, y finalmente G5 entregue el resumen.',
    },
  ];

  return (
    <aside className="w-80 xl:w-96 shrink-0 border-l border-cyan-500/20 bg-[#070d1f]/92 backdrop-blur-xl flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80">
        <div>
          <h2 className="text-sm font-display font-semibold text-slate-100">Chat Principal</h2>
          <p className="text-[11px] text-slate-400">Usuario ↔ El Pulpo (IA Arquitecta)</p>
        </div>
        <button
          type="button"
          onClick={onClearChat}
          title="Reiniciar conversación"
          className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Mentions Bar */}
      <div className="px-3 py-2 border-b border-slate-800/60 flex items-center gap-1.5 overflow-x-auto">
        {globes.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setInput((prev) => (prev ? `${prev} @${g.id} ` : `@${g.id} `))}
            className="px-2 py-1 rounded text-[11px] font-mono bg-slate-900/90 border border-slate-700/70 text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            @{g.id}
          </button>
        ))}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {messages.map((msg) => {
          if (msg.sender === 'user') {
            return (
              <div key={msg.id} className="flex flex-col items-end">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                  <span>Usuario</span>
                  <User className="w-3 h-3" />
                </div>
                <div className="max-w-[90%] rounded-xl rounded-tr-sm bg-cyan-600/25 border border-cyan-400/35 px-3.5 py-2.5 text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                  {msg.content}
                </div>
              </div>
            );
          }

          if (msg.sender === 'medusa') {
            return (
              <button
                key={msg.id}
                type="button"
                onClick={() => msg.medusa_id && onSelectMedusaById(msg.medusa_id)}
                className="w-full text-left rounded-lg bg-violet-950/35 border border-violet-500/35 px-3 py-2 text-xs text-violet-200 hover:border-violet-400/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] font-medium text-violet-300 mb-0.5">
                  <span>{msg.sender_label}</span>
                  <span>Inspeccionar</span>
                </div>
                <p className="leading-snug whitespace-pre-wrap">{msg.content}</p>
              </button>
            );
          }

          if (msg.sender === 'globe') {
            return (
              <button
                key={msg.id}
                type="button"
                onClick={() => msg.globe_id && onSelectGlobeById(msg.globe_id)}
                className="w-full text-left rounded-xl bg-emerald-950/30 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-slate-200 hover:border-emerald-400/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-300 mb-1">
                  <span>{msg.sender_label}</span>
                  <span className="font-normal text-emerald-400/80">Abrir globo</span>
                </div>
                <div className="leading-relaxed whitespace-pre-wrap max-h-44 overflow-y-auto pr-1">
                  {msg.content}
                </div>
              </button>
            );
          }

          if (msg.sender === 'system') {
            return (
              <div
                key={msg.id}
                className="rounded-lg bg-rose-950/35 border border-rose-500/35 px-3 py-2 text-xs text-rose-200 whitespace-pre-wrap"
              >
                <span className="font-semibold block mb-0.5">{msg.sender_label}</span>
                {msg.content}
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex flex-col items-start">
              <div className="flex items-center gap-1.5 text-[11px] text-cyan-300 mb-1 font-medium">
                <Bot className="w-3.5 h-3.5" />
                <span>{msg.sender_label}</span>
              </div>
              <div className="w-full rounded-xl rounded-tl-sm bg-slate-900/85 border border-cyan-500/25 px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                {msg.content}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Quick Prompts */}
      <div className="px-3 pt-2 pb-1 flex flex-wrap gap-1.5 border-t border-slate-800/60">
        {quickExamples.map((ex) => (
          <button
            key={ex.label}
            type="button"
            onClick={() => setInput(ex.text)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700/70 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-cyan-400" />
            {ex.label}
          </button>
        ))}
      </div>

      {/* Input Composer */}
      <form onSubmit={handleSubmit} className="p-3 pt-1.5">
        <div className="flex items-end gap-2 rounded-xl bg-slate-950/90 border border-slate-700/80 focus-within:border-cyan-400/70 px-3 py-2 transition-colors">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Escribe una orden para el Pulpo..."
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 resize-none focus:outline-none leading-relaxed"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="p-2 rounded-lg bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40 disabled:pointer-events-none transition-colors shrink-0 cursor-pointer"
            title="Enviar orden"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
};
