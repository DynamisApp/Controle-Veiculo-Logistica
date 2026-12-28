import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { AlertTriangle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { chamar } from '../lib/supabase';
import { CabecalhoMarca, FaixaValores } from '../components/Marca';
import { PinPad } from '../components/PinPad';
import { campo, rotulo } from '../components/Folha';
import type { Perfil } from '../lib/auth';

type Convite = { nome_sugerido: string | null; enviado_por: string; expira_hora: string };
type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'form'; c: Convite }
  | { tipo: 'feito' };

const OPCOES: { p: Perfil; titulo: string; ajuda: string }[] = [
  { p: 'motorista', titulo: 'Motorista', ajuda: 'Conduz o veículo e assina a retirada e a devolução' },
  { p: 'supervisor', titulo: 'Supervisor', ajuda: 'Autoriza saídas, valida manutenção, decide descontos' },
];

/** Página aberta pelo link de cadastro do WhatsApp: não exige login */
export function Cadastro() {
  const { token = '' } = useParams();
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [etapa, setEtapa] = useState<'dados' | 'pin' | 'confirmar'>('dados');
  const [nome, setNome] = useState('');
  const [matricula, setMatricula] = useState('');
  const [telefone, setTelefone] = useState('');
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [pin, setPin] = useState('');
  const [pin1, setPin1] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    chamar<Convite>('ver_convite_cadastro', { p_token: token }).then((r) => {
      if (!r.ok) return setEstado({ tipo: 'erro', mensagem: r.mensagem });
      const c = r as unknown as Convite;
      setNome(c.nome_sugerido ?? '');
      setEstado({ tipo: 'form', c });
    });
  }, [token]);

  const alternar = (p: Perfil) => setPerfis((l) => (l.includes(p) ? l.filter((x) => x !== p) : [...l, p]));

  const avancar = () => {
    setErro('');
    if (nome.trim().split(/\s+/).length < 2) return setErro('Informe o nome completo.');
    if (!/^[0-9]{4,6}$/.test(matricula)) return setErro('A matrícula deve ter de 4 a 6 números.');
    if (perfis.length === 0) return setErro('Escolha pelo menos uma função.');
    setPin(''); setEtapa('pin');
  };

  // PIN: digita, confirma e envia sozinho
  useEffect(() => {
    if (pin.length < 4 || enviando) return;
    const atual = pin;
    if (etapa === 'pin') {
      setTimeout(() => { setPin1(atual); setPin(''); setEtapa('confirmar'); }, 150);
      return;
    }
    if (etapa !== 'confirmar') return;
    if (atual !== pin1) {
      setErro('Os dois PINs não conferem. Comece de novo.');
      setTimeout(() => { setPin(''); setPin1(''); setEtapa('pin'); }, 150);
      return;
    }
    setEnviando(true);
    chamar('pedir_cadastro', {
      p_token: token, p_matricula: matricula, p_nome: nome.trim(), p_telefone: telefone || null,
      p_perfis: perfis, p_pin: atual,
    }).then((r) => {
      setEnviando(false);
      if (r.ok) return setEstado({ tipo: 'feito' });
      setErro(r.mensagem);
      setPin(''); setPin1('');
      setEtapa(/PIN/.test(r.mensagem) ? 'pin' : 'dados');
    });
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
        <CabecalhoMarca subtitulo="Cadastro no Aplicativo" />

        {estado.tipo === 'carregando' && <p className="text-center text-neutral-500">Conferindo o link…</p>}

        {estado.tipo === 'erro' && (
          <div className="rounded-xl bg-white p-6 text-center shadow-sm">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-cs-laranja" />
            <p className="text-lg font-semibold text-tinta">{estado.mensagem}</p>
          </div>
        )}

        {estado.tipo === 'feito' && (
          <div className="rounded-xl bg-white p-6 text-center shadow-sm">
            <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-cs-verde-escuro" />
            <p className="text-xl font-bold text-tinta">Pedido de Cadastro Enviado</p>
            <p className="mt-2 text-neutral-600">
              Agora é só aguardar a aprovação do administrador ou de um supervisor. Depois de aprovado, você usa a
              matrícula <strong>{matricula}</strong> e o PIN que acabou de criar.
            </p>
            {perfis.includes('supervisor') && (
              <p className="mt-3 text-sm text-neutral-500">Para entrar, abra controle-veiculo-logistica.vercel.app no celular.</p>
            )}
          </div>
        )}

        {estado.tipo === 'form' && etapa === 'dados' && (
          <div className="flex flex-col gap-3">
            <p className="text-center text-sm text-neutral-600">
              Convite de {estado.c.enviado_por} · válido até {estado.c.expira_hora}
            </p>
            <div><label className={rotulo} htmlFor="nome">Nome Completo</label>
              <input id="nome" className={campo} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={rotulo} htmlFor="mat">Matrícula</label>
                <input id="mat" inputMode="numeric" maxLength={6} className={campo} value={matricula}
                  onChange={(e) => setMatricula(e.target.value.replace(/\D/g, ''))} /></div>
              <div><label className={rotulo} htmlFor="tel">WhatsApp</label>
                <input id="tel" inputMode="tel" className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(85) 99999-9999" autoComplete="tel" /></div>
            </div>
            <div>
              <p className={rotulo}>Função</p>
              <div className="flex flex-col gap-2">
                {OPCOES.map(({ p, titulo, ajuda }) => {
                  const on = perfis.includes(p);
                  return (
                    <button key={p} type="button" onClick={() => alternar(p)} aria-pressed={on}
                      className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left ${on ? 'border-marca bg-marca/5' : 'border-neutral-200 bg-white'}`}>
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 ${on ? 'border-marca bg-marca text-white' : 'border-neutral-400'}`}>{on ? '✓' : ''}</span>
                      <span><span className="block font-semibold">{titulo}</span><span className="text-xs text-neutral-500">{ajuda}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
            {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            <button onClick={avancar} className="mt-2 h-14 rounded-xl bg-marca text-lg font-semibold text-white active:bg-neutral-800">
              Continuar Para o PIN
            </button>
            <p className="text-center text-xs text-neutral-500">O cadastro só vale depois de aprovado.</p>
          </div>
        )}

        {estado.tipo === 'form' && etapa !== 'dados' && (
          <div className="flex flex-1 flex-col">
            <button onClick={() => { setErro(''); setPin(''); setPin1(''); setEtapa('dados'); }} disabled={enviando}
              className="-ml-2 mb-2 flex items-center gap-1 self-start rounded-full p-2 text-neutral-600 active:bg-neutral-200">
              <ArrowLeft className="h-5 w-5" /> Voltar
            </button>
            <p className="mb-1 text-center text-xl font-bold text-tinta">
              {etapa === 'pin' ? 'Crie seu PIN' : 'Digite o PIN de novo'}
            </p>
            <p className="mb-6 text-center text-neutral-600">
              {etapa === 'pin' ? '4 números fáceis de lembrar. Ele vale como sua assinatura.' : 'Para conferir.'}
            </p>
            {erro && <p className="mb-6 rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            <PinPad valor={pin} onChange={(v) => { setErro(''); setPin(v); }} desabilitado={enviando} />
            {enviando && <p className="mt-6 text-center text-neutral-500">Enviando…</p>}
          </div>
        )}
      </div>
      <FaixaValores />
    </div>
  );
}
