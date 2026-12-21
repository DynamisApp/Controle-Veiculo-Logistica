import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ehGestor, useAuth } from '../lib/auth';
import { dataCurta, lerConfig, type CabecalhoMcv, type DadosFormulario } from '../lib/casos';
import type { Viagem } from '../lib/saidas';
import { campo, rotulo } from '../components/Folha';
import './relatorio.css';

type Linha = { nome: string; data: string; kmIni: number | null; kmFim: number | null; trecho: string; saida: string; chegada: string; obs: string };
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
const isoDia = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PADRAO_MCV: DadosFormulario = { titulo: 'MAPA DE CONTROLE DE VEÍCULO', revisao: '01', data_inicio: '2023-04-17', data_revisao: '2025-06-06' };

export function Relatorio() {
  const navegar = useNavigate();
  const { usuario } = useAuth();
  const hoje = new Date();
  const [de, setDe] = useState(isoDia(new Date(hoje.getFullYear(), hoje.getMonth(), 1)));
  const [ate, setAte] = useState(isoDia(hoje));
  const [veiculos, setVeiculos] = useState<{ id: string; placa: string; marca: string; modelo: string; ano_fabricacao?: number; ano_modelo?: number }[]>([]);
  const [veiculoId, setVeiculoId] = useState('');
  const [cab, setCab] = useState<CabecalhoMcv>({ local: '', cliente: '', area: 'Logística Corporativa' });
  const [form, setForm] = useState<DadosFormulario>(PADRAO_MCV);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    supabase.from('veiculos').select('*').neq('status', 'inativo').order('placa').then(({ data }) => {
      setVeiculos(data ?? []);
      if (data?.[0]) setVeiculoId(data[0].id);
    });
    lerConfig<CabecalhoMcv>('mcv_cabecalho', { local: '', cliente: '', area: 'Logística Corporativa' }).then(setCab);
    lerConfig<Record<string, DadosFormulario>>('formularios', {}).then((f) => setForm(f['GC-F01-MCV'] ?? PADRAO_MCV));
  }, []);

  useEffect(() => {
    if (!veiculoId || !de || !ate) return;
    setLinhas(null);
    (async () => {
      const inicio = new Date(de + 'T00:00:00').toISOString(), fim = new Date(ate + 'T23:59:59').toISOString();
      const { data } = await supabase.from('viagens_detalhe').select('*').eq('veiculo_id', veiculoId)
        .not('saida_em', 'is', null).gte('saida_em', inicio).lte('saida_em', fim).order('saida_em');
      const vs = (data ?? []) as Viagem[];
      const ids = vs.map((v) => v.id);
      const [ck, oc] = ids.length ? await Promise.all([
        supabase.from('checklists').select('viagem_id, tipo, observacoes, tem_problema').in('viagem_id', ids),
        supabase.from('ocorrencias_avaria').select('viagem_id, numero').in('viagem_id', ids),
      ]) : [{ data: [] }, { data: [] }];
      setLinhas(vs.map((v) => {
        const obs: string[] = [`Saída Nº ${v.numero}`];
        if (v.motivo) obs.push(v.motivo);
        if (v.conduzida_pelo_motorista) obs.push('Conduzida pelo próprio motorista');
        if (v.status === 'em_transito') obs.push('Em trânsito');
        (ck.data ?? []).filter((c) => c.viagem_id === v.id && c.observacoes).forEach((c) => obs.push(`${c.tipo === 'retirada' ? 'Retirada' : 'Devolução'}: ${c.observacoes}`));
        (oc.data ?? []).filter((o) => o.viagem_id === v.id).forEach((o) => obs.push(`Avaria Nº ${o.numero}`));
        return {
          nome: v.motorista_nome, data: dataCurta(v.saida_em), kmIni: v.km_inicial, kmFim: v.km_final,
          trecho: v.destino, saida: hora(v.saida_em), chegada: hora(v.chegada_em), obs: obs.join(' · '),
        };
      }));
    })();
  }, [veiculoId, de, ate]);

  const veiculo = veiculos.find((v) => v.id === veiculoId);
  const modelo = veiculo ? `${veiculo.marca} ${veiculo.modelo}${veiculo.ano_fabricacao ? ` ${veiculo.ano_fabricacao}/${veiculo.ano_modelo ?? ''}` : ''}` : '';
  const kmTotal = useMemo(() => (linhas ?? []).reduce((t, l) => t + (l.kmIni != null && l.kmFim != null ? l.kmFim - l.kmIni : 0), 0), [linhas]);

  const salvarCab = async () => {
    if (!ehGestor(usuario)) return;
    await supabase.from('configuracoes').update({ valor: cab }).eq('chave', 'mcv_cabecalho');
  };

  const baixarExcel = async () => {
    if (!linhas || !veiculo) return;
    setGerando(true); setErro('');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await (await fetch('/modelos/GC-F01-MCV.xlsx')).arrayBuffer());
      const ws = wb.worksheets[0];
      ws.getCell('B6').value = cab.local; ws.getCell('B7').value = cab.cliente; ws.getCell('B8').value = cab.area;
      ws.getCell('G8').value = veiculo.placa; ws.getCell('I8').value = modelo;
      ws.getCell('I2').value = form.revisao; ws.getCell('I3').value = dataCurta(form.data_inicio); ws.getCell('I4').value = dataCurta(form.data_revisao);
      const PRIMEIRA = 13, ULTIMA = 31, cabem = ULTIMA - PRIMEIRA + 1;
      if (linhas.length > cabem) {
        const extra = linhas.length - cabem;
        ws.duplicateRow(ULTIMA, extra, true);
        for (let i = 1; i <= extra; i++) ws.mergeCells(`A${ULTIMA + i}:B${ULTIMA + i}`);
      }
      linhas.forEach((l, i) => {
        const r = PRIMEIRA + i;
        ws.getCell(`A${r}`).value = l.nome;
        ws.getCell(`C${r}`).value = l.data;
        for (const [c, v] of [['D', l.kmIni], ['E', l.kmFim]] as const) { ws.getCell(`${c}${r}`).value = v ?? ''; ws.getCell(`${c}${r}`).numFmt = '#,##0'; }
        ws.getCell(`F${r}`).value = l.trecho;
        ws.getCell(`G${r}`).value = l.saida; ws.getCell(`H${r}`).value = l.chegada;
        ws.getCell(`I${r}`).value = l.obs;
        ws.getCell(`I${r}`).alignment = { wrapText: true, vertical: 'middle' };
        ws.getCell(`I${r}`).font = { ...(ws.getCell(`I${r}`).font ?? {}), size: 9 };
        const linhasTexto = Math.max(Math.ceil(l.obs.length / 50), Math.ceil(l.trecho.length / 55), 1);
        ws.getRow(r).height = Math.max(28.8, 12.5 * linhasTexto + 5);
        ws.getCell(`F${r}`).alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
      });
      ws.pageSetup.printArea = `A1:I${Math.max(ULTIMA, PRIMEIRA + linhas.length - 1)}`;
      const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `GC-F01-MCV ${veiculo.placa} ${de} a ${ate}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      setErro('Não foi possível gerar o Excel: ' + (e as Error).message);
    }
    setGerando(false);
  };

  return (
    <div className="mcv-pagina">
      <style>{'@page { size: A4 landscape; margin: 8mm; }'}</style>
      <div className="mcv-controles flex flex-col gap-3 pb-3">
        <div className="flex items-center gap-2 pt-2">
          <button onClick={() => navegar(-1)} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"><ArrowLeft className="h-6 w-6" /></button>
          <div>
            <h1 className="text-xl font-bold text-tinta">Mapa de Controle de Veículo</h1>
            <p className="text-sm text-neutral-500">Formulário GC-F01-MCV</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="de">De</label><input id="de" type="date" className={campo} value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div><label className={rotulo} htmlFor="ate">Até</label><input id="ate" type="date" className={campo} value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        </div>
        {veiculos.length > 1 && (
          <select className={campo} value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} aria-label="Veículo">
            {veiculos.map((v) => <option key={v.id} value={v.id}>{v.placa}</option>)}
          </select>
        )}
        <details className="rounded-xl bg-white p-3 shadow-sm">
          <summary className="font-semibold text-tinta">Cabeçalho (Local, Cliente, Área)</summary>
          <div className="mt-3 flex flex-col gap-2">
            {(['local', 'cliente', 'area'] as const).map((k) => (
              <div key={k}><label className={rotulo} htmlFor={k}>{{ local: 'Local', cliente: 'Cliente', area: 'Área' }[k]}</label>
                <input id={k} className={campo} value={cab[k]} disabled={!ehGestor(usuario)} onBlur={salvarCab}
                  onChange={(e) => setCab({ ...cab, [k]: e.target.value })} /></div>
            ))}
            <p className="text-xs text-neutral-500">{ehGestor(usuario) ? 'Fica salvo para os próximos relatórios.' : 'Somente Supervisor ou Gerente altera o cabeçalho.'}</p>
          </div>
        </details>
        <div className="grid grid-cols-2 gap-2">
          <button disabled={!linhas || gerando} onClick={baixarExcel}
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-cs-verde-escuro font-semibold text-white disabled:opacity-50">
            {gerando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />} Baixar Excel
          </button>
          <button disabled={!linhas} onClick={() => window.print()}
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca font-semibold text-white disabled:opacity-50">
            <Printer className="h-5 w-5" /> Imprimir ou PDF
          </button>
        </div>
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        {linhas && <p className="text-sm text-neutral-600">{linhas.length} saída(s) no período{kmTotal ? ` · ${kmTotal.toLocaleString('pt-BR')} km rodados com KM informado` : ''}.</p>}
      </div>

      <div className="mcv-rolagem">
        <article className="mcv-folha">
          <table className="mcv-tab">
            <colgroup>
              <col style={{ width: '17%' }} /><col style={{ width: '8%' }} /><col style={{ width: '8%' }} /><col style={{ width: '8%' }} />
              <col style={{ width: '20%' }} /><col style={{ width: '7%' }} /><col style={{ width: '7%' }} /><col style={{ width: '25%' }} />
            </colgroup>
            <tbody>
              <tr>
                <td rowSpan={4} className="logo"><img src="/logo-cosampa-preto.png" alt="Grupo Cosampa" /></td>
                <td rowSpan={4} colSpan={5} className="titulo">{form.titulo}</td>
                <td className="rot">Código</td><td className="val">GC-F01-MCV</td>
              </tr>
              <tr><td className="rot">Revisão</td><td className="val">{form.revisao}</td></tr>
              <tr><td className="rot">Data Início</td><td className="val">{dataCurta(form.data_inicio)}</td></tr>
              <tr><td className="rot">Data Revisão</td><td className="val">{dataCurta(form.data_revisao)}</td></tr>
              <tr className="esp"><td colSpan={8} /></tr>
              <tr><td className="rot-b">LOCAL</td><td colSpan={7}>{cab.local}</td></tr>
              <tr><td className="rot-b">CLIENTE</td><td colSpan={7}>{cab.cliente}</td></tr>
              <tr>
                <td className="rot-b">ÁREA:</td><td colSpan={3}>{cab.area}</td>
                <td className="rot-b">PLACA VEÍCULO</td><td>{veiculo?.placa}</td><td className="rot-b">MODELO:</td><td>{modelo}</td>
              </tr>
              <tr className="esp"><td colSpan={8} /></tr>
              <tr className="hd">
                <td>NOME DO USUÁRIO</td><td>DATA</td><td>QUILÔMETRO INICIAL</td><td>QUILÔMETRO FINAL</td>
                <td>TRECHO</td><td>HORA SAÍDA</td><td>HORA CHEGADA</td><td>OBSERVAÇÃO</td>
              </tr>
              {(linhas ?? []).map((l, i) => (
                <tr key={i} className="dado">
                  <td>{l.nome}</td><td>{l.data}</td><td>{l.kmIni?.toLocaleString('pt-BR') ?? ''}</td><td>{l.kmFim?.toLocaleString('pt-BR') ?? ''}</td>
                  <td>{l.trecho}</td><td>{l.saida}</td><td>{l.chegada}</td><td className="obs">{l.obs}</td>
                </tr>
              ))}
              {Array.from({ length: Math.max(0, 19 - (linhas?.length ?? 0)) }).map((_, i) => (
                <tr key={`v${i}`} className="dado"><td /><td /><td /><td /><td /><td /><td /><td /></tr>
              ))}
            </tbody>
          </table>
          {!linhas && <p className="mt-4 text-center text-neutral-500">Carregando…</p>}
        </article>
      </div>
    </div>
  );
}
