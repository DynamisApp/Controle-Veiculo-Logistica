import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Cartao } from '../components/Layout';
import { km, prazo, situacaoManutencao, type SituacaoManutencao } from '../lib/formato';

type Item = {
  id: string;
  placa: string;
  nome: string;
  descricao: string | null;
  intervalo_km: number | null;
  intervalo_meses: number | null;
  ultima_km: number | null;
  ultima_data: string | null;
  proximo_km: number | null;
  proxima_data: string | null;
  faltam_km: number | null;
  faltam_dias: number | null;
  situacao: SituacaoManutencao;
};

const ordem: Record<SituacaoManutencao, number> = { vencido: 0, atencao: 1, sem_registro: 2, ok: 3 };

const dataBr = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');

export function Manutencao() {
  const [itens, setItens] = useState<Item[]>([]);

  useEffect(() => {
    supabase
      .from('situacao_manutencao')
      .select('*')
      .then(({ data }) => {
        const lista = (data ?? []) as Item[];
        lista.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.faltam_km ?? 1e9) - (b.faltam_km ?? 1e9));
        setItens(lista);
      });
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <h1 className="pt-2 text-2xl font-bold text-tinta">Manutenção</h1>
      {itens.map((i) => {
        const s = situacaoManutencao[i.situacao];
        const intervalo = [i.intervalo_km && km(i.intervalo_km), i.intervalo_meses && `${i.intervalo_meses} meses`]
          .filter(Boolean).join(' ou ');
        return (
          <Cartao key={i.id}>
            <div className="flex items-start gap-3">
              <span className={`mt-1.5 h-4 w-4 shrink-0 rounded-full ${s.ponto}`} />
              <div className="flex-1">
                <p className="font-semibold text-tinta">{i.nome}</p>
                {i.descricao && <p className="text-sm text-neutral-500">{i.descricao}</p>}
                <p className={`mt-1 font-medium ${s.cor}`}>
                  {i.situacao === 'sem_registro' ? s.rotulo : `${s.rotulo} · ${prazo(i.faltam_km, i.faltam_dias)}`}
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-neutral-500">Intervalo</dt><dd>{intervalo}</dd>
                  <dt className="text-neutral-500">Última vez</dt>
                  <dd>{i.ultima_data ? `${dataBr(i.ultima_data)}, ${km(i.ultima_km)}` : '—'}</dd>
                  <dt className="text-neutral-500">Próxima</dt>
                  <dd>{[i.proximo_km && km(i.proximo_km), i.proxima_data && dataBr(i.proxima_data)].filter(Boolean).join(' ou ') || '—'}</dd>
                </dl>
              </div>
            </div>
          </Cartao>
        );
      })}
      <p className="text-center text-sm text-neutral-500">Registrar manutenção e editar intervalos chega na Etapa 5.</p>
    </div>
  );
}
