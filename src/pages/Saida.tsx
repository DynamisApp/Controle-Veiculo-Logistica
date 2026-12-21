import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, KeyRound, MessageCircle, ShieldCheck, Undo2, UserCheck, XCircle } from 'lucide-react';
import { Link } from 'react-router';
import { linkFoto, nomeCombustivel, type Combustivel } from '../lib/checklist';
import { supabase, chamar, dispositivo } from '../lib/supabase';
import { useAuth, ehGestor, nomePerfil } from '../lib/auth';
import { dataHora, km, statusViagem } from '../lib/formato';
import {
  carregarPessoas, ehAutorizador, linkWhatsApp, meioAutorizacao, primeiroNome, telefoneBonito, textoPedido,
  type Pessoa, type Viagem,
} from '../lib/saidas';
import { Cartao } from '../components/Layout';
import { AssinaturaPin } from '../components/AssinaturaPin';

type Modo = null | 'autorizar_eu' | 'recusar_eu' | 'recusar_pin' | 'supervisor_aqui' | 'whatsapp' | 'cancelar';

const botao = 'flex h-14 w-full items-center justify-center gap-2 rounded-xl text-lg font-semibold';

export function Saida() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const { usuario } = useAuth();
  const gestor = ehGestor(usuario);

  const [v, setV] = useState<Viagem | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [modo, setModo] = useState<Modo>(null);
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(
    params.get('nova') ? { ok: true, texto: 'Saída registrada.' } : null,
  );
  const [linkEnviado, setLinkEnviado] = useState<string | null>(null);
  const [checklists, setChecklists] = useState<ChecklistVisto[]>([]);
  const [ocorrencias, setOcorrencias] = useState<{ id: string; numero: number; descricao: string; status: string; origem: string }[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('viagens_detalhe').select('*').eq('id', id).maybeSingle();
    setV(data as Viagem | null);
    const { data: cks } = await supabase
      .from('checklists')
      .select('id, tipo, nivel_combustivel, km_informado, observacoes, criado_em, checklist_respostas(descricao_item, resultado, observacao, foto_url)')
      .eq('viagem_id', id)
      .order('criado_em');
    const lista = await Promise.all(((cks ?? []) as ChecklistVisto[]).map(async (c) => ({
      ...c,
      checklist_respostas: await Promise.all(c.checklist_respostas.filter((r) => r.resultado === 'problema').map(async (r) => ({
        ...r, link: r.foto_url ? await linkFoto(r.foto_url) : null,
      }))),
    })));
    setChecklists(lista);
    const { data: ocs } = await supabase.from('ocorrencias_avaria').select('id, numero, descricao, status, origem').eq('viagem_id', id).order('numero');
    setOcorrencias(ocs ?? []);
  }, [id]);

  useEffect(() => {
    carregar();
    carregarPessoas().then(setPessoas);
    const canal = supabase
      .channel(`saida-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'viagens', filter: `id=eq.${id}` }, carregar)
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [id, carregar]);

  if (!v) return <p className="pt-8 text-center text-neutral-500">Carregando…</p>;

  const st = statusViagem[v.status];
  const aguardando = v.status === 'aguardando_autorizacao';
  const podeCancelar =
    (aguardando && (gestor || v.criada_por_id === usuario?.id)) || (v.status === 'autorizada' && gestor);
  const autorizadores = pessoas.filter((p) => ehAutorizador(p) && p.id !== usuario?.id);
  const termo = `Autorizo a saída nº ${v.numero} do veículo ${v.veiculo} placa ${v.placa}, conduzido por ${v.motorista_nome} (matrícula ${v.motorista_matricula}).`;

  const autorizar = (decisao: 'autorizar' | 'recusar') => (matricula: string, pin: string) =>
    chamar<{ status: string; autorizador?: string }>('autorizar_saida', {
      p_viagem_id: v.id, p_matricula: matricula, p_pin: pin, p_decisao: decisao,
      p_motivo: decisao === 'recusar' ? motivo : null, p_dispositivo: dispositivo(),
    });

  const concluido = (texto: string) => () => {
    setModo(null);
    setMotivo('');
    setAviso({ ok: true, texto });
    carregar();
  };

  const enviarLink = async (p: Pessoa) => {
    const r = await chamar<{ token: string; expira_hora: string }>('criar_link_autorizacao', {
      p_viagem_id: v.id, p_signatario_id: p.id,
    });
    if (!r.ok) return setAviso({ ok: false, texto: r.mensagem });
    const link = `${window.location.origin}/autorizar/${r.token}`;
    const url = linkWhatsApp(p.telefone, textoPedido(v, link, r.expira_hora));
    setLinkEnviado(`${p.nome} · válido até ${r.expira_hora}`);
    setModo(null);
    window.location.href = url;
  };

  const cancelar = async () => {
    const r = await chamar('cancelar_saida', { p_viagem_id: v.id, p_motivo: motivo });
    if (!r.ok) return setAviso({ ok: false, texto: r.mensagem });
    concluido('Saída cancelada.')();
  };

  const resumo = (
    <>
      <p className="font-semibold text-tinta">Saída Nº {v.numero} · {v.placa}</p>
      <p>Motorista: {v.motorista_nome} ({v.motorista_matricula})</p>
      <p>Destino: {v.destino}</p>
      <p>Motivo: {v.motivo}</p>
    </>
  );

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar('/')} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <h1 className="flex-1 whitespace-nowrap text-2xl font-bold text-tinta">Saída Nº {v.numero}</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cor}`}>{st.rotulo}</span>
      </div>

      {aviso && (
        <p className={`rounded-lg p-3 text-center ${aviso.ok ? 'bg-cs-verde/15 text-cs-verde-escuro' : 'bg-red-50 text-red-700'}`}>
          {aviso.texto}
        </p>
      )}

      <Cartao>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-neutral-500">Veículo</dt><dd className="font-medium">{v.veiculo} · {v.placa}</dd>
          <dt className="text-neutral-500">Motorista</dt><dd className="font-medium">{v.motorista_nome} ({v.motorista_matricula})</dd>
          <dt className="text-neutral-500">Destino</dt><dd>{v.destino}</dd>
          <dt className="text-neutral-500">Motivo</dt><dd>{v.motivo}</dd>
          {v.previsao_retorno && (<><dt className="text-neutral-500">Retorno</dt><dd>{dataHora(v.previsao_retorno)}</dd></>)}
        </dl>
      </Cartao>

      <Cartao>
        <p className="mb-3 font-semibold text-tinta">Linha do Tempo</p>
        <ol className="flex flex-col gap-3 text-sm">
          <Passo feito titulo="Pedido Registrado" detalhe={`${v.criada_por_nome} · ${dataHora(v.criada_em)}`} />
          <Passo
            feito={!!v.autorizada_em}
            titulo={v.status === 'recusada' ? 'Recusada' : 'Autorização'}
            detalhe={
              v.autorizada_em
                ? `${v.autorizador_nome} · ${dataHora(v.autorizada_em)}${v.autorizacao_meio ? ` · ${meioAutorizacao[v.autorizacao_meio]}` : ''}`
                : v.status === 'recusada' || v.status === 'cancelada'
                  ? `${v.motivo_encerramento ?? ''} · ${dataHora(v.encerrada_em)}`
                  : linkEnviado ? `Link enviado para ${linkEnviado}` : 'Aguardando supervisor ou gerente'
            }
          />
          <Passo
            feito={!!v.saida_em} titulo="Entrega da Chave"
            detalhe={v.saida_em ? `${dataHora(v.saida_em)}${v.km_inicial ? ` · ${km(v.km_inicial)}` : ''}${v.conduzida_pelo_motorista ? ' · Conduzida pelo Próprio Motorista' : ''}` : 'Checklist e assinatura do motorista'}
          />
          <Passo
            feito={!!v.chegada_em} titulo="Devolução"
            detalhe={v.chegada_em ? `${dataHora(v.chegada_em)}${v.km_final ? ` · ${km(v.km_final)}` : ''}${v.km_rodado != null ? ` · ${km(v.km_rodado)} Rodados` : ''}` : '—'}
          />
        </ol>
      </Cartao>

      {aguardando && gestor && (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => setModo('autorizar_eu')} className={`${botao} bg-cs-verde-escuro text-white`}>
            <CheckCircle2 className="h-6 w-6" /> Autorizar
          </button>
          <button onClick={() => setModo('recusar_eu')} className={`${botao} bg-white text-red-700 shadow-sm`}>
            <XCircle className="h-6 w-6" /> Recusar
          </button>
        </div>
      )}

      {aguardando && (
        <>
          <button onClick={() => setModo('supervisor_aqui')} className={`${botao} bg-marca text-white`}>
            <UserCheck className="h-6 w-6" /> {gestor ? 'Outro Supervisor Está Aqui' : 'Supervisor Está Aqui'}
          </button>
          <button onClick={() => setModo('whatsapp')} className={`${botao} bg-cs-verde-escuro text-white`}>
            <MessageCircle className="h-6 w-6" /> {linkEnviado ? 'Enviar Novo Link' : 'Pedir Pelo WhatsApp'}
          </button>
        </>
      )}

      {v.status === 'autorizada' && (
        <Link to={`/saida/${v.id}/checklist/retirada`} className={`${botao} bg-marca text-white`}>
          <KeyRound className="h-6 w-6" /> Entregar Chave
        </Link>
      )}
      {v.status === 'em_transito' && (
        <Link to={`/saida/${v.id}/checklist/devolucao`} className={`${botao} bg-marca text-white`}>
          <Undo2 className="h-6 w-6" /> Receber Chave
        </Link>
      )}

      {ocorrencias.length > 0 && (
        <Cartao className="border-l-4 border-cs-laranja">
          <p className="mb-2 flex items-center gap-2 font-semibold text-tinta"><AlertTriangle className="h-5 w-5 text-cs-laranja" /> Ocorrências de Avaria</p>
          {ocorrencias.map((o) => (
            <Link key={o.id} to={`/caso/avaria/${o.id}`} className="block border-t border-neutral-100 py-2 text-sm first:border-0">
              <strong>Nº {o.numero}</strong> · {o.origem === 'nao_informada' ? 'Encontrada na Retirada Seguinte' : 'Apontada na Devolução'} · {nomeStatusOcorrencia[o.status] ?? o.status}
              <br /><span className="text-neutral-600">{o.descricao}</span>
            </Link>
          ))}
        </Cartao>
      )}

      {checklists.map((c) => (
        <Cartao key={c.id}>
          <p className="mb-2 font-semibold text-tinta">Checklist de {c.tipo === 'retirada' ? 'Retirada' : 'Devolução'}</p>
          <p className="text-sm text-neutral-600">
            Combustível: {nomeCombustivel[c.nivel_combustivel as Combustivel] ?? c.nivel_combustivel}
            {c.km_informado ? ` · KM ${c.km_informado.toLocaleString('pt-BR')}` : ' · KM Não Informado'}
          </p>
          {c.checklist_respostas.length === 0 ? (
            <p className="mt-2 text-sm font-medium text-cs-verde-escuro">Todos os itens OK.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {c.checklist_respostas.map((r, i) => (
                <li key={i} className="flex gap-3 rounded-lg bg-red-50 p-2 text-sm">
                  {r.link && <a href={r.link} target="_blank" rel="noreferrer"><img src={r.link} alt="" className="h-14 w-14 rounded object-cover" /></a>}
                  <span><strong>{r.descricao_item}</strong><br />{r.observacao}</span>
                </li>
              ))}
            </ul>
          )}
          {c.observacoes && <p className="mt-2 text-sm text-neutral-600">Observações: {c.observacoes}</p>}
        </Cartao>
      ))}

      {podeCancelar && (
        <button onClick={() => setModo('cancelar')} className={`${botao} bg-white text-neutral-700 shadow-sm`}>
          <Ban className="h-5 w-5" /> {aguardando ? 'Cancelar Pedido' : 'Cancelar Saída'}
        </button>
      )}

      {modo === 'whatsapp' && (
        <Painel titulo="Pedir Autorização Pelo WhatsApp" onFechar={() => setModo(null)}>
          <p className="mb-3 text-sm text-neutral-600">Escolha quem vai autorizar. O WhatsApp abre com a mensagem e o link prontos.</p>
          <div className="flex flex-col gap-2">
            {autorizadores.map((p) => (
              <button
                key={p.id} disabled={!p.telefone} onClick={() => enviarLink(p)}
                className="flex items-center justify-between rounded-xl border-2 border-neutral-200 bg-white p-4 text-left active:bg-cs-verde/15 disabled:opacity-40"
              >
                <span>
                  <span className="block font-semibold text-tinta">{p.nome}</span>
                  <span className="text-sm text-neutral-500">
                    {p.perfis.filter((x) => x === 'gerente' || x === 'supervisor').map((x) => nomePerfil[x]).join(', ')}
                    {p.telefone ? ` · ${telefoneBonito(p.telefone)}` : ' · Sem WhatsApp Cadastrado'}
                  </span>
                </span>
                <MessageCircle className="h-6 w-6 text-[#1fa855]" />
              </button>
            ))}
          </div>
        </Painel>
      )}

      {(modo === 'recusar_eu' || modo === 'cancelar') && (
        <Painel titulo={modo === 'cancelar' ? 'Cancelar' : 'Recusar Pedido'} onFechar={() => setModo(null)}>
          <label htmlFor="motivo-enc" className="mb-2 block font-medium text-neutral-700">Motivo</label>
          <textarea
            id="motivo-enc" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
            className="w-full rounded-xl border-2 border-neutral-300 p-3 text-lg outline-none focus:border-marca"
          />
          <button
            disabled={motivo.trim().length < 3}
            onClick={() => (modo === 'cancelar' ? cancelar() : setModo('recusar_pin'))}
            className={`${botao} mt-4 bg-red-700 text-white disabled:opacity-40`}
          >
            {modo === 'cancelar' ? 'Confirmar Cancelamento' : 'Continuar Para o PIN'}
          </button>
        </Painel>
      )}

      {modo === 'autorizar_eu' && usuario && (
        <AssinaturaPin
          titulo="Autorizar Saída" matricula={usuario.matricula} resumo={resumo} termo={termo}
          onAssinar={autorizar('autorizar')} onConcluido={concluido('Saída autorizada por você.')} onFechar={() => setModo(null)}
        />
      )}
      {modo === 'recusar_pin' && usuario && (
        <AssinaturaPin
          titulo="Recusar Pedido" matricula={usuario.matricula} resumo={<>{resumo}<p className="mt-2 text-red-700">Motivo: {motivo}</p></>}
          onAssinar={autorizar('recusar')} onConcluido={concluido('Pedido recusado.')} onFechar={() => setModo(null)}
        />
      )}
      {modo === 'supervisor_aqui' && (
        <AssinaturaPin
          titulo="Autorização Presencial" entregarPara="Supervisor ou Gerente" editavel resumo={resumo} termo={termo}
          onAssinar={autorizar('autorizar')}
          onConcluido={(r) => concluido(`Saída autorizada por ${primeiroNome(String((r as { autorizador?: string }).autorizador ?? ''))}.`)()}
          onFechar={() => setModo(null)}
        />
      )}
    </div>
  );
}

type ChecklistVisto = {
  id: string;
  tipo: 'retirada' | 'devolucao';
  nivel_combustivel: string;
  km_informado: number | null;
  observacoes: string | null;
  criado_em: string;
  checklist_respostas: { descricao_item: string; resultado: string; observacao: string | null; foto_url: string | null; link?: string | null }[];
};

const nomeStatusOcorrencia: Record<string, string> = {
  aberta: 'Aberta', em_apuracao: 'Em Apuração', encaminhada_desconto: 'Encaminhada Para Desconto',
  descontada: 'Descontada', abonada: 'Abonada',
};

function Passo({ feito, titulo, detalhe }: { feito: boolean; titulo: string; detalhe: string }) {
  return (
    <li className="flex gap-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${feito ? 'bg-cs-verde-escuro text-white' : 'border-2 border-neutral-300'}`}>
        {feito && <ShieldCheck className="h-4 w-4" />}
      </span>
      <span>
        <span className={`block font-medium ${feito ? 'text-tinta' : 'text-neutral-500'}`}>{titulo}</span>
        <span className="text-neutral-500">{detalhe}</span>
      </span>
    </li>
  );
}

function Painel({ titulo, children, onFechar }: { titulo: string; children: React.ReactNode; onFechar: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={onFechar}>
      <div
        className="mx-auto w-full max-w-md rounded-t-2xl bg-neutral-50 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-tinta">{titulo}</h2>
          <button onClick={onFechar} className="text-neutral-500">Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}
