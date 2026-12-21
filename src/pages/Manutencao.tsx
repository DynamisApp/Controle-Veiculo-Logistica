import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, Clock, Gauge, History, Pencil, Plus, Receipt, Wrench, X } from 'lucide-react';
import { supabase, chamar } from '../lib/supabase';
import { ehGestor, useAuth } from '../lib/auth';
import { dataHora, km, prazo, situacaoManutencao, type SituacaoManutencao } from '../lib/formato';
import { linkFoto } from '../lib/checklist';
import { Cartao } from '../components/Layout';
import { Folha, campo, rotulo } from '../components/Folha';

export type ItemManut = {
  id: string;
  veiculo_id: string;
  placa: string;
  nome: string;
  descricao: string | null;
  intervalo_km: number | null;
  intervalo_meses: number | null;
  aviso_km_antes: number;
  aviso_dias_antes: number;
  ultima_km: number | null;
  ultima_data: string | null;
  proximo_km: number | null;
  proxima_data: string | null;
  faltam_km: number | null;
  faltam_dias: number | null;
  situacao: SituacaoManutencao;
};
type Veiculo = { id: string; placa: string; marca: string; modelo: string; km_atual: number; km_atualizado_em: string | null };
type Servico = {
  servico_id: string; data: string; km: number | null; oficina: string | null; descricao: string; custo: number | null;
  anexo_url: string | null; itens: string | null; item_ids: string[]; status: 'pendente' | 'validada' | 'recusada';
  registrado_por: string | null; validado_por: string | null; validado_em: string | null; motivo_recusa: string | null;
};
const rotuloStatus = {
  pendente: { texto: 'Aguardando Validação', cor: 'bg-cs-azul text-white' },
  validada: { texto: 'Validada', cor: 'bg-cs-verde/25 text-cs-verde-escuro' },
  recusada: { texto: 'Recusada', cor: 'bg-cs-vermelho/20 text-red-800' },
};
type LeituraKm = { id: string; km: number; origem: string; registrado_em: string; justificativa: string | null; registrado_por: string | null; viagem_numero: number | null };

const ordem: Record<SituacaoManutencao, number> = { vencido: 0, atencao: 1, sem_registro: 2, ok: 3 };
export const dataBr = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');
const real = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nomeOrigem: Record<string, string> = {
  carga_inicial: 'Carga Inicial', retirada: 'Retirada', devolucao: 'Devolução', manual: 'Correção Manual', manutencao: 'Manutenção',
};

export function Manutencao() {
  const { usuario } = useAuth();
  const gestor = ehGestor(usuario);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [veiculoId, setVeiculoId] = useState('');
  const [itens, setItens] = useState<ItemManut[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [leituras, setLeituras] = useState<LeituraKm[]>([]);
  const [aba, setAba] = useState<'plano' | 'servicos' | 'km'>('plano');
  const [editando, setEditando] = useState<ItemManut | 'novo' | null>(null);
  const [corrigindoKm, setCorrigindoKm] = useState(false);

  useEffect(() => {
    supabase.from('veiculos').select('id, placa, marca, modelo, km_atual, km_atualizado_em').neq('status', 'inativo').order('placa')
      .then(({ data }) => {
        const lista = (data ?? []) as Veiculo[];
        setVeiculos(lista);
        if (lista[0]) setVeiculoId((v) => v || lista[0].id);
      });
  }, []);

  const carregar = useCallback(async () => {
    if (!veiculoId) return;
    const [it, sv, lk, ve] = await Promise.all([
      supabase.from('situacao_manutencao').select('*').eq('veiculo_id', veiculoId),
      supabase.from('historico_servicos').select('*').eq('veiculo_id', veiculoId).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(50),
      supabase.from('historico_km').select('*').eq('veiculo_id', veiculoId).order('registrado_em', { ascending: false }).limit(30),
      supabase.from('veiculos').select('id, placa, marca, modelo, km_atual, km_atualizado_em').eq('id', veiculoId).maybeSingle(),
    ]);
    const lista = (it.data ?? []) as ItemManut[];
    lista.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.faltam_km ?? 1e9) - (b.faltam_km ?? 1e9));
    setItens(lista);
    setServicos((sv.data ?? []) as Servico[]);
    setLeituras((lk.data ?? []) as LeituraKm[]);
    if (ve.data) setVeiculos((vs) => vs.map((v) => (v.id === veiculoId ? (ve.data as Veiculo) : v)));
  }, [veiculoId]);

  useEffect(() => { carregar(); }, [carregar]);

  const veiculo = veiculos.find((v) => v.id === veiculoId);
  const anoAtual = new Date().getFullYear();
  const pendentes = servicos.filter((s) => s.status === 'pendente');
  const itensPendentes = new Set(pendentes.flatMap((s) => s.item_ids ?? []));
  const gastoAno = servicos.filter((s) => s.status === 'validada' && s.data.startsWith(String(anoAtual))).reduce((t, s) => t + (s.custo ?? 0), 0);

  return (
    <div className="flex flex-col gap-3 pb-4">
      <h1 className="pt-2 text-2xl font-bold text-tinta">Manutenção</h1>

      {veiculos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {veiculos.map((v) => (
            <button key={v.id} onClick={() => setVeiculoId(v.id)}
              className={`rounded-full border-2 px-4 py-1.5 font-semibold ${v.id === veiculoId ? 'border-marca bg-marca text-white' : 'border-neutral-300 bg-white'}`}>
              {v.placa}
            </button>
          ))}
        </div>
      )}

      {veiculo && (
        <Cartao className="flex items-center gap-3">
          <Gauge className="h-9 w-9 shrink-0 text-tinta" />
          <div className="flex-1">
            <p className="text-sm text-neutral-500">{veiculo.marca} {veiculo.modelo} · {veiculo.placa}</p>
            <p className="text-2xl font-bold text-tinta">{km(veiculo.km_atual)}</p>
            <p className="text-xs text-neutral-500">Atualizado {dataHora(veiculo.km_atualizado_em)}</p>
          </div>
          {gestor && (
            <button onClick={() => setCorrigindoKm(true)} className="rounded-lg border-2 border-marca px-3 py-2 text-sm font-semibold">
              Atualizar KM
            </button>
          )}
        </Cartao>
      )}

      {veiculo && (
        <Link to={`/manutencao/registrar?veiculo=${veiculo.id}`}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white active:bg-neutral-800">
          <Wrench className="h-6 w-6" /> Registrar Manutenção
        </Link>
      )}

      {pendentes.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 pt-1 font-semibold text-tinta"><Clock className="h-5 w-5 text-cs-azul" /> Aguardando Validação</p>
          {pendentes.map((sv) => <CartaoServico key={sv.servico_id} s={sv} podeValidar={gestor} onMudou={carregar} />)}
        </div>
      )}

      <div className="grid grid-cols-3 rounded-xl bg-white p-1 shadow-sm" role="tablist">
        {([['plano', 'Plano'], ['servicos', 'Serviços'], ['km', 'Histórico de KM']] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
            className={`rounded-lg py-2 text-sm font-semibold ${aba === k ? 'bg-marca text-white' : 'text-neutral-600'}`}>{t}</button>
        ))}
      </div>

      {aba === 'plano' && (
        <>
          {itens.map((i) => {
            const s = situacaoManutencao[i.situacao];
            const intervalo = [i.intervalo_km && km(i.intervalo_km), i.intervalo_meses && `${i.intervalo_meses} meses`].filter(Boolean).join(' ou ');
            return (
              <Cartao key={i.id}>
                <div className="flex items-start gap-3">
                  <span className={`mt-1.5 h-4 w-4 shrink-0 rounded-full ${s.ponto}`} />
                  <div className="flex-1">
                    <p className="font-semibold text-tinta">{i.nome}</p>
                    {itensPendentes.has(i.id) && (
                      <span className="mt-1 inline-block rounded-full bg-cs-azul px-2 py-0.5 text-xs font-semibold text-white">Serviço Aguardando Validação</span>
                    )}
                    {i.descricao && <p className="text-sm text-neutral-500">{i.descricao}</p>}
                    <p className={`mt-1 font-medium ${s.cor}`}>
                      {i.situacao === 'sem_registro' ? s.rotulo : `${s.rotulo} · ${prazo(i.faltam_km, i.faltam_dias)}`}
                    </p>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                      <dt className="text-neutral-500">Intervalo</dt><dd>{intervalo}</dd>
                      <dt className="text-neutral-500">Última Vez</dt>
                      <dd>{i.ultima_data ? `${dataBr(i.ultima_data)}${i.ultima_km ? `, ${km(i.ultima_km)}` : ''}` : '—'}</dd>
                      <dt className="text-neutral-500">Próxima</dt>
                      <dd>{[i.proximo_km && km(i.proximo_km), i.proxima_data && dataBr(i.proxima_data)].filter(Boolean).join(' ou ') || '—'}</dd>
                    </dl>
                  </div>
                  {gestor && (
                    <button onClick={() => setEditando(i)} className="rounded-full p-2 text-neutral-600 active:bg-neutral-200" aria-label={`Editar ${i.nome}`}>
                      <Pencil className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </Cartao>
            );
          })}
          {gestor && (
            <button onClick={() => setEditando('novo')}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-neutral-400 font-semibold text-neutral-700">
              <Plus className="h-5 w-5" /> Item Personalizado
            </button>
          )}
          {!gestor && <p className="text-center text-sm text-neutral-500">Somente Supervisor ou Gerente altera o plano e o KM.</p>}
        </>
      )}

      {aba === 'servicos' && (
        <>
          <Cartao className="flex items-center justify-between">
            <span className="text-neutral-600">Gasto em {anoAtual}</span>
            <span className="text-xl font-bold text-tinta">{real(gastoAno)}</span>
          </Cartao>
          {servicos.length === 0 && <p className="py-6 text-center text-neutral-500">Nenhum serviço registrado pelo aplicativo ainda.</p>}
          {servicos.filter((s) => s.status !== 'pendente').map((s) => <CartaoServico key={s.servico_id} s={s} />)}
        </>
      )}

      {aba === 'km' && (
        <Cartao>
          <p className="mb-2 flex items-center gap-2 font-semibold text-tinta"><History className="h-5 w-5" /> Últimas Leituras</p>
          {leituras.map((l) => (
            <div key={l.id} className="flex items-start justify-between gap-3 border-t border-neutral-100 py-2 text-sm first:border-0">
              <div>
                <p className="font-medium text-tinta">
                  {nomeOrigem[l.origem] ?? l.origem}{l.viagem_numero ? ` · Saída Nº ${l.viagem_numero}` : ''}
                </p>
                <p className="text-neutral-500">{dataHora(l.registrado_em)}{l.registrado_por ? ` · ${l.registrado_por}` : ''}</p>
                {l.justificativa && <p className="text-neutral-600">Motivo: {l.justificativa}</p>}
              </div>
              <span className="whitespace-nowrap font-semibold">{km(l.km)}</span>
            </div>
          ))}
        </Cartao>
      )}

      {editando && veiculo && (
        <EditarItem item={editando === 'novo' ? null : editando} veiculoId={veiculo.id}
          onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); carregar(); }} />
      )}
      {corrigindoKm && veiculo && (
        <AtualizarKm veiculo={veiculo} onFechar={() => setCorrigindoKm(false)} onSalvo={() => { setCorrigindoKm(false); carregar(); }} />
      )}
    </div>
  );
}

function CartaoServico({ s, podeValidar = false, onMudou }: { s: Servico; podeValidar?: boolean; onMudou?: () => void }) {
  const [foto, setFoto] = useState<string | null>(null);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const decidir = async (decisao: 'validar' | 'recusar') => {
    setEnviando(true); setErro('');
    const r = await chamar('validar_servico', { p_servico_id: s.servico_id, p_decisao: decisao, p_motivo: decisao === 'recusar' ? motivo : null });
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    setRecusando(false);
    onMudou?.();
  };
  const st = rotuloStatus[s.status] ?? rotuloStatus.validada;
  useEffect(() => { if (s.anexo_url) linkFoto(s.anexo_url).then(setFoto); }, [s.anexo_url]);
  return (
    <Cartao className={s.status === 'pendente' ? 'border-l-4 border-cs-azul' : ''}>
      <span className={`mb-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${st.cor}`}>{st.texto}</span>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-tinta">{dataBr(s.data)}{s.km ? ` · ${km(s.km)}` : ''}</p>
          {s.oficina && <p className="text-sm text-neutral-500">{s.oficina}</p>}
        </div>
        {s.custo != null && <span className="font-bold text-tinta">{real(s.custo)}</span>}
      </div>
      <p className="mt-1 text-neutral-700">{s.descricao}</p>
      {s.itens && <p className="mt-1 text-sm text-neutral-500">Itens: {s.itens}</p>}
      {s.status === 'recusada' && s.motivo_recusa && <p className="mt-1 text-sm text-red-800">Motivo da recusa: {s.motivo_recusa}</p>}
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-neutral-500">
        <span>
          Registrado por {s.registrado_por ?? '—'}
          {s.status !== 'pendente' && s.validado_por && s.validado_por !== s.registrado_por
            ? ` · ${s.status === 'validada' ? 'Validado' : 'Recusado'} por ${s.validado_por}` : ''}
        </span>
        {foto && (
          <a href={foto} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-marca underline">
            <Receipt className="h-4 w-4" /> Ver Nota
          </a>
        )}
      </div>
      {podeValidar && s.status === 'pendente' && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button disabled={enviando} onClick={() => decidir('validar')}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-cs-verde-escuro font-semibold text-white disabled:opacity-50">
            <Check className="h-5 w-5" /> Validar
          </button>
          <button disabled={enviando} onClick={() => { setErro(''); setRecusando(true); }}
            className="flex h-12 items-center justify-center gap-2 rounded-lg border-2 border-red-700 font-semibold text-red-700">
            <X className="h-5 w-5" /> Recusar
          </button>
        </div>
      )}
      {erro && !recusando && <p className="mt-2 rounded-lg bg-red-50 p-2 text-center text-sm text-red-700">{erro}</p>}
      {recusando && (
        <Folha titulo="Recusar Manutenção" onFechar={() => setRecusando(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-neutral-600">{dataBr(s.data)} · {s.descricao}</p>
            <div><label className={rotulo} htmlFor="mot">Motivo da Recusa (Obrigatório)</label>
              <input id="mot" autoFocus className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Serviço lançado em duplicidade" /></div>
            {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            <button disabled={enviando} onClick={() => decidir('recusar')} className="h-14 rounded-xl bg-red-700 text-lg font-semibold text-white disabled:opacity-50">
              {enviando ? 'Enviando…' : 'Confirmar Recusa'}
            </button>
          </div>
        </Folha>
      )}
    </Cartao>
  );
}

function EditarItem({ item, veiculoId, onFechar, onSalvo }: {
  item: ItemManut | null; veiculoId: string; onFechar: () => void; onSalvo: () => void;
}) {
  const [nome, setNome] = useState(item?.nome ?? '');
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [intKm, setIntKm] = useState(item?.intervalo_km?.toString() ?? '');
  const [intMeses, setIntMeses] = useState(item?.intervalo_meses?.toString() ?? '');
  const [avisoKm, setAvisoKm] = useState(String(item?.aviso_km_antes ?? 1000));
  const [avisoDias, setAvisoDias] = useState(String(item?.aviso_dias_antes ?? 30));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const num = (t: string) => (t.trim() ? Number(t) : null);

  const salvar = async (ativo = true) => {
    setSalvando(true);
    const r = await chamar('salvar_item_manutencao', {
      p_id: item?.id ?? null, p_veiculo_id: veiculoId, p_nome: nome, p_descricao: descricao,
      p_intervalo_km: num(intKm), p_intervalo_meses: num(intMeses),
      p_aviso_km_antes: num(avisoKm) ?? 0, p_aviso_dias_antes: num(avisoDias) ?? 0, p_ativo: ativo,
    });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    onSalvo();
  };
  const soNumero = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => f(e.target.value.replace(/\D/g, ''));

  return (
    <Folha titulo={item ? 'Editar Item do Plano' : 'Novo Item Personalizado'} onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <div><label className={rotulo} htmlFor="nome">Nome</label>
          <input id="nome" className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Rodízio de pneus" /></div>
        <div><label className={rotulo} htmlFor="desc">Descrição (Opcional)</label>
          <input id="desc" className={campo} value={descricao} onChange={(e) => setDescricao(e.target.value)} /></div>
        <p className="text-sm text-neutral-600">Vence no que chegar primeiro. Deixe em branco o que não se aplica.</p>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="ikm">A Cada (KM)</label>
            <input id="ikm" inputMode="numeric" className={campo} value={intKm} onChange={soNumero(setIntKm)} /></div>
          <div><label className={rotulo} htmlFor="imes">A Cada (Meses)</label>
            <input id="imes" inputMode="numeric" className={campo} value={intMeses} onChange={soNumero(setIntMeses)} /></div>
          <div><label className={rotulo} htmlFor="akm">Avisar Antes (KM)</label>
            <input id="akm" inputMode="numeric" className={campo} value={avisoKm} onChange={soNumero(setAvisoKm)} /></div>
          <div><label className={rotulo} htmlFor="adias">Avisar Antes (Dias)</label>
            <input id="adias" inputMode="numeric" className={campo} value={avisoDias} onChange={soNumero(setAvisoDias)} /></div>
        </div>
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button disabled={salvando} onClick={() => salvar(true)} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
        {item && (
          <button disabled={salvando} onClick={() => salvar(false)} className="h-12 rounded-xl border-2 border-red-700 font-semibold text-red-700">
            Desativar Item
          </button>
        )}
      </div>
    </Folha>
  );
}

function AtualizarKm({ veiculo, onFechar, onSalvo }: { veiculo: Veiculo; onFechar: () => void; onSalvo: () => void }) {
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const n = valor ? Number(valor) : null;
  const diminuindo = n !== null && n < veiculo.km_atual;

  const salvar = async () => {
    if (n === null) return setErro('Informe o KM do hodômetro.');
    if (diminuindo && !motivo.trim()) return setErro('Para diminuir o KM, informe o motivo.');
    setSalvando(true);
    const r = await chamar('corrigir_km', { p_veiculo_id: veiculo.id, p_km: n, p_justificativa: motivo || null });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    onSalvo();
  };

  return (
    <Folha titulo="Atualizar KM" onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <p className="text-neutral-600">Atual no sistema: <strong>{km(veiculo.km_atual)}</strong></p>
        <div><label className={rotulo} htmlFor="kmnovo">KM do Hodômetro</label>
          <input id="kmnovo" inputMode="numeric" autoFocus className={campo} value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ''))} /></div>
        {n !== null && n > veiculo.km_atual + 3000 && (
          <p className="rounded-lg bg-cs-amarelo/30 p-3 text-sm">Mais de 3.000 km acima do atual. Confira se o número está certo.</p>
        )}
        {diminuindo && (
          <div><label className={rotulo} htmlFor="motivo">Motivo da Correção (Obrigatório)</label>
            <input id="motivo" className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: KM digitado errado na saída 5" /></div>
        )}
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button disabled={salvando} onClick={salvar} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
          {salvando ? 'Salvando…' : 'Salvar KM'}
        </button>
      </div>
    </Folha>
  );
}
