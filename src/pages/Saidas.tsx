import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, FileSpreadsheet, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { dataHora, statusViagem } from '../lib/formato';
import { ATIVAS, type Viagem } from '../lib/saidas';

type Aba = 'ativas' | 'encerradas';

export function Saidas() {
  const [aba, setAba] = useState<Aba>('ativas');
  const [lista, setLista] = useState<Viagem[]>([]);

  useEffect(() => {
    let q = supabase.from('viagens_detalhe').select('*').order('criada_em', { ascending: false }).limit(50);
    q = aba === 'ativas' ? q.in('status', ATIVAS) : q.not('status', 'in', `(${ATIVAS.join(',')})`);
    q.then(({ data }) => setLista((data ?? []) as Viagem[]));
  }, [aba]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between pt-2">
        <h1 className="text-2xl font-bold text-tinta">Saídas</h1>
        <Link to="/nova-saida" className="flex items-center gap-1 rounded-full bg-marca px-4 py-2 font-semibold text-white">
          <Plus className="h-5 w-5" /> Nova
        </Link>
      </div>
      <Link to="/relatorio" className="flex items-center gap-2 text-sm font-semibold text-tinta underline">
        <FileSpreadsheet className="h-4 w-4" /> Mapa de Controle de Veículo (GC-F01-MCV)
      </Link>
      <div className="grid grid-cols-2 rounded-xl bg-neutral-200 p-1">
        {(['ativas', 'encerradas'] as Aba[]).map((a) => (
          <button
            key={a} onClick={() => setAba(a)}
            className={`rounded-lg py-2 font-medium ${aba === a ? 'bg-white text-tinta shadow-sm' : 'text-neutral-600'}`}
          >
            {a === 'ativas' ? 'Ativas' : 'Encerradas'}
          </button>
        ))}
      </div>
      {lista.length === 0 && <p className="py-8 text-center text-neutral-500">Nenhuma saída aqui.</p>}
      {lista.map((v) => {
        const st = statusViagem[v.status];
        return (
          <Link key={v.id} to={`/saida/${v.id}`} className="flex items-center gap-3 rounded-xl bg-white p-4 shadow-sm active:bg-neutral-50">
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-tinta">Nº {v.numero}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cor}`}>{st.rotulo}</span>
              </div>
              <p className="text-neutral-700">{v.motorista_nome} → {v.destino}</p>
              <p className="text-sm text-neutral-500">{v.placa} · {dataHora(v.criada_em)}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-neutral-400" />
          </Link>
        );
      })}
    </div>
  );
}
