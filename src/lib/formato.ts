export type StatusViagem =
  | 'aguardando_autorizacao'
  | 'autorizada'
  | 'em_transito'
  | 'concluida'
  | 'recusada'
  | 'cancelada';

export const statusViagem: Record<StatusViagem, { rotulo: string; cor: string }> = {
  aguardando_autorizacao: { rotulo: 'Aguardando Autorização', cor: 'bg-cs-laranja/25 text-tinta' },
  autorizada: { rotulo: 'Autorizada', cor: 'bg-cs-azul text-white' },
  em_transito: { rotulo: 'Em Trânsito', cor: 'bg-cs-turquesa text-white' },
  concluida: { rotulo: 'Concluída', cor: 'bg-neutral-200 text-neutral-700' },
  recusada: { rotulo: 'Recusada', cor: 'bg-cs-vermelho/20 text-red-800' },
  cancelada: { rotulo: 'Cancelada', cor: 'bg-cs-vermelho/20 text-red-800' },
};

export type SituacaoManutencao = 'ok' | 'atencao' | 'vencido' | 'sem_registro';

export const situacaoManutencao: Record<SituacaoManutencao, { rotulo: string; cor: string; ponto: string }> = {
  ok: { rotulo: 'Em Dia', cor: 'text-cs-verde-escuro', ponto: 'bg-cs-verde' },
  atencao: { rotulo: 'Próximo do Vencimento', cor: 'text-[#8a5a00]', ponto: 'bg-cs-amarelo' },
  vencido: { rotulo: 'Vencido', cor: 'text-red-700', ponto: 'bg-cs-vermelho' },
  sem_registro: { rotulo: 'Sem Registro da Última Vez', cor: 'text-neutral-600', ponto: 'bg-cs-cinza' },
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
