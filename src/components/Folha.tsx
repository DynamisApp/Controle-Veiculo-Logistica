import type { ReactNode } from 'react';
import { X } from 'lucide-react';

/** Painel que sobe do rodapé, para formulários curtos. */
export function Folha({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50" onClick={onFechar}>
      <div
        role="dialog" aria-label={titulo}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-fundo p-4 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-tinta">{titulo}</h2>
          <button onClick={onFechar} className="rounded-full p-2 active:bg-neutral-200" aria-label="Fechar"><X className="h-6 w-6" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const campo = 'h-12 w-full rounded-xl border-2 border-neutral-300 bg-white px-3 text-lg outline-none focus:border-marca';
export const rotulo = 'mb-1 block text-sm font-semibold text-tinta';
