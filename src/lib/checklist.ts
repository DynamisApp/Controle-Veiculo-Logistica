import { supabase, chamar, type Resposta } from './supabase';
import { criarPinPrimeiroAcesso } from './saidas';

export type TipoChecklist = 'retirada' | 'devolucao';
export type Grupo = 'limpeza' | 'organizacao' | 'condicoes';

export type ItemModelo = {
  id: string;
  grupo: Grupo;
  descricao: string;
  aplica_a: 'retirada' | 'devolucao' | 'ambos';
  exige_foto_se_problema: boolean;
  ordem: number;
};

export type RespostaItem = {
  item_id: string;
  resultado: 'ok' | 'problema';
  observacao?: string;
  foto_url?: string;
};

export const nomeGrupo: Record<Grupo, string> = {
  limpeza: 'Limpeza',
  organizacao: 'Organização e Documentos',
  condicoes: 'Condições Visuais',
};

export const COMBUSTIVEL = ['reserva', '1/4', '1/2', '3/4', 'cheio'] as const;
export type Combustivel = (typeof COMBUSTIVEL)[number];
export const nomeCombustivel: Record<Combustivel, string> = {
  reserva: 'Reserva', '1/4': '1/4', '1/2': '1/2', '3/4': '3/4', cheio: 'Cheio',
};

export async function carregarItens(tipo: TipoChecklist): Promise<ItemModelo[]> {
  const { data } = await supabase
    .from('checklist_modelo')
    .select('id, grupo, descricao, aplica_a, exige_foto_se_problema, ordem')
    .eq('ativo', true)
    .in('aplica_a', [tipo, 'ambos'])
    .order('ordem');
  return (data ?? []) as ItemModelo[];
}

/** Reduz a foto no próprio celular (lado maior 1280 px, JPEG) antes de enviar */
export async function comprimir(arquivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Falha ao preparar a foto'))), 'image/jpeg', 0.72),
  );
}

/** Envia a foto para a pasta privada "fotos" e devolve o caminho salvo */
export async function enviarFoto(viagemId: string, tipo: TipoChecklist, itemId: string, arquivo: File) {
  const blob = await comprimir(arquivo);
  const caminho = `viagens/${viagemId}/${tipo}-${itemId}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw new Error('Não foi possível enviar a foto: ' + error.message);
  return caminho;
}

export async function linkFoto(caminho: string) {
  const { data } = await supabase.storage.from('fotos').createSignedUrl(caminho, 60 * 60);
  return data?.signedUrl ?? null;
}

/**
 * Primeiro PIN do motorista na hora da assinatura.
 * Motorista sem acesso ao app: cria pelo banco, no aparelho de quem está logado.
 * Motorista que também é guardião ou supervisor: cria pela função de login (sem trocar o usuário logado).
 */
export async function criarPinMotorista(matricula: string, pin: string): Promise<Resposta> {
  const r = await chamar('definir_pin_inicial', { p_matricula: matricula, p_pin: pin });
  if (r.ok) return r;
  if (/primeiro acesso/i.test(r.mensagem)) return criarPinPrimeiroAcesso(matricula, pin);
  return r;
}

export async function enviarAnexoManutencao(veiculoId: string, arquivo: File) {
  const blob = await comprimir(arquivo);
  const caminho = `manutencao/${veiculoId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw new Error('Não foi possível enviar a foto: ' + error.message);
  return caminho;
}

export async function enviarAnexo(pasta: string, arquivo: File) {
  const blob = await comprimir(arquivo);
  const caminho = `${pasta}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw new Error('Não foi possível enviar a foto: ' + error.message);
  return caminho;
}
