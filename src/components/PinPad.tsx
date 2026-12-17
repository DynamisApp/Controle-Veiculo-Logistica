import { Delete } from 'lucide-react';

type Props = {
  valor: string;
  onChange: (v: string) => void;
  tamanho?: number;
  desabilitado?: boolean;
};

/** Teclado numérico grande com os dígitos ocultos */
export function PinPad({ valor, onChange, tamanho = 4, desabilitado }: Props) {
  const tecla = (d: string) => {
    if (desabilitado || valor.length >= tamanho) return;
    onChange(valor + d);
  };
  const apagar = () => !desabilitado && onChange(valor.slice(0, -1));

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex gap-4" aria-label={`${valor.length} de ${tamanho} dígitos`}>
        {Array.from({ length: tamanho }).map((_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full border-2 border-blue-900 ${i < valor.length ? 'bg-blue-900' : 'bg-transparent'}`}
          />
        ))}
      </div>
      <div className="grid w-full max-w-xs grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <BotaoTecla key={d} onClick={() => tecla(d)} desabilitado={desabilitado}>
            {d}
          </BotaoTecla>
        ))}
        <span />
        <BotaoTecla onClick={() => tecla('0')} desabilitado={desabilitado}>
          0
        </BotaoTecla>
        <BotaoTecla onClick={apagar} desabilitado={desabilitado} rotulo="Apagar">
          <Delete className="mx-auto h-7 w-7" />
        </BotaoTecla>
      </div>
    </div>
  );
}

function BotaoTecla({
  children,
  onClick,
  desabilitado,
  rotulo,
}: {
  children: React.ReactNode;
  onClick: () => void;
  desabilitado?: boolean;
  rotulo?: string;
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      disabled={desabilitado}
      onClick={onClick}
      className="h-16 rounded-2xl bg-white text-2xl font-semibold text-slate-900 shadow-sm active:bg-blue-100 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
