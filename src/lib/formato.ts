export type StatusViagem =
  | 'aguardando_autorizacao'
  | 'autorizada'
  | 'em_transito'
  | 'concluida'
  | 'recusada'
  | 'cancelada';

export const statusViagem: Record<StatusViagem, { rotulo: string; cor: string }> = {
  aguardando_autorizacao: { rotulo: 'Aguardando autorização', cor: 'bg-purple-100 text-purple-800' },
  autorizada: { rotulo: 'Autorizada', cor: 'bg-blue-100 text-blue-800' },
  em_transito: { rotulo: 'Em trânsito', cor: 'bg-orange-100 text-orange-800' },
  concluida: { rotulo: 'Concluída', cor: 'bg-slate-200 text-slate-700' },
  recusada: { rotulo: 'Recusada', cor: 'bg-red-100 text-red-800' },
  cancelada: { rotulo: 'Cancelada', cor: 'bg-red-100 text-red-800' },
};

export type SituacaoManutencao = 'ok' | 'atencao' | 'vencido' | 'sem_registro';

export const situacaoManutencao: Record<SituacaoManutencao, { rotulo: string; cor: string; ponto: string }> = {
  ok: { rotulo: 'Em dia', cor: 'text-green-800', ponto: 'bg-green-500' },
  atencao: { rotulo: 'Próximo do vencimento', cor: 'text-amber-800', ponto: 'bg-amber-400' },
  vencido: { rotulo: 'Vencido', cor: 'text-red-800', ponto: 'bg-red-600' },
  sem_registro: { rotulo: 'Sem registro da última vez', cor: 'text-slate-600', ponto: 'bg-slate-400' },
};

export const km = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('pt-BR')} km`);

export function dataHora(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function haQuanto(iso: string | null | undefined) {
  if (!iso) return 'nunca';
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  return `há ${dias} dias`;
}

export function prazo(faltamKm: number | null, faltamDias: number | null) {
  const partes: string[] = [];
  if (faltamKm != null) partes.push(faltamKm >= 0 ? `faltam ${km(faltamKm)}` : `passou ${km(-faltamKm)}`);
  if (faltamDias != null) partes.push(faltamDias >= 0 ? `${faltamDias} dias` : `atrasado ${-faltamDias} dias`);
  return partes.join(' ou ');
}
