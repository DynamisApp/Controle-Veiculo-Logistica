import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CarFront, ChevronRight, Clock, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth, ehGestor } from '../lib/auth';
import type { Viagem } from '../lib/saidas';
import { Cartao } from '../components/Layout';
import { dataHora, haQuanto, km, prazo, situacaoManutencao, statusViagem,
  type SituacaoManutencao, type StatusViagem } from '../lib/formato';

type Veiculo = {
  id: string;
  placa: string;
  marca: string;
  modelo: string;
  km_atual: number;
  km_atualizado_em: string | null;
  status: 'disponivel' | 'manutencao' | 'inativo';
  viagem_ativa_id: string | null;
  viagem_ativa_numero: number | null;
  viagem_ativa_status: StatusViagem | null;
  motorista_nome: string | null;
  viagem_ativa_destino: string | null;
  viagem_ativa_saida_em: string | null;
  manut_vencidas: number;
  manut_atencao: number;
};

type Alerta = {
  id: string;
  placa: string;
  nome: string;
  situacao: SituacaoManutencao;
  faltam_km: number | null;
  faltam_dias: number | null;
};

export function Inicio() {
  const { usuario } = useAuth();
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const [erro, setErro] = useState('');
  const [pendentes, setPendentes] = useState<Viagem[]>([]);

  const carregar = async () => {
    const [v, a, p] = await Promise.all([
      supabase.from('veiculos_painel').select('*').neq('status', 'inativo').order('placa'),
      supabase.from('situacao_manutencao').select('id, placa, nome, situacao, faltam_km, faltam_dias')
        .in('situacao', ['vencido', 'atencao']),
      supabase.from('viagens_detalhe').select('*').eq('status', 'aguardando_autorizacao').order('criada_em'),
    ]);
    setPendentes((p.data ?? []) as Viagem[]);
    if (v.error) setErro(v.error.message);
    setVeiculos((v.data ?? []) as Veiculo[]);
    setAlertas((a.data ?? []) as Alerta[]);
  };

  useEffect(() => {
    carregar();
    // Atualiza sozinho quando qualquer saída muda
    const canal = supabase
      .channel('painel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viagens' }, carregar)
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, []);

  const primeiroNome = usuario?.nome.split(' ')[0];

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <p className="text-slate-500">Olá,</p>
        <h1 className="text-2xl font-bold text-slate-900">{primeiroNome}</h1>
      </header>

      {erro && <p className="rounded-xl bg-red-50 p-3 text-red-700">{erro}</p>}

      {pendentes.length > 0 && (
        <Cartao className="border-l-4 border-purple-500">
          <p className="mb-2 flex items-center gap-2 font-semibold text-slate-900">
            <Clock className="h-5 w-5 text-purple-600" />
            {ehGestor(usuario) ? 'Aguardando Sua Autorização' : 'Pedidos Aguardando Autorização'}
          </p>
          {pendentes.map((p) => (
            <Link key={p.id} to={`/saida/${p.id}`} className="flex items-center gap-2 border-t border-slate-100 py-3 first:border-0">
              <span className="flex-1">
                <strong>Nº {p.numero}</strong> · {p.motorista_nome}
                <br />
                <span className="text-sm text-slate-500">{p.destino} · pedido por {p.criada_por_nome}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-slate-400" />
            </Link>
          ))}
        </Cartao>
      )}

      {alertas.length > 0 && (
        <Cartao className="border-l-4 border-amber-400">
          <div className="mb-2 flex items-center gap-2 font-semibold text-slate-900">
            <AlertTriangle className="h-5 w-5 text-amber-500" /> Manutenção
          </div>
          <ul className="flex flex-col gap-2">
            {alertas.map((a) => (
              <li key={a.id} className="flex items-start gap-2">
                <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${situacaoManutencao[a.situacao].ponto}`} />
                <span>
                  <strong>{a.nome}</strong> — {a.placa}
                  <br />
                  <span className={situacaoManutencao[a.situacao].cor}>{prazo(a.faltam_km, a.faltam_dias)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      {veiculos.map((v) => {
        const st = v.viagem_ativa_status ? statusViagem[v.viagem_ativa_status] : null;
        return (
          <Cartao key={v.id}>
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-blue-50 p-3 text-blue-900">
                <CarFront className="h-7 w-7" />
              </div>
              <div className="flex-1">
                <p className="text-xl font-bold tracking-wide text-slate-900">{v.placa}</p>
                <p className="text-slate-600">{v.marca} {v.modelo}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-sm font-medium ${st ? st.cor : 'bg-green-100 text-green-800'}`}>
                {st ? st.rotulo : v.status === 'manutencao' ? 'Na Oficina' : 'Disponível'}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Hodômetro</p>
                <p className="text-lg font-semibold text-slate-900">{km(v.km_atual)}</p>
                <p className="text-slate-500">atualizado {haQuanto(v.km_atualizado_em)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Manutenção</p>
                <p className="text-lg font-semibold text-slate-900">
                  {Number(v.manut_vencidas) > 0 ? `${v.manut_vencidas} Vencida(s)`
                    : Number(v.manut_atencao) > 0 ? `${v.manut_atencao} Próxima(s)` : 'Em Dia'}
                </p>
              </div>
            </div>
            {v.viagem_ativa_numero && (
              <Link to={`/saida/${v.viagem_ativa_id}`} className="mt-3 flex items-center gap-2 rounded-xl bg-orange-50 p-3 text-sm text-slate-800">
                <span className="flex-1">
                  Saída Nº {v.viagem_ativa_numero} · {v.motorista_nome}
                  <br />
                  {v.viagem_ativa_destino}
                  {v.viagem_ativa_saida_em && <> · Saiu {dataHora(v.viagem_ativa_saida_em)}</>}
                </span>
                <ChevronRight className="h-5 w-5 text-slate-400" />
              </Link>
            )}
          </Cartao>
        );
      })}

      <Link
        to="/nova-saida"
        className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-blue-900 text-lg font-semibold text-white active:bg-blue-950"
      >
        <Plus className="h-6 w-6" /> Nova Saída
      </Link>
      <p className="-mt-2 text-center text-sm text-slate-500">
        {ehGestor(usuario) ? 'A saída já nasce autorizada por você.' : 'O pedido vai para um supervisor autorizar.'}
      </p>
    </div>
  );
}
