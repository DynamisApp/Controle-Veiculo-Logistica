import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { PinPad } from './PinPad';
import type { Resposta } from '../lib/supabase';
import { criarPinPrimeiroAcesso } from '../lib/saidas';

type Props<T> = {
  titulo: string;
  /** Nome de quem deve assinar, mostrado em destaque ("Entregue o aparelho para…") */
  entregarPara?: string;
  /** Matrícula já conhecida. Se ausente (ou editavel), a pessoa digita. */
  matricula?: string;
  editavel?: boolean;
  resumo?: ReactNode;
  termo?: string;
  onAssinar: (matricula: string, pin: string) => Promise<Resposta<T>>;
  onConcluido: (r: Resposta<T> & { ok: true }) => void;
  onFechar: () => void;
  /** Como criar o primeiro PIN (padrão: pela função de login, para supervisor, gerente e guardião) */
  criarPin?: (matricula: string, pin: string) => Promise<Resposta>;
};

type Etapa = 'matricula' | 'pin' | 'criar' | 'confirmar' | 'enviando';

/** Tela de assinatura com matrícula + PIN, usada no próprio aparelho, no do guardião ou pelo link */
export function AssinaturaPin<T>({
  titulo, entregarPara, matricula: matInicial, editavel, resumo, termo, onAssinar, onConcluido, onFechar,
  criarPin = criarPinPrimeiroAcesso,
}: Props<T>) {
  const [matricula, setMatricula] = useState(matInicial ?? '');
  const [etapa, setEtapa] = useState<Etapa>(matInicial && !editavel ? 'pin' : 'matricula');
  const [concordo, setConcordo] = useState(!termo);
  const [pin, setPin] = useState('');
  const [novoPin, setNovoPin] = useState('');
  const [erro, setErro] = useState('');

  const assinar = async (m: string, p: string) => {
    setEtapa('enviando');
    const r = await onAssinar(m, p);
    if (r.ok) {
      onConcluido(r as Resposta<T> & { ok: true });
      return;
    }
    setPin('');
    if (r.erro === 'sem_pin') {
      setErro('Primeiro acesso: crie um PIN de 4 números para esta matrícula.');
      setEtapa('criar');
    } else {
      setErro(r.mensagem);
      setEtapa('pin');
    }
  };

  useEffect(() => {
    if (pin.length < 4) return;
    const atual = pin;
    if (etapa === 'pin') {
      assinar(matricula, atual);
    } else if (etapa === 'criar') {
      setNovoPin(atual);
      setPin('');
      setErro('');
      setEtapa('confirmar');
    } else if (etapa === 'confirmar') {
      setPin('');
      if (atual !== novoPin) {
        setErro('Os dois PINs não conferem. Comece de novo.');
        setEtapa('criar');
        return;
      }
      (async () => {
        setEtapa('enviando');
        const c = await criarPin(matricula, atual);
        if (!c.ok) {
          setErro(c.mensagem);
          setEtapa('criar');
          return;
        }
        await assinar(matricula, atual);
      })();
    }
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  const tituloPin =
    etapa === 'criar' ? 'Crie o PIN (4 Números)' : etapa === 'confirmar' ? 'Digite o PIN de Novo' : 'Digite o PIN';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-fundo">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-y-auto px-5 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold text-tinta">
            <ShieldCheck className="h-6 w-6 text-marca" /> {titulo}
          </h2>
          <button onClick={onFechar} className="rounded-full p-2 active:bg-neutral-200" aria-label="Fechar">
            <X className="h-6 w-6" />
          </button>
        </div>

        {entregarPara && (
          <div className="mb-4 rounded-lg border-l-8 border-cs-amarelo bg-marca p-4 text-white">
            <p className="text-sm opacity-80">Entregue o Aparelho Para</p>
            <p className="text-xl font-bold">{entregarPara}</p>
          </div>
        )}

        {resumo && <div className="mb-4 rounded-xl bg-white p-4 text-sm text-neutral-700 shadow-sm">{resumo}</div>}

        {etapa === 'matricula' ? (
          <form
            className="flex flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^\d{4,6}$/.test(matricula)) {
                setErro('A matrícula tem de 4 a 6 números.');
                return;
              }
              setErro('');
              setEtapa('pin');
            }}
          >
            <label htmlFor="mat-assinatura" className="mb-2 font-medium text-neutral-700">Matrícula de Quem Assina</label>
            <input
              id="mat-assinatura"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={matricula}
              onChange={(e) => setMatricula(e.target.value.replace(/\D/g, ''))}
              className="h-16 rounded-xl border-2 border-neutral-300 bg-white text-center text-3xl tracking-[0.3em] outline-none focus:border-marca"
            />
            {erro && <p className="mt-3 rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            <button type="submit" className="mt-6 h-14 rounded-xl bg-marca text-lg font-semibold text-white">
              Continuar
            </button>
          </form>
        ) : (
          <div className="flex flex-col">
            {termo && etapa === 'pin' && (
              <label className="mb-4 flex gap-3 rounded-xl bg-white p-4 text-sm text-neutral-700 shadow-sm">
                <input
                  type="checkbox"
                  checked={concordo}
                  onChange={(e) => setConcordo(e.target.checked)}
                  className="mt-0.5 h-6 w-6 shrink-0 accent-marca"
                />
                <span>
                  <strong className="block text-tinta">Li e Concordo</strong>
                  {termo}
                </span>
              </label>
            )}
            <p className="mb-1 text-center text-lg font-semibold text-tinta">{tituloPin}</p>
            <p className="mb-4 text-center text-neutral-500">
              Matrícula <strong className="text-neutral-800">{matricula}</strong>
              {editavel && etapa === 'pin' && (
                <button className="ml-2 text-marca underline" onClick={() => { setEtapa('matricula'); setErro(''); }}>
                  Trocar
                </button>
              )}
            </p>
            {erro && <p className="mb-4 rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            {!concordo && etapa === 'pin' && (
              <p className="mb-4 text-center text-sm text-[#8a5a00]">Marque "Li e Concordo" para liberar o PIN.</p>
            )}
            <PinPad valor={pin} onChange={setPin} desabilitado={etapa === 'enviando' || (etapa === 'pin' && !concordo)} />
            {etapa === 'enviando' && <p className="mt-4 text-center text-neutral-500">Conferindo…</p>}
          </div>
        )}
      </div>
    </div>
  );
}
