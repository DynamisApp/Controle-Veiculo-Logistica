import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Camera, Check, CheckCircle2, Loader2 } from 'lucide-react';
import { supabase, chamar } from '../lib/supabase';
import { ehGestor, useAuth } from '../lib/auth';
import { km } from '../lib/formato';
import { enviarAnexoManutencao } from '../lib/checklist';
import { Cartao } from '../components/Layout';
import { campo, rotulo } from '../components/Folha';
import { dataBr, type ItemManut } from './Manutencao';

const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function RegistrarManutencao() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const { usuario } = useAuth();
  const [veiculo, setVeiculo] = useState<{ id: string; placa: string; km_atual: number } | null>(null);
  const [itens, setItens] = useState<ItemManut[]>([]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [data, setData] = useState(hoje());
  const [kmTexto, setKmTexto] = useState('');
  const [oficina, setOficina] = useState('');
  const [custo, setCusto] = useState('');
  const [descricao, setDescricao] = useState('');
  const [anexo, setAnexo] = useState<{ previa: string; caminho?: string; enviando: boolean } | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState<'validada' | 'pendente' | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = params.get('veiculo');
    const q = supabase.from('veiculos').select('id, placa, km_atual').neq('status', 'inativo').order('placa').limit(1);
    (id ? supabase.from('veiculos').select('id, placa, km_atual').eq('id', id) : q).then(({ data: d }) => {
      const v = d?.[0] ?? null;
      setVeiculo(v);
      if (v) {
        setKmTexto(String(v.km_atual));
        supabase.from('situacao_manutencao').select('*').eq('veiculo_id', v.id).order('nome').then(({ data: it }) => setItens((it ?? []) as ItemManut[]));
      }
    });
  }, [params]);

  const gestor = ehGestor(usuario);
  if (!veiculo) return <p className="pt-8 text-center text-neutral-500">Carregando…</p>;

  const alternar = (id: string) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const kmNum = kmTexto ? Number(kmTexto) : null;

  const foto = async (f: File) => {
    setAnexo({ previa: URL.createObjectURL(f), enviando: true });
    try {
      const caminho = await enviarAnexoManutencao(veiculo.id, f);
      setAnexo((a) => a && { ...a, caminho, enviando: false });
    } catch (e) {
      setAnexo(null);
      setErro((e as Error).message);
    }
  };

  const salvar = async () => {
    setErro('');
    if (!descricao.trim()) return setErro('Descreva o serviço feito.');
    if (anexo?.enviando) return setErro('Aguarde a foto terminar de enviar.');
    const valor = custo ? Number(custo.replace(/\./g, '').replace(',', '.')) : null;
    if (valor !== null && (Number.isNaN(valor) || valor < 0)) return setErro('Custo inválido. Use, por exemplo, 450,50.');
    setSalvando(true);
    const r = await chamar('registrar_servico', {
      p_veiculo_id: veiculo.id, p_itens: [...marcados], p_data: data, p_km: kmNum,
      p_descricao: descricao, p_oficina: oficina || null, p_custo: valor, p_anexo_url: anexo?.caminho ?? null,
    });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    setFeito((r as unknown as { status: 'validada' | 'pendente' }).status);
  };

  if (feito) {
    return (
      <div className="flex flex-col items-center gap-4 pt-10 text-center">
        <CheckCircle2 className="h-16 w-16 text-cs-verde-escuro" />
        <h1 className="text-2xl font-bold text-tinta">{feito === 'pendente' ? 'Enviada Para Validação' : 'Manutenção Registrada'}</h1>
        <p className="text-neutral-700">
          {feito === 'pendente'
            ? 'Um Supervisor ou o Gerente precisa validar. O plano e o KM só mudam depois da validação.'
            : marcados.size > 0 ? `${marcados.size} item(ns) do plano atualizado(s). Os próximos vencimentos já foram recalculados.` : 'Serviço salvo no histórico.'}
        </p>
        <button onClick={() => navegar('/manutencao')} className="mt-4 flex h-14 w-full items-center justify-center rounded-xl bg-marca text-lg font-semibold text-white">
          Ver Manutenção
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar('/manutencao')} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"><ArrowLeft className="h-6 w-6" /></button>
        <div>
          <h1 className="text-xl font-bold text-tinta">Registrar Manutenção</h1>
          <p className="text-sm text-neutral-500">{veiculo.placa} · KM atual {km(veiculo.km_atual)}</p>
          {!gestor && <p className="text-sm font-medium text-cs-azul">Será validada por um Supervisor ou o Gerente.</p>}
        </div>
      </div>

      <Cartao>
        <p className="mb-1 font-semibold text-tinta">O Que Foi Feito?</p>
        <p className="mb-3 text-sm text-neutral-500">Marque os itens do plano. Cada um volta a contar a partir desta data e KM.</p>
        <div className="flex flex-col gap-2">
          {itens.map((i) => {
            const on = marcados.has(i.id);
            return (
              <button key={i.id} onClick={() => alternar(i.id)} aria-pressed={on}
                className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left ${on ? 'border-marca bg-marca/5' : 'border-neutral-200'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 ${on ? 'border-marca bg-marca text-white' : 'border-neutral-400'}`}>
                  {on && <Check className="h-4 w-4" />}
                </span>
                <span className="flex-1">
                  <span className="block font-medium text-tinta">{i.nome}</span>
                  <span className="text-xs text-neutral-500">Última: {i.ultima_data ? dataBr(i.ultima_data) : 'sem registro'}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Cartao>

      <Cartao className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="data">Data</label>
            <input id="data" type="date" max={hoje()} className={campo} value={data} onChange={(e) => setData(e.target.value)} /></div>
          <div><label className={rotulo} htmlFor="kms">KM no Serviço</label>
            <input id="kms" inputMode="numeric" className={campo} value={kmTexto} onChange={(e) => setKmTexto(e.target.value.replace(/\D/g, ''))} /></div>
        </div>
        <div><label className={rotulo} htmlFor="desc">Descrição do Serviço</label>
          <textarea id="desc" rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Revisão de 40 mil km, troca de óleo 0W20 e filtro"
            className="w-full rounded-xl border-2 border-neutral-300 bg-white p-3 outline-none focus:border-marca" /></div>
        <div><label className={rotulo} htmlFor="ofi">Oficina (Opcional)</label>
          <input id="ofi" className={campo} value={oficina} onChange={(e) => setOficina(e.target.value)} /></div>
        <div><label className={rotulo} htmlFor="custo">Custo em R$ (Opcional)</label>
          <input id="custo" inputMode="decimal" className={campo} value={custo} onChange={(e) => setCusto(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="0,00" /></div>
        <div className="flex items-center gap-3">
          <input ref={arquivo} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) foto(f); e.target.value = ''; }} />
          {anexo && <img src={anexo.previa} alt="Nota do serviço" className="h-16 w-16 rounded-lg object-cover" />}
          <button onClick={() => arquivo.current?.click()}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-400 font-semibold text-neutral-700">
            {anexo?.enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            {anexo?.enviando ? 'Enviando…' : anexo ? 'Trocar Foto' : 'Foto da Nota (Opcional)'}
          </button>
        </div>
      </Cartao>

      {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
      <button disabled={salvando} onClick={salvar} className="flex h-14 items-center justify-center rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
        {salvando ? 'Salvando…' : gestor ? 'Salvar Manutenção' : 'Enviar Para Validação'}
      </button>
    </div>
  );
}
