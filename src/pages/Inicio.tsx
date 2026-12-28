import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CarFront, ChevronRight, Clock, Plus, ShieldAlert, UserPlus, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth, ehGestor, ehAdministrador } from '../lib/auth';
import type { Viagem } from '../lib/saidas';
import { Cartao } from '../components/Layout';
import { LogoCosampa, SETOR } from '../components/Marca';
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
  const [casos, setCasos] = useState({ avarias: 0, multas: 0 });
  const [cadastros, setCadastros] = useState(0);
  const [servicosPendentes, setServicosPendentes] = useState<{ servico_id: string; data: string; descricao: string; registrado_por: string | null }[]>([]);

  const carregar = async () => {
    const [v, a, p, sp, ca, cm] = await Promise.all([
      supabase.from('veiculos_painel').select('*').neq('status', 'inativo').order('placa'),
      supabase.from('situacao_manutencao').select('id, placa, nome, situacao, faltam_km, faltam_dias')
        .in('situacao', ['vencido', 'atencao']),
      supabase.from('viagens_detalhe').select('*').eq('status', 'aguardando_autorizacao').order('criada_em'),
      supabase.from('historico_servicos').select('servico_id, data, descricao, registrado_por').eq('status', 'pendente').order('criado_em'),
      supabase.from('ocorrencias_avaria').select('id', { count: 'exact', head: true }).in('status', ['aberta', 'em_apuracao']),
      supabase.from('multas').select('id', { count: 'exact', head: true }).in('status', ['aberta', 'em_apuracao']),
    ]);
    setCasos({ avarias: ca.count ?? 0, multas: cm.count ?? 0 });
    if (ehAdministrador(usuario)) {
      const pc = await supabase.rpc('pedidos_cadastro_pendentes');
      setCadastros(Array.isArray(pc.data) ? pc.data.length : 0);
    }
    setServicosPendentes(sp.data ?? []);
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
      <header className="-mx-4 -mt-[max(1rem,env(safe-area-inset-top))] bg-marca px-6 pb-6 pt-[max(1.75rem,env(safe-area-inset-top))] text-white">
        <LogoCosampa cor="branco" />
        <p className="mt-3 text-xs uppercase tracking-[0.2em] text-neutral-400">{SETOR}</p>
        <div className="mt-5 flex items-end justify-between">
          <div>
            <p className="text-neutral-400">Olá,</p>
            <h1 className="text-2xl font-semibold">{primeiroNome}</h1>
          </div>
          <div className="pontilhado h-10 w-24 opacity-40 invert" aria-hidden="true" />
        </div>
      </header>

      {erro && <p className="rounded-lg bg-red-50 p-3 text-red-700">{erro}</p>}

      {pendentes.length > 0 && (
        <Cartao className="border-l-4 border-cs-laranja">
          <p className="mb-2 flex items-center gap-2 font-semibold text-tinta">
            <Clock className="h-5 w-5 text-cs-laranja" />
            {ehGestor(usuario) ? 'Aguardando Sua Autorização' : 'Pedidos Aguardando Autorização'}
          </p>
          {pendentes.map((p) => (
            <Link key={p.id} to={`/saida/${p.id}`} className="flex items-center gap-2 border-t border-neutral-100 py-3 first:border-0">
              <span className="flex-1">
                <strong>Nº {p.numero}</strong> · {p.motorista_nome}
                <br />
                <span className="text-sm text-neutral-500">{p.destino} · pedido por {p.criada_por_nome}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-neutral-400" />
            </Link>
          ))}
        </Cartao>
      )}

      {cadastros > 0 && (
        <Link to="/usuarios" className="block">
          <Cartao className="flex items-center gap-3 border-l-4 border-cs-azul">
            <UserPlus className="h-6 w-6 shrink-0 text-cs-azul" />
            <span className="flex-1">
              <strong>{cadastros} {cadastros === 1 ? 'Cadastro Aguardando' : 'Cadastros Aguardando'} Aprovação</strong>
              <br />
              <span className="text-sm text-neutral-500">Pedidos feitos pelo link do WhatsApp</span>
            </span>
            <ChevronRight className="h-5 w-5 text-neutral-400" />
          </Cartao>
        </Link>
      )}

      {casos.avarias + casos.multas > 0 && (
        <Link to={`/ocorrencias?tipo=${casos.avarias ? 'avarias' : 'multas'}`} className="block">
          <Cartao className="flex items-center gap-3 border-l-4 border-cs-vermelho">
            <ShieldAlert className="h-6 w-6 shrink-0 text-cs-vermelho" />
            <span className="flex-1">
              <strong>
                {[casos.avarias && `${casos.avarias} ${casos.avarias === 1 ? 'Avaria' : 'Avarias'}`, casos.multas && `${casos.multas} ${casos.multas === 1 ? 'Multa' : 'Multas'}`].filter(Boolean).join(' e ')}{' '}
                Para Decidir
              </strong>
              <br />
              <span className="text-sm text-neutral-500">{ehGestor(usuario) ? 'Encaminhar para desconto ou abonar' : 'Aguardando Supervisor ou Gerente'}</span>
            </span>
            <ChevronRight className="h-5 w-5 text-neutral-400" />
          </Cartao>
        </Link>
      )}

      {servicosPendentes.length > 0 && (
        <Link to="/manutencao" className="block">
          <Cartao className="flex items-center gap-3 border-l-4 border-cs-azul">
            <Wrench className="h-6 w-6 shrink-0 text-cs-azul" />
            <span className="flex-1">
              <strong>{servicosPendentes.length === 1 ? '1 Manutenção' : `${servicosPendentes.length} Manutenções`} Aguardando Validação</strong>
              <br />
              <span className="text-sm text-neutral-500">
                {ehGestor(usuario) ? 'Toque para validar ou recusar' : 'Um Supervisor ou o Gerente precisa validar'}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 text-neutral-400" />
          </Cartao>
        </Link>
      )}

      {alertas.length > 0 && (
        <Cartao className="border-l-4 border-cs-amarelo">
          <div className="mb-2 flex items-center gap-2 font-semibold text-tinta">
            <AlertTriangle className="h-5 w-5 text-cs-laranja" /> Manutenção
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
              <div className="rounded-lg bg-fundo p-3 text-marca">
                <CarFront className="h-7 w-7" />
              </div>
              <div className="flex-1">
                <p className="text-xl font-bold tracking-wide text-tinta">{v.placa}</p>
                <p className="text-neutral-600">{v.marca} {v.modelo}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st ? st.cor : 'bg-cs-verde/25 text-cs-verde-escuro'}`}>
                {st ? st.rotulo : v.status === 'manutencao' ? 'Na Oficina' : 'Disponível'}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-neutral-50 p-3">
                <p className="text-neutral-500">Hodômetro</p>
                <p className="text-lg font-semibold text-tinta">{km(v.km_atual)}</p>
                <p className="text-neutral-500">atualizado {haQuanto(v.km_atualizado_em)}</p>
              </div>
              <div className="rounded-lg bg-neutral-50 p-3">
                <p className="text-neutral-500">Manutenção</p>
                <p className="text-lg font-semibold text-tinta">
                  {Number(v.manut_vencidas) > 0 ? `${v.manut_vencidas} Vencida(s)`
                    : Number(v.manut_atencao) > 0 ? `${v.manut_atencao} Próxima(s)` : 'Em Dia'}
                </p>
              </div>
            </div>
            {v.viagem_ativa_numero && (
              <Link to={`/saida/${v.viagem_ativa_id}`} className="mt-3 flex items-center gap-2 rounded-lg bg-cs-turquesa/10 p-3 text-sm text-neutral-800">
                <span className="flex-1">
                  Saída Nº {v.viagem_ativa_numero} · {v.motorista_nome}
                  <br />
                  {v.viagem_ativa_destino}
                  {v.viagem_ativa_saida_em && <> · Saiu {dataHora(v.viagem_ativa_saida_em)}</>}
                </span>
                <ChevronRight className="h-5 w-5 text-neutral-400" />
              </Link>
            )}
          </Cartao>
        );
      })}

      <Link
        to="/nova-saida"
        className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white active:bg-neutral-800"
      >
        <Plus className="h-6 w-6" /> Nova Saída
      </Link>
      <p className="-mt-2 text-center text-sm text-neutral-500">
        {ehGestor(usuario) ? 'A saída já nasce autorizada por você.' : 'O pedido vai para um supervisor autorizar.'}
      </p>
    </div>
  );
}
