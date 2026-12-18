import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, ArrowLeft, UserPlus } from 'lucide-react';
import { supabase, chamar, dispositivo } from '../lib/supabase';
import { useAuth, ehGestor } from '../lib/auth';
import { carregarPessoas, type Pessoa } from '../lib/saidas';
import { Cartao } from '../components/Layout';

type Veiculo = { id: string; placa: string; marca: string; modelo: string; status: string; viagem_ativa_numero: number | null; manut_vencidas: number };

const campo = 'h-14 w-full rounded-xl border-2 border-neutral-300 bg-white px-4 text-lg outline-none focus:border-marca';
const rotulo = 'mb-1 mt-4 block font-medium text-neutral-700';

export function NovaSaida() {
  const { usuario } = useAuth();
  const gestor = ehGestor(usuario);
  const navegar = useNavigate();

  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [sugestoes, setSugestoes] = useState<{ destinos: string[]; motivos: string[] }>({ destinos: [], motivos: [] });

  const [veiculoId, setVeiculoId] = useState('');
  const [matricula, setMatricula] = useState('');
  const [destino, setDestino] = useState('');
  const [motivo, setMotivo] = useState('');
  const [previsao, setPrevisao] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    supabase.from('veiculos_painel').select('id, placa, marca, modelo, status, viagem_ativa_numero, manut_vencidas')
      .neq('status', 'inativo').order('placa')
      .then(({ data }) => {
        const lista = (data ?? []) as Veiculo[];
        setVeiculos(lista);
        const livre = lista.find((v) => v.status === 'disponivel' && !v.viagem_ativa_numero);
        if (livre) setVeiculoId(livre.id);
      });
    carregarPessoas().then(setPessoas);
    supabase.from('viagens').select('destino, motivo').order('criada_em', { ascending: false }).limit(100)
      .then(({ data }) => {
        const contar = (xs: string[]) => [...new Set(xs)].slice(0, 15);
        setSugestoes({
          destinos: contar((data ?? []).map((d) => d.destino)),
          motivos: contar((data ?? []).map((d) => d.motivo)),
        });
      });
  }, []);

  const motorista = useMemo(() => pessoas.find((p) => p.matricula === matricula), [pessoas, matricula]);
  const matriculaCompleta = /^\d{4,6}$/.test(matricula);
  const precisaCadastro = matriculaCompleta && pessoas.length > 0 && !motorista;
  const veiculo = veiculos.find((v) => v.id === veiculoId);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!veiculoId) return setErro('Escolha o veículo.');
    if (!matriculaCompleta) return setErro('Digite a matrícula do motorista.');
    if (!destino.trim() || !motivo.trim()) return setErro('Preencha destino e motivo.');
    setEnviando(true);

    let motoristaId = motorista?.id;
    if (!motoristaId) {
      if (novoNome.trim().length < 3) {
        setEnviando(false);
        return setErro('Digite o nome completo do motorista novo.');
      }
      const c = await chamar<{ id: string }>('cadastrar_motorista', {
        p_matricula: matricula, p_nome: novoNome.trim(), p_telefone: novoTelefone || null,
      });
      if (!c.ok) {
        setEnviando(false);
        return setErro(c.mensagem);
      }
      motoristaId = c.id;
    }

    const r = await chamar<{ viagem_id: string; numero: number; status: string }>('criar_saida', {
      p_veiculo_id: veiculoId,
      p_motorista_id: motoristaId,
      p_destino: destino.trim(),
      p_motivo: motivo.trim(),
      p_previsao_retorno: previsao ? new Date(previsao).toISOString() : null,
      p_dispositivo: dispositivo(),
    });
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    navegar(`/saida/${r.viagem_id}?nova=1`, { replace: true });
  };

  return (
    <form onSubmit={salvar} className="flex flex-col pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button type="button" onClick={() => navegar(-1)} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <h1 className="text-2xl font-bold text-tinta">Nova Saída</h1>
      </div>
      <p className="mt-1 text-neutral-600">
        {gestor ? 'A saída já nasce Autorizada por você.' : 'O pedido vai para um supervisor autorizar.'}
      </p>

      <label className={rotulo} htmlFor="veiculo">Veículo</label>
      <select id="veiculo" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} className={campo}>
        <option value="">Escolha…</option>
        {veiculos.map((v) => (
          <option key={v.id} value={v.id} disabled={v.status !== 'disponivel' || !!v.viagem_ativa_numero}>
            {v.placa} · {v.marca} {v.modelo}
            {v.viagem_ativa_numero ? ` (Em Uso: Saída Nº ${v.viagem_ativa_numero})` : v.status !== 'disponivel' ? ' (Indisponível)' : ''}
          </option>
        ))}
      </select>
      {veiculo && Number(veiculo.manut_vencidas) > 0 && (
        <p className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0" /> Este veículo tem manutenção vencida. A saída é permitida, mas avise a gestão.
        </p>
      )}

      <label className={rotulo} htmlFor="matricula">Matrícula do Motorista</label>
      <input
        id="matricula" inputMode="numeric" maxLength={6} value={matricula}
        onChange={(e) => setMatricula(e.target.value.replace(/\D/g, ''))}
        className={`${campo} tracking-widest`} placeholder="Ex.: 1234"
      />
      {motorista && <p className="mt-2 rounded-lg bg-cs-verde/15 p-3 font-medium text-cs-verde-escuro">{motorista.nome}</p>}
      {precisaCadastro && (
        <Cartao className="mt-3 border-2 border-cs-amarelo">
          <p className="mb-2 flex items-center gap-2 font-semibold text-tinta">
            <UserPlus className="h-5 w-5 text-cs-laranja" /> Motorista Novo — Cadastro Rápido
          </p>
          <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome Completo" className={`${campo} mb-2`} />
          <input value={novoTelefone} onChange={(e) => setNovoTelefone(e.target.value)} inputMode="tel" placeholder="WhatsApp (Opcional)" className={campo} />
        </Cartao>
      )}

      <label className={rotulo} htmlFor="destino">Destino</label>
      <input id="destino" list="destinos" value={destino} onChange={(e) => setDestino(e.target.value)} className={campo} />
      <datalist id="destinos">{sugestoes.destinos.map((d) => <option key={d} value={d} />)}</datalist>

      <label className={rotulo} htmlFor="motivo">Motivo (O Que Vai Buscar ou Entregar)</label>
      <input id="motivo" list="motivos" value={motivo} onChange={(e) => setMotivo(e.target.value)} className={campo} />
      <datalist id="motivos">{sugestoes.motivos.map((d) => <option key={d} value={d} />)}</datalist>

      <label className={rotulo} htmlFor="previsao">Previsão de Retorno (Opcional)</label>
      <input id="previsao" type="datetime-local" value={previsao} onChange={(e) => setPrevisao(e.target.value)} className={campo} />

      {erro && <p className="mt-4 rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}

      <button
        type="submit" disabled={enviando}
        className="mt-6 h-14 rounded-xl bg-marca text-lg font-semibold text-white active:bg-neutral-800 disabled:opacity-50"
      >
        {enviando ? 'Salvando…' : gestor ? 'Autorizar Saída' : 'Registrar Pedido'}
      </button>
    </form>
  );
}
