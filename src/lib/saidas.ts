import { supabase, type Resposta } from './supabase';
import type { Perfil } from './auth';
import type { StatusViagem } from './formato';

export type Viagem = {
  id: string;
  numero: number;
  veiculo_id: string;
  motorista_id: string;
  criada_por_id: string;
  autorizador_id: string | null;
  autorizada_em: string | null;
  destino: string;
  motivo: string;
  previsao_retorno: string | null;
  status: StatusViagem;
  saida_em: string | null;
  chegada_em: string | null;
  km_inicial: number | null;
  km_final: number | null;
  km_rodado: number | null;
  conduzida_pelo_motorista: boolean;
  encerrada_em: string | null;
  motivo_encerramento: string | null;
  criada_em: string;
  placa: string;
  veiculo: string;
  motorista_nome: string;
  motorista_matricula: string;
  criada_por_nome: string;
  autorizador_nome: string | null;
  autorizacao_meio: 'proprio_aparelho' | 'aparelho_guardiao' | 'link_whatsapp' | null;
};

export type Pessoa = {
  id: string;
  matricula: string;
  nome: string;
  perfis: Perfil[];
  telefone: string | null;
  ativo: boolean;
  tem_pin: boolean;
  bloqueado: boolean;
};

export const meioAutorizacao: Record<NonNullable<Viagem['autorizacao_meio']>, string> = {
  proprio_aparelho: 'No Próprio Celular',
  aparelho_guardiao: 'PIN no Aparelho do Guardião',
  link_whatsapp: 'Link pelo WhatsApp',
};

export const ATIVAS: StatusViagem[] = ['aguardando_autorizacao', 'autorizada', 'em_transito'];

export async function carregarPessoas(): Promise<Pessoa[]> {
  const { data } = await supabase.rpc('listar_usuarios');
  return ((data ?? []) as Pessoa[]).filter((p) => p.ativo);
}

export const ehAutorizador = (p: Pessoa) => p.perfis.some((x) => x === 'gerente' || x === 'supervisor');

export function primeiroNome(nome: string) {
  return nome.split(' ')[0];
}

/** Telefone salvo como 5585999999999 → (85) 99999-9999 */
export function telefoneBonito(t: string | null) {
  if (!t) return '';
  const d = t.replace(/^55/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d;
}

export function linkWhatsApp(telefone: string | null, texto: string) {
  const base = telefone ? `https://wa.me/${telefone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(texto)}`;
}

export function textoPedido(v: Viagem, link: string, expiraHora: string) {
  return [
    `*Pedido de saída nº ${v.numero}* — ${v.veiculo} ${v.placa}`,
    `Motorista: ${v.motorista_nome} (${v.motorista_matricula})`,
    `Destino: ${v.destino}`,
    `Motivo: ${v.motivo}`,
    '',
    `Autorize aqui: ${link}`,
    `Válido até ${expiraHora}.`,
  ].join('\n');
}

/**
 * Cria o primeiro PIN de supervisor, gerente ou guardião sem trocar quem está logado
 * (usa a mesma função do login, mas descarta a sessão devolvida).
 */
export async function criarPinPrimeiroAcesso(matricula: string, pin: string): Promise<Resposta> {
  const { data, error } = await supabase.functions.invoke('auth-pin', {
    body: { acao: 'criar_pin', matricula, pin },
  });
  if (error) return { ok: false, erro: 'conexao', mensagem: 'Não foi possível falar com o servidor.' };
  const r = data as { ok: boolean; erro?: string; mensagem?: string };
  return r.ok ? { ok: true } : { ok: false, erro: r.erro ?? 'erro', mensagem: r.mensagem ?? 'Erro ao criar o PIN.' };
}
