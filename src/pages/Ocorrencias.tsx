import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, FileSpreadsheet, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Cartao } from '../components/Layout';
import { dataCurta, encerrado, real, statusCaso, type Avaria, type Multa } from '../lib/casos';

export function Ocorrencias() {
  const [params, setParams] = useSearchParams();
  const tipo = params.get('tipo') === 'multas' ? 'multas' : 'avarias';
  const filtro = params.get('ver') === 'encerradas' ? 'encerradas' : 'abertas';
  const [avarias, setAvarias] = useState<Avaria[]>([]);
  const [multas, setMultas] = useState<Multa[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from('ocorrencias_detalhe').select('*').order('criado_em', { ascending: false }).limit(200),
      supabase.from('multas_detalhe').select('*').order('data_infracao', { ascending: false }).limit(200),
    ]).then(([a, m]) => {
      setAvarias((a.data ?? []) as Avaria[]);
      setMultas((m.data ?? []) as Multa[]);
      setCarregando(false);
    });
  }, []);

  const mudar = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }); };
  const filtrar = <T extends { status: Avaria['status'] }>(l: T[]) => l.filter((x) => (filtro === 'abertas') !== encerrado(x.status));
  const listaA = filtrar(avarias), listaM = filtrar(multas);
  const abertasA = avarias.filter((x) => !encerrado(x.status)).length;
  const abertasM = multas.filter((x) => !encerrado(x.status)).length;

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center justify-between pt-2">
        <h1 className="text-2xl font-bold text-tinta">Ocorrências</h1>
        <Link to="/relatorio" className="flex items-center gap-1 rounded-lg border-2 border-marca px-3 py-1.5 text-sm font-semibold">
          <FileSpreadsheet className="h-4 w-4" /> Mapa GC-F01-MCV
        </Link>
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-white p-1 shadow-sm" role="tablist">
        {([['avarias', `Avarias${abertasA ? ` (${abertasA})` : ''}`], ['multas', `Multas${abertasM ? ` (${abertasM})` : ''}`]] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tipo === k} onClick={() => mudar('tipo', k)}
            className={`rounded-lg py-2 font-semibold ${tipo === k ? 'bg-marca text-white' : 'text-neutral-600'}`}>{t}</button>
        ))}
      </div>
      <div className="flex gap-2">
        {([['abertas', 'Em Andamento'], ['encerradas', 'Encerradas']] as const).map(([k, t]) => (
          <button key={k} onClick={() => mudar('ver', k)}
            className={`rounded-full border-2 px-4 py-1 text-sm font-semibold ${filtro === k ? 'border-marca bg-marca text-white' : 'border-neutral-300 bg-white text-neutral-600'}`}>{t}</button>
        ))}
      </div>

      {tipo === 'multas' && (
        <Link to="/multas/nova" className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white active:bg-neutral-800">
          <Plus className="h-6 w-6" /> Registrar Multa
        </Link>
      )}

      {carregando && <p className="py-6 text-center text-neutral-500">Carregando…</p>}

      {!carregando && tipo === 'avarias' && (listaA.length === 0
        ? <p className="py-6 text-center text-neutral-500">{filtro === 'abertas' ? 'Nenhuma avaria em andamento.' : 'Nenhuma avaria encerrada.'}</p>
        : listaA.map((o) => (
          <Link key={o.id} to={`/caso/avaria/${o.id}`}>
            <Cartao className="flex items-center gap-3">
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-tinta">Avaria Nº {o.numero} · {o.placa}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${statusCaso[o.status].cor}`}>{statusCaso[o.status].rotulo}</span>
                </div>
                <p className="text-sm text-neutral-700">{o.descricao}</p>
                <p className="text-xs text-neutral-500">
                  {o.motorista_nome} · Saída Nº {o.viagem_numero} · {dataCurta(o.criado_em)}
                  {o.valor_desconto ? ` · ${real(o.valor_desconto)}` : ''}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
            </Cartao>
          </Link>
        )))}

      {!carregando && tipo === 'multas' && (listaM.length === 0
        ? <p className="py-6 text-center text-neutral-500">{filtro === 'abertas' ? 'Nenhuma multa em andamento.' : 'Nenhuma multa encerrada.'}</p>
        : listaM.map((m) => (
          <Link key={m.id} to={`/caso/multa/${m.id}`}>
            <Cartao className="flex items-center gap-3">
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-tinta">Multa Nº {m.numero} · {m.placa}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${statusCaso[m.status].cor}`}>{statusCaso[m.status].rotulo}</span>
                </div>
                <p className="text-sm text-neutral-700">{m.infracao}</p>
                <p className="text-xs text-neutral-500">
                  {dataCurta(m.data_infracao)} · {m.motorista_nome ?? 'Condutor não identificado'}{m.valor_multa ? ` · ${real(m.valor_multa)}` : ''}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
            </Cartao>
          </Link>
        )))}
    </div>
  );
}
