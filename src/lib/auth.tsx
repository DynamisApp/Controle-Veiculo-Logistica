import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Perfil = 'gerente' | 'supervisor' | 'guardiao' | 'motorista' | 'administrador';

export type Usuario = {
  id: string;
  matricula: string;
  nome: string;
  perfis: Perfil[];
};

type RespostaLogin =
  | { ok: true; session: { access_token: string; refresh_token: string } }
  | { ok: false; erro: string; mensagem: string };

type Ctx = {
  carregando: boolean;
  usuario: Usuario | null;
  entrar: (matricula: string, pin: string) => Promise<RespostaLogin>;
  criarPin: (matricula: string, pin: string) => Promise<RespostaLogin>;
  sair: () => Promise<void>;
};

const AuthContext = createContext<Ctx | null>(null);

async function chamarLogin(acao: 'login' | 'criar_pin', matricula: string, pin: string): Promise<RespostaLogin> {
  const { data, error } = await supabase.functions.invoke('auth-pin', { body: { acao, matricula, pin } });
  if (error) {
    return { ok: false, erro: 'conexao', mensagem: 'Não foi possível falar com o servidor. Verifique a internet.' };
  }
  const r = data as RespostaLogin;
  if (r.ok) await supabase.auth.setSession(r.session);
  return r;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setCarregando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setUsuario(null);
      return;
    }
    setCarregando(true);
    supabase
      .from('usuarios')
      .select('id, matricula, nome, perfis')
      .eq('auth_id', session.user.id)
      .eq('ativo', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) {
          supabase.auth.signOut();
          setUsuario(null);
        } else {
          setUsuario(data as Usuario);
        }
        setCarregando(false);
      });
  }, [session?.user.id]);

  const valor: Ctx = {
    carregando,
    usuario,
    entrar: (m, p) => chamarLogin('login', m, p),
    criarPin: (m, p) => chamarLogin('criar_pin', m, p),
    sair: async () => {
      await supabase.auth.signOut();
      setUsuario(null);
    },
  };

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

export const nomePerfil: Record<Perfil, string> = {
  gerente: 'Gerente',
  supervisor: 'Supervisor',
  guardiao: 'Guardião da Chave',
  motorista: 'Motorista',
  administrador: 'Administrador',
};

/** Pode cadastrar usuários e editar os itens do checklist. */
export function ehAdministrador(u: Usuario | null) {
  return !!u && u.perfis.some((p) => p === 'gerente' || p === 'supervisor' || p === 'administrador');
}

export function ehGestor(u: Usuario | null) {
  return !!u && u.perfis.some((p) => p === 'gerente' || p === 'supervisor');
}

export function ehGerente(u: Usuario | null) {
  return !!u && u.perfis.includes('gerente');
}
