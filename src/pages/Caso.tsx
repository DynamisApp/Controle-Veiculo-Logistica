import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Ban, CheckCheck, FileText, Search, Send } from 'lucide-react';
import { supabase, chamar } from '../lib/supabase';
import { ehGerente, ehGestor, useAuth } from '../lib/auth';
import { dataHora } from '../lib/formato';
import { linkFoto } from '../lib/checklist';
import { carregarPessoas, type Pessoa } from '../lib/saidas';
import {
  encerrado, lerConfig, lerValor, real, statusCaso,
  type Avaria, type DescontoPadrao, type Multa, type StatusCaso, type TipoCaso,
} from '../lib/casos';
import { Cartao } from '../components/Layout';
import { Folha, campo, rotulo } from '../components/Folha';

type Foto = { descricao_item: string; observacao: string | null; link: string | null };

export function Caso() {
  const { tipo: tipoParam, id = '' } = useParams();
  const tipo: TipoCaso = tipoParam === 'multa' ? 'multa' : 'avaria';
  const navegar = useNavigate();
  const { usuario } = useAuth();
  const gestor = ehGestor(usuario);
  const gerente = ehGerente(usuario);
  const [caso, setCaso] = useState<Avaria | Multa | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [anexo, setAnexo] = useState<string | null>(null);
  const [acao, setAcao] = useState<'desconto' | 'abono' | 'descontada' | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase.from(tipo === 'avaria' ? 'ocorrencias_detalhe' : 'multas_detalhe').select('*').eq('id', id).maybeSingle();
    setCaso(data as Avaria | Multa | null);
    if (data && tipo === 'avaria') {
      const { data: r } = await supabase.from('checklist_respostas').select('descricao_item, observacao, foto_url')
        .eq('checklist_id', (data as Avaria).apontada_em_checklist_id).eq('resultado', 'problema');
      setFotos(await Promise.all((r ?? []).map(async (x) => ({ ...x, link: x.foto_url ? await linkFoto(x.foto_url) : null }))));
    }
    if (data && tipo === 'multa' && (data as Multa).anexo_url) setAnexo(await linkFoto((data as Multa).anexo_url!));
  }, [id, tipo]);

  useEffect(() => { carregar(); }, [carregar]);

  if (!caso) return <p className="pt-8 text-center text-neutral-500">Carregando…</p>;
  const st = statusCaso[caso.status];
  const av = tipo === 'avaria' ? (caso as Avaria) : null;
  const mu = tipo === 'multa' ? (caso as Multa) : null;
  const fechado = encerrado(caso.status);

  const mudar = async (status: StatusCaso, extra: Record<string, unknown> = {}) => {
    setErro('');
    const r = await chamar('decidir_caso', { p_tipo: tipo, p_id: caso.id, p_status: status, ...extra });
    if (!r.ok) { setErro(r.mensagem); return false; }
    setAcao(null);
    await carregar();
    return true;
  };

  const codigoDoc = tipo === 'avaria' ? 'GC-F01-POP-19' : 'GC-F02-POP-19';

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar(`/ocorrencias?tipo=${tipo === 'avaria' ? 'avarias' : 'multas'}`)} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <h1 className="flex-1 text-xl font-bold text-tinta">{tipo === 'avaria' ? 'Avaria' : 'Multa'} Nº {caso.numero}</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cor}`}>{st.rotulo}</span>
      </div>

      <Cartao>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-neutral-500">Veículo</dt><dd>{caso.veiculo} · {caso.placa}</dd>
          {av && <><dt className="text-neutral-500">Avaria</dt><dd className="font-medium">{av.descricao}</dd></>}
          {av && <><dt className="text-neutral-500">Origem</dt><dd>{av.origem === 'devolucao' ? 'Apontada na devolução' : 'Encontrada na retirada seguinte (não informada)'}</dd></>}
          {mu && <><dt className="text-neutral-500">Infração</dt><dd className="font-medium">{mu.infracao}</dd></>}
          {mu && <><dt className="text-neutral-500">Quando</dt><dd>{dataHora(mu.data_infracao)}</dd></>}
          {mu?.local_infracao && <><dt className="text-neutral-500">Local</dt><dd>{mu.local_infracao}</dd></>}
          {mu?.auto_infracao && <><dt className="text-neutral-500">Auto</dt><dd>{mu.auto_infracao}{mu.orgao ? ` · ${mu.orgao}` : ''}</dd></>}
          {mu?.valor_multa != null && <><dt className="text-neutral-500">Valor</dt><dd>{real(mu.valor_multa)}</dd></>}
          <dt className="text-neutral-500">Condutor</dt>
          <dd>
            {caso.motorista_nome ? `${caso.motorista_nome} (${caso.motorista_matricula})` : <span className="font-semibold text-[#8a3d00]">Não identificado</span>}
            {mu?.condutor_origem === 'manual' && <span className="block text-xs text-neutral-500">Informado manualmente</span>}
          </dd>
          {caso.viagem_numero && <><dt className="text-neutral-500">Saída</dt>
            <dd><Link to={`/saida/${caso.viagem_id}`} className="underline">Nº {caso.viagem_numero}</Link>{caso.destino ? ` · ${caso.destino}` : ''}</dd></>}
        </dl>
      </Cartao>

      {fotos.length > 0 && (
        <Cartao>
          <p className="mb-2 font-semibold text-tinta">Registro no Checklist</p>
          {fotos.map((f, i) => (
            <div key={i} className="flex gap-3 border-t border-neutral-100 py-2 text-sm first:border-0">
              {f.link && <a href={f.link} target="_blank" rel="noreferrer"><img src={f.link} alt="" className="h-20 w-20 rounded object-cover" /></a>}
              <span><strong>{f.descricao_item}</strong><br />{f.observacao}</span>
            </div>
          ))}
        </Cartao>
      )}
      {anexo && (
        <Cartao>
          <p className="mb-2 font-semibold text-tinta">Notificação</p>
          <a href={anexo} target="_blank" rel="noreferrer"><img src={anexo} alt="Notificação da multa" className="max-h-64 rounded" /></a>
        </Cartao>
      )}

      {(caso.valor_desconto || caso.justificativa || caso.decidido_por_nome) && (
        <Cartao>
          <p className="mb-2 font-semibold text-tinta">Decisão</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {av?.oficina && <><dt className="text-neutral-500">Oficina</dt><dd>{av.oficina}{av.valor_orcamento ? ` · orçamento ${real(av.valor_orcamento)}` : ''}</dd></>}
            {caso.valor_desconto != null && <><dt className="text-neutral-500">Desconto</dt>
              <dd>{real(caso.valor_desconto)} em {caso.parcelas}x de {real((caso.valor_desconto ?? 0) / (caso.parcelas || 1))}</dd></>}
            {caso.empresa && <><dt className="text-neutral-500">Empresa</dt><dd>{caso.empresa}{caso.centro_custo ? ` · ${caso.centro_custo}` : ''}</dd></>}
            {caso.justificativa && <><dt className="text-neutral-500">Justificativa</dt><dd>{caso.justificativa}</dd></>}
            {caso.decidido_por_nome && <><dt className="text-neutral-500">Por</dt><dd>{caso.decidido_por_nome} · {dataHora(caso.decidido_em)}</dd></>}
          </dl>
        </Cartao>
      )}

      {(caso.status === 'encaminhada_desconto' || caso.status === 'descontada') && (
        <Link to={`/documento/${tipo}/${caso.id}`}
          className="flex h-14 items-center justify-center gap-2 rounded-xl border-2 border-marca bg-white text-lg font-semibold">
          <FileText className="h-6 w-6" /> {tipo === 'avaria' ? 'Autorização de Desconto' : 'Termo de Ciência'} ({codigoDoc})
        </Link>
      )}

      {erro && !acao && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}

      {gestor && !fechado && (
        <div className="flex flex-col gap-2">
          {caso.status === 'aberta' && (
            <button onClick={() => mudar('em_apuracao')} className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-neutral-400 bg-white font-semibold">
              <Search className="h-5 w-5" /> Marcar Em Apuração
            </button>
          )}
          {caso.status !== 'encaminhada_desconto' && (
            <button onClick={() => { setErro(''); setAcao('desconto'); }} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white">
              <Send className="h-5 w-5" /> Encaminhar Para Desconto
            </button>
          )}
          {caso.status === 'encaminhada_desconto' && (
            <button onClick={() => { setErro(''); setAcao('descontada'); }} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white">
              <CheckCheck className="h-5 w-5" /> Confirmar Desconto em Folha
            </button>
          )}
          {gerente && (
            <button onClick={() => { setErro(''); setAcao('abono'); }} className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-cs-verde-escuro bg-white font-semibold text-cs-verde-escuro">
              <Ban className="h-5 w-5" /> Abonar
            </button>
          )}
          {!gerente && <p className="text-center text-sm text-neutral-500">Somente o Gerente pode abonar.</p>}
        </div>
      )}
      {!gestor && !fechado && <p className="text-center text-sm text-neutral-500">A decisão é do Supervisor ou do Gerente.</p>}

      {acao === 'desconto' && <FolhaDesconto caso={caso} tipo={tipo} erro={erro} onFechar={() => setAcao(null)} onConfirmar={(x) => mudar('encaminhada_desconto', x)} />}
      {acao === 'abono' && <FolhaAbono erro={erro} onFechar={() => setAcao(null)} onConfirmar={(j) => mudar('abonada', { p_justificativa: j })} />}
      {acao === 'descontada' && (
        <Folha titulo="Confirmar Desconto" onFechar={() => setAcao(null)}>
          <div className="flex flex-col gap-3">
            <p className="text-neutral-700">Confirme somente depois que o documento {codigoDoc} foi assinado e o desconto lançado na folha. O caso será encerrado.</p>
            {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
            <button onClick={() => mudar('descontada')} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white">Confirmar e Encerrar</button>
          </div>
        </Folha>
      )}
    </div>
  );
}

function FolhaDesconto({ caso, tipo, erro, onFechar, onConfirmar }: {
  caso: Avaria | Multa; tipo: TipoCaso; erro: string; onFechar: () => void; onConfirmar: (x: Record<string, unknown>) => Promise<boolean>;
}) {
  const mu = tipo === 'multa' ? (caso as Multa) : null;
  const [valor, setValor] = useState(mu?.valor_multa ? String(mu.valor_multa).replace('.', ',') : '');
  const [parcelas, setParcelas] = useState('1');
  const [empresa, setEmpresa] = useState('');
  const [centro, setCentro] = useState('');
  const [projeto, setProjeto] = useState('');
  const [oficina, setOficina] = useState((caso as Avaria).oficina ?? '');
  const [orcamento, setOrcamento] = useState('');
  const [motorista, setMotorista] = useState('');
  const [motoristas, setMotoristas] = useState<Pessoa[]>([]);
  const [local, setLocal] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    lerConfig<DescontoPadrao>('desconto_padrao', { empresa: 'COSAMPA_ENERGIA', cnpj: '', centro_custo: '', projeto: '', cidade: 'Fortaleza' })
      .then((p) => { setEmpresa(p.empresa); setCentro(p.centro_custo); setProjeto(p.projeto); });
    if (tipo === 'multa') carregarPessoas().then((p) => setMotoristas(p.filter((x) => x.perfis.includes('motorista') && x.ativo)));
  }, [tipo]);

  const v = lerValor(valor), n = Number(parcelas), orc = lerValor(orcamento);
  const confirmar = async () => {
    if (v === null || Number.isNaN(v) || v <= 0) return setLocal('Informe o valor do desconto.');
    if (Number.isNaN(orc)) return setLocal('Orçamento inválido.');
    setLocal(''); setEnviando(true);
    await onConfirmar({
      p_valor_desconto: v, p_parcelas: n, p_empresa: empresa, p_centro_custo: centro, p_projeto: projeto,
      p_oficina: oficina || null, p_valor_orcamento: orc, p_motorista_id: motorista || null,
    });
    setEnviando(false);
  };

  return (
    <Folha titulo="Encaminhar Para Desconto" onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        {tipo === 'multa' && (
          <div><label className={rotulo} htmlFor="mot">Condutor</label>
            <select id="mot" className={campo} value={motorista} onChange={(e) => setMotorista(e.target.value)}>
              <option value="">{caso.motorista_nome ? `Manter ${caso.motorista_nome}` : 'Escolha o condutor'}</option>
              {motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.matricula})</option>)}
            </select></div>
        )}
        {tipo === 'avaria' && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className={rotulo} htmlFor="ofi">Oficina (Opcional)</label>
              <input id="ofi" className={campo} value={oficina} onChange={(e) => setOficina(e.target.value)} /></div>
            <div><label className={rotulo} htmlFor="orc">Orçamento R$ (Opcional)</label>
              <input id="orc" inputMode="decimal" className={campo} value={orcamento} onChange={(e) => setOrcamento(e.target.value.replace(/[^\d,.]/g, ''))} /></div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="val">Valor do Desconto R$</label>
            <input id="val" inputMode="decimal" className={campo} value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="0,00" /></div>
          <div><label className={rotulo} htmlFor="par">Parcelas</label>
            <select id="par" className={campo} value={parcelas} onChange={(e) => setParcelas(e.target.value)}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i}x</option>)}
            </select></div>
        </div>
        {v !== null && !Number.isNaN(v) && v > 0 && <p className="text-sm text-neutral-600">{n}x de {real(v / n)}</p>}
        <div><label className={rotulo} htmlFor="emp">Empresa</label>
          <input id="emp" className={campo} value={empresa} onChange={(e) => setEmpresa(e.target.value.toUpperCase())} /></div>
        <div><label className={rotulo} htmlFor="cc">Centro de Custo</label>
          <input id="cc" className={campo} value={centro} onChange={(e) => setCentro(e.target.value)} placeholder="Ex.: 36 - APOIO LOGISTICO - CE" /></div>
        <div><label className={rotulo} htmlFor="proj">Projeto (Opcional)</label>
          <input id="proj" className={campo} value={projeto} onChange={(e) => setProjeto(e.target.value)} /></div>
        <p className="text-xs text-neutral-500">Empresa, centro de custo e projeto ficam salvos como padrão para os próximos.</p>
        {(local || erro) && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{local || erro}</p>}
        <button disabled={enviando} onClick={confirmar} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
          {enviando ? 'Enviando…' : 'Encaminhar e Gerar Documento'}
        </button>
      </div>
    </Folha>
  );
}

function FolhaAbono({ erro, onFechar, onConfirmar }: { erro: string; onFechar: () => void; onConfirmar: (j: string) => Promise<boolean> }) {
  const [j, setJ] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <Folha titulo="Abonar" onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <p className="text-neutral-700">O motorista não terá desconto. O caso será encerrado e a justificativa fica no histórico.</p>
        <div><label className={rotulo} htmlFor="just">Justificativa (Obrigatória)</label>
          <textarea id="just" rows={3} value={j} onChange={(e) => setJ(e.target.value)}
            className="w-full rounded-xl border-2 border-neutral-300 bg-white p-3 outline-none focus:border-marca" /></div>
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button disabled={enviando} onClick={async () => { setEnviando(true); await onConfirmar(j); setEnviando(false); }}
          className="h-14 rounded-xl bg-cs-verde-escuro text-lg font-semibold text-white disabled:opacity-50">
          {enviando ? 'Enviando…' : 'Confirmar Abono'}
        </button>
      </div>
    </Folha>
  );
}
