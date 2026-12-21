import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Camera, Loader2, UserCheck, UserX } from 'lucide-react';
import { supabase, chamar } from '../lib/supabase';
import { carregarPessoas, type Pessoa } from '../lib/saidas';
import { enviarAnexo } from '../lib/checklist';
import { lerValor } from '../lib/casos';
import { dataHora } from '../lib/formato';
import { Cartao } from '../components/Layout';
import { campo, rotulo } from '../components/Folha';

type Ident = { encontrado: boolean; numero?: number; nome?: string; matricula?: string; motorista_id?: string; saida_em?: string; chegada_em?: string | null; destino?: string };

export function NovaMulta() {
  const navegar = useNavigate();
  const [veiculos, setVeiculos] = useState<{ id: string; placa: string }[]>([]);
  const [motoristas, setMotoristas] = useState<Pessoa[]>([]);
  const [veiculoId, setVeiculoId] = useState('');
  const [quando, setQuando] = useState('');
  const [infracao, setInfracao] = useState('');
  const [auto, setAuto] = useState('');
  const [local, setLocal] = useState('');
  const [orgao, setOrgao] = useState('');
  const [valor, setValor] = useState('');
  const [ident, setIdent] = useState<Ident | null>(null);
  const [outro, setOutro] = useState('');
  const [anexo, setAnexo] = useState<{ previa: string; caminho?: string; enviando: boolean } | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase.from('veiculos').select('id, placa').neq('status', 'inativo').order('placa').then(({ data }) => {
      setVeiculos(data ?? []);
      if (data?.[0]) setVeiculoId(data[0].id);
    });
    carregarPessoas().then((p) => setMotoristas(p.filter((x) => x.perfis.includes('motorista') && x.ativo)));
  }, []);

  useEffect(() => {
    setIdent(null);
    if (!veiculoId || !quando) return;
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('identificar_condutor', { p_veiculo_id: veiculoId, p_quando: new Date(quando).toISOString() });
      setIdent((data as Ident) ?? { encontrado: false });
    }, 300);
    return () => clearTimeout(t);
  }, [veiculoId, quando]);

  const foto = async (f: File) => {
    setAnexo({ previa: URL.createObjectURL(f), enviando: true });
    try {
      const caminho = await enviarAnexo(`multas/${veiculoId}`, f);
      setAnexo((a) => a && { ...a, caminho, enviando: false });
    } catch (e) { setAnexo(null); setErro((e as Error).message); }
  };

  const salvar = async () => {
    setErro('');
    if (!quando) return setErro('Informe a data e a hora da infração.');
    if (!infracao.trim()) return setErro('Descreva a infração.');
    const v = lerValor(valor);
    if (Number.isNaN(v)) return setErro('Valor inválido. Use, por exemplo, 195,23.');
    if (anexo?.enviando) return setErro('Aguarde a foto terminar de enviar.');
    setSalvando(true);
    const r = await chamar<{ id: string }>('registrar_multa', {
      p_veiculo_id: veiculoId, p_data_infracao: new Date(quando).toISOString(), p_infracao: infracao,
      p_auto: auto || null, p_local: local || null, p_orgao: orgao || null, p_valor: v,
      p_anexo_url: anexo?.caminho ?? null, p_motorista_id: outro || null,
    });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    navegar(`/caso/multa/${r.id}`, { replace: true });
  };

  const agora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar('/ocorrencias?tipo=multas')} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"><ArrowLeft className="h-6 w-6" /></button>
        <h1 className="text-xl font-bold text-tinta">Registrar Multa</h1>
      </div>

      <Cartao className="flex flex-col gap-3">
        {veiculos.length > 1 && (
          <div><label className={rotulo} htmlFor="ve">Veículo</label>
            <select id="ve" className={campo} value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              {veiculos.map((v) => <option key={v.id} value={v.id}>{v.placa}</option>)}
            </select></div>
        )}
        <div><label className={rotulo} htmlFor="quando">Data e Hora da Infração</label>
          <input id="quando" type="datetime-local" max={agora} className={campo} value={quando} onChange={(e) => setQuando(e.target.value)} /></div>

        {ident && (ident.encontrado ? (
          <div className="flex items-start gap-3 rounded-lg border-l-4 border-cs-verde-escuro bg-cs-verde/10 p-3">
            <UserCheck className="h-6 w-6 shrink-0 text-cs-verde-escuro" />
            <p className="text-sm">
              <strong>Condutor: {ident.nome} ({ident.matricula})</strong><br />
              Saída Nº {ident.numero} · {ident.destino}<br />
              <span className="text-neutral-600">Retirada {dataHora(ident.saida_em)} · Devolução {ident.chegada_em ? dataHora(ident.chegada_em) : 'ainda em trânsito'}</span>
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-lg border-l-4 border-cs-laranja bg-cs-laranja/10 p-3">
            <UserX className="h-6 w-6 shrink-0 text-cs-laranja" />
            <p className="text-sm">Nenhuma saída registrada neste horário. Escolha o condutor abaixo, se souber, ou deixe para apurar depois.</p>
          </div>
        ))}
        {ident && (
          <div><label className={rotulo} htmlFor="outro">{ident.encontrado ? 'Outro Condutor (Só Se Estiver Errado)' : 'Condutor (Opcional)'}</label>
            <select id="outro" className={campo} value={outro} onChange={(e) => setOutro(e.target.value)}>
              <option value="">{ident.encontrado ? `Manter ${ident.nome}` : 'A apurar'}</option>
              {motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.matricula})</option>)}
            </select></div>
        )}

        <div><label className={rotulo} htmlFor="inf">Infração</label>
          <textarea id="inf" rows={2} value={infracao} onChange={(e) => setInfracao(e.target.value)} placeholder="Ex.: Transitar em velocidade superior à máxima permitida em até 20%"
            className="w-full rounded-xl border-2 border-neutral-300 bg-white p-3 outline-none focus:border-marca" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="auto">Nº do Auto (Opcional)</label>
            <input id="auto" className={campo} value={auto} onChange={(e) => setAuto(e.target.value)} /></div>
          <div><label className={rotulo} htmlFor="valor">Valor em R$ (Opcional)</label>
            <input id="valor" inputMode="decimal" className={campo} value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="0,00" /></div>
        </div>
        <div><label className={rotulo} htmlFor="local">Local (Opcional)</label>
          <input id="local" className={campo} value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: BR-116, km 12, Fortaleza" /></div>
        <div><label className={rotulo} htmlFor="orgao">Órgão Autuador (Opcional)</label>
          <input id="orgao" className={campo} value={orgao} onChange={(e) => setOrgao(e.target.value)} placeholder="Ex.: AMC, DETRAN-CE, PRF" /></div>
        <div className="flex items-center gap-3">
          <input ref={arquivo} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) foto(f); e.target.value = ''; }} />
          {anexo && <img src={anexo.previa} alt="Notificação" className="h-16 w-16 rounded-lg object-cover" />}
          <button onClick={() => arquivo.current?.click()}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-400 font-semibold text-neutral-700">
            {anexo?.enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            {anexo?.enviando ? 'Enviando…' : anexo ? 'Trocar Foto' : 'Foto da Notificação (Opcional)'}
          </button>
        </div>
      </Cartao>

      {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
      <button disabled={salvando} onClick={salvar} className="flex h-14 items-center justify-center rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
        {salvando ? 'Salvando…' : 'Registrar Multa'}
      </button>
    </div>
  );
}
