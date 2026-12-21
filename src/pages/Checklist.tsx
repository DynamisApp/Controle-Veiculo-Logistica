import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AlertTriangle, ArrowLeft, Camera, Check, CheckCircle2, Copy, Fuel, Gauge, Loader2, MessageCircle, Smartphone, X } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase, chamar, dispositivo } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { km } from '../lib/formato';
import { linkWhatsApp, type Viagem } from '../lib/saidas';
import {
  carregarItens, COMBUSTIVEL, criarPinMotorista, enviarFoto, nomeCombustivel, nomeGrupo,
  type Combustivel, type Grupo, type ItemModelo, type RespostaItem, type TipoChecklist,
} from '../lib/checklist';
import { Cartao } from '../components/Layout';
import { AssinaturaPin } from '../components/AssinaturaPin';
import { Folha } from '../components/Folha';

type Passo = Grupo | 'final';
type Estado = Record<string, RespostaItem & { enviando?: boolean; previa?: string }>;
type Resultado = { numero: number; hora: string; assinado_por: string; km_rodado?: number | null; ocorrencia_id?: string | null };

const botao = 'flex h-14 w-full items-center justify-center gap-2 rounded-xl text-lg font-semibold';

export function Checklist() {
  const { id = '', tipo: tipoParam } = useParams();
  const tipo: TipoChecklist = tipoParam === 'devolucao' ? 'devolucao' : 'retirada';
  const navegar = useNavigate();
  const { usuario } = useAuth();

  const [v, setV] = useState<Viagem | null>(null);
  const [kmAtual, setKmAtual] = useState<number | null>(null);
  const [itens, setItens] = useState<ItemModelo[]>([]);
  const [resp, setResp] = useState<Estado>({});
  const [passo, setPasso] = useState(0);
  const [combustivel, setCombustivel] = useState<Combustivel | ''>('');
  const [kmTexto, setKmTexto] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [termo, setTermo] = useState('');
  const [erro, setErro] = useState('');
  const [assinando, setAssinando] = useState(false);
  const [feito, setFeito] = useState<Resultado | null>(null);
  const [remoto, setRemoto] = useState<{ link: string; qr: string; expira: string; telefone: string | null } | null>(null);
  const [preparando, setPreparando] = useState(false);

  useEffect(() => {
    supabase.from('viagens_detalhe').select('*').eq('id', id).maybeSingle().then(async ({ data }) => {
      const via = data as Viagem | null;
      setV(via);
      if (via) {
        const { data: ve } = await supabase.from('veiculos').select('km_atual').eq('id', via.veiculo_id).maybeSingle();
        setKmAtual(ve?.km_atual ?? null);
      }
    });
    carregarItens(tipo).then((lista) => {
      setItens(lista);
      setResp(Object.fromEntries(lista.map((i) => [i.id, { item_id: i.id, resultado: 'ok' as const }])));
    });
  }, [id, tipo]);

  const passos: Passo[] = useMemo(() => {
    const grupos = (['limpeza', 'organizacao', 'condicoes'] as Grupo[]).filter((g) => itens.some((i) => i.grupo === g));
    return [...grupos, 'final'];
  }, [itens]);
  const atual = passos[passo];

  useEffect(() => {
    if (atual === 'final' && v && !termo) {
      supabase.rpc('texto_termo', { p_viagem_id: v.id, p_tipo: tipo }).then(({ data }) => setTermo(String(data ?? '')));
    }
  }, [atual, v, tipo, termo]);

  useEffect(() => {
    if (!remoto || !v) return;
    const esperado = tipo === 'retirada' ? 'em_transito' : 'concluida';
    const t = setInterval(async () => {
      const { data } = await supabase.from('viagens').select('status, saida_em, chegada_em').eq('id', v.id).maybeSingle();
      if (data?.status === esperado) {
        clearInterval(t);
        const quando = tipo === 'retirada' ? data.saida_em : data.chegada_em;
        setRemoto(null);
        setFeito({ numero: v.numero, assinado_por: `${v.motorista_nome} (pelo celular dele)`, ocorrencia_id: null,
          hora: quando ? new Date(quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '' });
      }
    }, 3000);
    return () => clearInterval(t);
  }, [remoto, v, tipo]);

  if (!v) return <p className="pt-8 text-center text-neutral-500">Carregando…</p>;

  const esperado = tipo === 'retirada' ? 'autorizada' : 'em_transito';
  if (v.status !== esperado && !feito) {
    return (
      <div className="pt-8 text-center">
        <p className="text-lg font-semibold">A saída Nº {v.numero} não está pronta para {tipo === 'retirada' ? 'a retirada' : 'a devolução'}.</p>
        <button onClick={() => navegar(`/saida/${v.id}`)} className="mt-4 text-marca underline">Voltar Para a Saída</button>
      </div>
    );
  }

  const titulo = tipo === 'retirada' ? 'Entrega da Chave' : 'Devolução da Chave';
  const kmNum = kmTexto ? Number(kmTexto) : null;
  const problemas = itens.filter((i) => resp[i.id]?.resultado === 'problema');
  const ehOProprioMotorista = usuario?.matricula === v.motorista_matricula;

  const marcar = (item: ItemModelo, resultado: 'ok' | 'problema') =>
    setResp((r) => ({ ...r, [item.id]: { ...r[item.id], resultado } }));
  const anotar = (item: ItemModelo, observacao: string) =>
    setResp((r) => ({ ...r, [item.id]: { ...r[item.id], observacao } }));

  const fotografar = async (item: ItemModelo, arquivo: File) => {
    setResp((r) => ({ ...r, [item.id]: { ...r[item.id], enviando: true, previa: URL.createObjectURL(arquivo) } }));
    try {
      const caminho = await enviarFoto(v.id, tipo, item.id, arquivo);
      setResp((r) => ({ ...r, [item.id]: { ...r[item.id], enviando: false, foto_url: caminho } }));
    } catch (e) {
      setResp((r) => ({ ...r, [item.id]: { ...r[item.id], enviando: false, previa: undefined } }));
      setErro((e as Error).message);
    }
  };

  const validarPasso = () => {
    if (atual === 'final') {
      if (!combustivel) return 'Informe o nível de combustível.';
      if (kmNum !== null) {
        if (!Number.isInteger(kmNum) || kmNum <= 0) return 'KM inválido.';
        if (kmAtual !== null && kmNum < kmAtual) return `O KM não pode ser menor que o último registrado (${km(kmAtual)}).`;
        if (tipo === 'devolucao' && v.km_inicial && kmNum < v.km_inicial) return `O KM final não pode ser menor que o da retirada (${km(v.km_inicial)}).`;
      }
      return '';
    }
    for (const i of itens.filter((x) => x.grupo === atual)) {
      const r = resp[i.id];
      if (r?.resultado !== 'problema') continue;
      if (!r.observacao?.trim()) return `Descreva o problema em "${i.descricao}".`;
      if (r.enviando) return 'Aguarde a foto terminar de enviar.';
      if (i.exige_foto_se_problema && !r.foto_url) return `Tire uma foto do problema em "${i.descricao}".`;
    }
    return '';
  };

  const avancar = () => {
    const e = validarPasso();
    setErro(e);
    if (e) return;
    if (atual === 'final') setAssinando(true);
    else {
      setPasso((p) => p + 1);
      window.scrollTo(0, 0);
    }
  };

  const respostasEnvio = () => Object.values(resp).map(({ item_id, resultado, observacao, foto_url }) => ({
    item_id, resultado, observacao: resultado === 'problema' ? observacao : null, foto_url: resultado === 'problema' ? foto_url : null,
  }));

  const enviarParaCelular = async () => {
    const e = validarPasso();
    setErro(e);
    if (e) return;
    setPreparando(true);
    const r = await chamar<{ token: string; expira_hora: string; telefone: string | null }>('preparar_assinatura_remota', {
      p_viagem_id: v.id, p_tipo: tipo, p_respostas: respostasEnvio(), p_nivel_combustivel: combustivel,
      p_km: kmNum, p_observacoes: observacoes || null,
    });
    setPreparando(false);
    if (!r.ok) return setErro(r.mensagem);
    const link = `${window.location.origin}/assinar/${r.token}`;
    const qr = await QRCode.toDataURL(link, { width: 480, margin: 1 });
    setRemoto({ link, qr, expira: r.expira_hora, telefone: r.telefone });
  };

  const assinar = (matricula: string, pin: string) =>
    chamar<Resultado>(tipo === 'retirada' ? 'registrar_retirada' : 'registrar_devolucao', {
      p_viagem_id: v.id,
      p_matricula: matricula,
      p_pin: pin,
      p_respostas: respostasEnvio(),
      p_nivel_combustivel: combustivel,
      p_km: kmNum,
      p_observacoes: observacoes || null,
      p_dispositivo: dispositivo(),
    });

  if (feito) {
    return (
      <div className="flex flex-col items-center gap-4 pt-10 text-center">
        <CheckCircle2 className="h-16 w-16 text-cs-verde-escuro" />
        <h1 className="text-2xl font-bold text-tinta">
          {tipo === 'retirada' ? 'Retirada Registrada' : 'Devolução Registrada'}
        </h1>
        <p className="text-neutral-700">
          Saída Nº {feito.numero} · assinada por {feito.assinado_por} às {feito.hora}.
          {tipo === 'retirada' ? ' Boa viagem!' : feito.km_rodado != null ? ` ${km(feito.km_rodado)} rodados.` : ''}
        </p>
        {feito.ocorrencia_id && (
          <p className="flex items-start gap-2 rounded-lg border-l-4 border-cs-laranja bg-white p-3 text-left text-sm shadow-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-cs-laranja" />
            {tipo === 'retirada'
              ? 'Foi encontrado um problema que não constava na devolução anterior. Uma ocorrência de avaria foi aberta para apuração.'
              : 'Foi apontado um problema novo nesta devolução. Uma ocorrência de avaria foi aberta para apuração.'}
          </p>
        )}
        <button onClick={() => navegar(`/saida/${v.id}`)} className={`${botao} mt-4 bg-marca text-white`}>Ver a Saída</button>
        <button onClick={() => navegar('/')} className="text-marca underline">Voltar ao Início</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button
          onClick={() => (passo === 0 ? navegar(`/saida/${v.id}`) : setPasso((p) => p - 1))}
          className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"
        >
          <ArrowLeft className="h-6 w-6" />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-tinta">{titulo}</h1>
          <p className="text-sm text-neutral-500">Saída Nº {v.numero} · {v.placa} · {v.motorista_nome}</p>
        </div>
      </div>

      <div className="flex gap-1.5" aria-label={`Passo ${passo + 1} de ${passos.length}`}>
        {passos.map((p, i) => (
          <span key={p} className={`h-1.5 flex-1 ${i <= passo ? 'bg-marca' : 'bg-neutral-300'}`} />
        ))}
      </div>
      <p className="-mt-2 text-sm font-medium text-neutral-600">
        Passo {passo + 1} de {passos.length} · {atual === 'final' ? 'Combustível, KM e Assinatura' : nomeGrupo[atual]}
      </p>

      {atual !== 'final' && (
        <div className="flex flex-col gap-3">
          {itens.filter((i) => i.grupo === atual).map((i) => {
            const r = resp[i.id];
            const problema = r?.resultado === 'problema';
            return (
              <Cartao key={i.id} className={problema ? 'border-l-4 border-cs-vermelho' : ''}>
                <p className="mb-3 font-medium text-tinta">{i.descricao}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => marcar(i, 'ok')}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border-2 font-semibold ${!problema ? 'border-cs-verde-escuro bg-cs-verde-escuro text-white' : 'border-neutral-300 text-neutral-600'}`}
                  >
                    <Check className="h-5 w-5" /> OK
                  </button>
                  <button
                    onClick={() => marcar(i, 'problema')}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border-2 font-semibold ${problema ? 'border-red-700 bg-red-700 text-white' : 'border-neutral-300 text-neutral-600'}`}
                  >
                    <X className="h-5 w-5" /> Problema
                  </button>
                </div>
                {problema && (
                  <div className="mt-3 flex flex-col gap-2">
                    <textarea
                      rows={2} value={r.observacao ?? ''} onChange={(e) => anotar(i, e.target.value)}
                      placeholder="Descreva o problema (obrigatório)"
                      className="w-full rounded-lg border-2 border-neutral-300 p-3 outline-none focus:border-marca"
                    />
                    <FotoItem
                      obrigatoria={i.exige_foto_se_problema} previa={r.previa} enviando={!!r.enviando} enviada={!!r.foto_url}
                      onFoto={(f) => fotografar(i, f)}
                    />
                  </div>
                )}
              </Cartao>
            );
          })}
        </div>
      )}

      {atual === 'final' && (
        <div className="flex flex-col gap-4">
          <Cartao>
            <p className="mb-3 flex items-center gap-2 font-semibold text-tinta"><Fuel className="h-5 w-5" /> Nível de Combustível</p>
            <div className="grid grid-cols-5 gap-1.5">
              {COMBUSTIVEL.map((c, idx) => (
                <button
                  key={c} onClick={() => setCombustivel(c)}
                  className={`flex h-16 flex-col items-center justify-end gap-1 rounded-lg border-2 pb-1.5 text-xs font-semibold ${combustivel === c ? 'border-marca bg-marca text-white' : 'border-neutral-300 text-neutral-700'}`}
                >
                  <span className="flex h-7 items-end gap-0.5">
                    {[0, 1, 2, 3].map((b) => (
                      <span key={b} className={`w-1.5 ${idx === 0 && b === 0 ? 'bg-cs-vermelho' : b < idx ? (combustivel === c ? 'bg-white' : 'bg-marca') : 'bg-neutral-300'}`} style={{ height: `${8 + b * 6}px` }} />
                    ))}
                  </span>
                  {nomeCombustivel[c]}
                </button>
              ))}
            </div>
          </Cartao>

          <Cartao>
            <label htmlFor="km" className="mb-1 flex items-center gap-2 font-semibold text-tinta">
              <Gauge className="h-5 w-5" /> {tipo === 'retirada' ? 'KM Atual' : 'KM Final'} (Opcional)
            </label>
            <p className="mb-2 text-sm text-neutral-500">
              Último registrado: {km(kmAtual)}{tipo === 'devolucao' && v.km_inicial ? ` · Na retirada: ${km(v.km_inicial)}` : ''}
            </p>
            <input
              id="km" inputMode="numeric" value={kmTexto} onChange={(e) => setKmTexto(e.target.value.replace(/\D/g, ''))}
              placeholder="Deixe em branco se não souber"
              className="h-14 w-full rounded-xl border-2 border-neutral-300 bg-white px-4 text-xl tracking-wide outline-none focus:border-marca"
            />
            {tipo === 'devolucao' && kmNum && v.km_inicial && kmNum >= v.km_inicial && (
              <p className="mt-2 font-semibold text-cs-verde-escuro">KM rodado: {km(kmNum - v.km_inicial)}</p>
            )}
          </Cartao>

          <Cartao>
            <label htmlFor="obs" className="mb-2 block font-semibold text-tinta">Observações (Opcional)</label>
            <textarea id="obs" rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
              className="w-full rounded-lg border-2 border-neutral-300 p-3 outline-none focus:border-marca" />
          </Cartao>

          <Cartao className={problemas.length ? 'border-l-4 border-cs-vermelho' : 'border-l-4 border-cs-verde'}>
            <p className="font-semibold text-tinta">Resumo</p>
            {problemas.length === 0 ? (
              <p className="text-neutral-600">Todos os itens OK.</p>
            ) : (
              <ul className="mt-1 list-disc pl-5 text-sm text-neutral-700">
                {problemas.map((i) => <li key={i.id}><strong>{i.descricao}:</strong> {resp[i.id]?.observacao}</li>)}
              </ul>
            )}
          </Cartao>
        </div>
      )}

      {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}

      <button onClick={avancar} className={`${botao} bg-marca text-white active:bg-neutral-800`}>
        {atual === 'final' ? (ehOProprioMotorista ? 'Assinar com Meu PIN' : 'Passar Para o Motorista Assinar') : 'Próximo'}
      </button>
      {atual === 'final' && !ehOProprioMotorista && (
        <button onClick={enviarParaCelular} disabled={preparando}
          className={`${botao} border-2 border-marca bg-white text-marca disabled:opacity-50`}>
          {preparando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Smartphone className="h-5 w-5" />} Motorista Assina no Celular Dele
        </button>
      )}

      {remoto && (
        <Folha titulo="Assinatura no Celular do Motorista" onFechar={() => setRemoto(null)}>
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-neutral-700">Peça para <strong>{v.motorista_nome}</strong> apontar a câmera do celular para o código, ou envie o link pelo WhatsApp.</p>
            <img src={remoto.qr} alt="QR Code para assinar" className="w-64 max-w-full rounded-lg bg-white p-2" />
            <a href={linkWhatsApp(remoto.telefone, `Olá, ${v.motorista_nome.split(' ')[0]}! Confira e assine ${tipo === 'retirada' ? 'a retirada' : 'a devolução'} do veículo ${v.placa} (saída nº ${v.numero}): ${remoto.link}\nO link vale até ${remoto.expira}.`)}
              target="_blank" rel="noreferrer"
              className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-cs-verde-escuro text-lg font-semibold text-white">
              <MessageCircle className="h-6 w-6" /> Enviar Pelo WhatsApp
            </a>
            {!remoto.telefone && <p className="text-xs text-neutral-500">O motorista não tem telefone cadastrado: escolha o contato no WhatsApp.</p>}
            <button onClick={() => navigator.clipboard?.writeText(remoto.link)} className="flex items-center gap-2 text-sm font-semibold underline">
              <Copy className="h-4 w-4" /> Copiar Link
            </button>
            <p className="flex items-center gap-2 text-sm text-neutral-600"><Loader2 className="h-4 w-4 animate-spin" /> Aguardando a assinatura · link válido até {remoto.expira}</p>
            <p className="text-xs text-neutral-500">Se gerar um link novo, o anterior deixa de valer.</p>
          </div>
        </Folha>
      )}

      {assinando && (
        <AssinaturaPin
          titulo={tipo === 'retirada' ? 'Assinatura da Retirada' : 'Assinatura da Devolução'}
          entregarPara={ehOProprioMotorista ? undefined : `${v.motorista_nome}`}
          matricula={v.motorista_matricula}
          resumo={<><p className="font-semibold text-tinta">Saída Nº {v.numero} · {v.placa}</p><p>Combustível: {combustivel && nomeCombustivel[combustivel]}{kmNum ? ` · KM ${kmNum.toLocaleString('pt-BR')}` : ''}</p><p>{problemas.length ? `${problemas.length} problema(s) apontado(s)` : 'Todos os itens OK'}</p></>}
          termo={termo || 'Confirmo o estado do veículo registrado neste checklist.'}
          criarPin={criarPinMotorista}
          onAssinar={assinar}
          onConcluido={(r) => { setAssinando(false); setFeito(r as unknown as Resultado); }}
          onFechar={() => setAssinando(false)}
        />
      )}
    </div>
  );
}

function FotoItem({ obrigatoria, previa, enviando, enviada, onFoto }: {
  obrigatoria: boolean; previa?: string; enviando: boolean; enviada: boolean; onFoto: (f: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFoto(f); e.target.value = ''; }} />
      {previa && <img src={previa} alt="Foto do problema" className="h-16 w-16 rounded-lg object-cover" />}
      <button onClick={() => ref.current?.click()}
        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-400 font-semibold text-neutral-700">
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        {enviando ? 'Enviando…' : enviada ? 'Trocar Foto' : obrigatoria ? 'Tirar Foto (Obrigatória)' : 'Tirar Foto (Opcional)'}
      </button>
    </div>
  );
}
