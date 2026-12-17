import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configurado = Boolean(url && key);

export const supabase = createClient(url ?? 'http://localhost', key ?? 'sem-chave', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cvl-sessao' },
});

/** Resposta padrão das funções do banco */
export type Resposta<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; erro: string; mensagem: string };

/** Chama uma função do banco e traduz erros para mensagens simples */
export async function chamar<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, erro: 'erro', mensagem: error.message } as Resposta<T>;
  return data as Resposta<T>;
}

export function dispositivo() {
  return navigator.userAgent.slice(0, 200);
}
