import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PinPad } from '../components/PinPad';
import { useAuth } from '../lib/auth';

type Etapa = 'matricula' | 'pin' | 'criar' | 'confirmar';

export function Login() {
  const { entrar, criarPin } = useAuth();
  const [etapa, setEtapa] = useState<Etapa>('matricula');
  const [matricula, setMatricula] = useState('');
  const [pin, setPin] = useState('');
  const [novoPin, setNovoPin] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const voltar = () => {
    setEtapa('matricula');
    setPin('');
    setNovoPin('');
    setErro('');
  };

  // Envia sozinho quando o PIN tem 4 dígitos
  useEffect(() => {
    if (pin.length < 4 || enviando) return;
    const atual = pin;
    (async () => {
      setEnviando(true);
      setErro('');
      if (etapa === 'pin') {
        const r = await entrar(matricula, atual);
        if (!r.ok) {
          if (r.erro === 'sem_pin') {
            setEtapa('criar');
          } else {
            setErro(r.mensagem);
          }
          setPin('');
        }
      } else if (etapa === 'criar') {
        setNovoPin(atual);
        setPin('');
        setEtapa('confirmar');
      } else if (etapa === 'confirmar') {
        if (atual !== novoPin) {
          setErro('Os dois PINs não conferem. Comece de novo.');
          setNovoPin('');
          setEtapa('criar');
        } else {
          const r = await criarPin(matricula, atual);
          if (!r.ok) {
            setErro(r.mensagem);
            setNovoPin('');
            setEtapa('criar');
          }
        }
        setPin('');
      }
      setEnviando(false);
    })();
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  const titulos: Record<Etapa, string> = {
    matricula: 'Entrar',
    pin: 'Digite seu PIN',
    criar: 'Primeiro acesso: crie seu PIN',
    confirmar: 'Digite o PIN de novo',
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="mb-8 flex items-center gap-3">
        <img src="/icon-192.png" alt="" className="h-12 w-12 rounded-xl" />
        <div>
          <p className="text-lg font-bold leading-tight text-blue-900">Controle Veiculo Logistica</p>
          <p className="text-sm text-slate-500">Saídas e manutenção do veículo</p>
        </div>
      </div>

      <div className="mb-6 flex items-center gap-2">
        {etapa !== 'matricula' && (
          <button onClick={voltar} className="-ml-2 rounded-full p-2 active:bg-slate-200" aria-label="Voltar">
            <ArrowLeft className="h-6 w-6" />
          </button>
        )}
        <h1 className="text-2xl font-bold text-slate-900">{titulos[etapa]}</h1>
      </div>

      {etapa === 'matricula' ? (
        <form
          className="flex flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{4,6}$/.test(matricula)) {
              setErro('');
              setEtapa('pin');
            } else {
              setErro('A matrícula tem de 4 a 6 números.');
            }
          }}
        >
          <label className="mb-2 text-base font-medium text-slate-700" htmlFor="matricula">
            Matrícula
          </label>
          <input
            id="matricula"
            inputMode="numeric"
            autoComplete="username"
            autoFocus
            maxLength={6}
            value={matricula}
            onChange={(e) => setMatricula(e.target.value.replace(/\D/g, ''))}
            className="h-16 rounded-2xl border-2 border-slate-300 bg-white px-4 text-center text-3xl tracking-[0.3em] outline-none focus:border-blue-800"
          />
          {erro && <p className="mt-4 rounded-xl bg-red-50 p-3 text-center text-red-700">{erro}</p>}
          <button
            type="submit"
            className="mt-auto h-14 rounded-2xl bg-blue-900 text-lg font-semibold text-white active:bg-blue-950"
          >
            Continuar
          </button>
        </form>
      ) : (
        <div className="flex flex-1 flex-col">
          <p className="mb-6 text-center text-slate-600">
            Matrícula <strong className="text-slate-900">{matricula}</strong>
            {etapa === 'criar' && <><br />Escolha 4 números fáceis de lembrar.</>}
          </p>
          {erro && <p className="mb-6 rounded-xl bg-red-50 p-3 text-center text-red-700">{erro}</p>}
          <PinPad valor={pin} onChange={setPin} desabilitado={enviando} />
          {enviando && <p className="mt-6 text-center text-slate-500">Conferindo…</p>}
        </div>
      )}
    </div>
  );
}
