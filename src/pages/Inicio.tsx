import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CarFront, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth, ehGestor } from '../lib/auth';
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

  const carregar = async () => {
    const [v, a] = await Promise.all([
      supabase.from('veiculos_painel').select('*').neq('status', 'inativo').order('placa'),
      supabase.from('situacao_manutencao').select('id, placa, nome, situacao, faltam_km, faltam_dias')
        .in('situacao', ['vencido', 'atencao']),
    ]);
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
                {st ? st.rotulo : v.status === 'manutencao' ? 'Na oficina' : 'Disponível'}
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
                  {Number(v.manut_vencidas) > 0 ? `${v.manut_vencidas} vencida(s)`
                    : Number(v.manut_atencao) > 0 ? `${v.manut_atencao} próxima(s)` : 'Em dia'}
                </p>
              </div>
            </div>
            {v.viagem_ativa_numero && (
              <div className="mt-3 rounded-xl bg-orange-50 p-3 text-sm text-slate-800">
                Saída nº {v.viagem_ativa_numero} · {v.motorista_nome}
                <br />
                {v.viagem_ativa_destino}
                {v.viagem_ativa_saida_em && <> · saiu {dataHora(v.viagem_ativa_saida_em)}</>}
              </div>
            )}
          </Cartao>
        );
      })}

      <button
        disabled
        className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-blue-900 text-lg font-semibold text-white opacity-50"
      >
        <Plus className="h-6 w-6" /> Nova saída
      </button>
      <p className="-mt-2 text-center text-sm text-slate-500">
        {ehGestor(usuario) ? 'Criar e autorizar saídas' : 'Registrar pedidos de saída'} chega na próxima etapa.{' '}
        <Link to="/manutencao" className="text-blue-900 underline">Ver manutenção</Link>
      </p>
    </div>
  );
}
