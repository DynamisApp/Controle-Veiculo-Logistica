import { supabase } from './supabase';

export type StatusCaso = 'aberta' | 'em_apuracao' | 'encaminhada_desconto' | 'descontada' | 'abonada';
export type TipoCaso = 'avaria' | 'multa';

export const statusCaso: Record<StatusCaso, { rotulo: string; cor: string }> = {
  aberta: { rotulo: 'Aberta', cor: 'bg-cs-laranja/25 text-[#8a3d00]' },
  em_apuracao: { rotulo: 'Em Apuração', cor: 'bg-cs-amarelo/40 text-[#6b5200]' },
  encaminhada_desconto: { rotulo: 'Encaminhada Para Desconto', cor: 'bg-cs-azul text-white' },
  descontada: { rotulo: 'Descontada', cor: 'bg-neutral-200 text-neutral-700' },
  abonada: { rotulo: 'Abonada', cor: 'bg-cs-verde/25 text-cs-verde-escuro' },
};
export const encerrado = (s: StatusCaso) => s === 'descontada' || s === 'abonada';

type Base = {
  id: string; numero: number; veiculo_id: string; placa: string; veiculo: string; status: StatusCaso;
  motorista_id: string | null; motorista_nome: string | null; motorista_matricula: string | null;
  viagem_id: string | null; viagem_numero: number | null; destino: string | null;
  valor_desconto: number | null; parcelas: number | null; empresa: string | null; centro_custo: string | null; projeto: string | null;
  justificativa: string | null; decidido_por_nome: string | null; decidido_em: string | null; criado_em: string;
};
export type Avaria = Base & {
  origem: 'devolucao' | 'nao_informada'; descricao: string; oficina: string | null; valor_orcamento: number | null;
  apontada_em_checklist_id: string; saida_em: string | null; chegada_em: string | null;
};
export type Multa = Base & {
  data_infracao: string; auto_infracao: string | null; infracao: string; local_infracao: string | null; orgao: string | null;
  valor_multa: number | null; anexo_url: string | null; condutor_origem: 'saida' | 'manual' | 'nao_identificado';
  registrado_por_nome: string | null;
};

export type DescontoPadrao = { empresa: string; cnpj: string; centro_custo: string; projeto: string; cidade: string };
export type DadosFormulario = { titulo: string; revisao: string; data_inicio: string; data_revisao: string };
export type CabecalhoMcv = { local: string; cliente: string; area: string };

export async function lerConfig<T>(chave: string, padrao: T): Promise<T> {
  const { data } = await supabase.from('configuracoes').select('valor').eq('chave', chave).maybeSingle();
  return { ...padrao, ...((data?.valor as T) ?? {}) };
}

export const real = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const dataCurta = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR') : '—';

/** Converte "1.234,56" ou "1234.56" em número. */
export function lerValor(t: string): number | null {
  const s = t.trim();
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : NaN;
}

export { porExtenso } from './extenso';
