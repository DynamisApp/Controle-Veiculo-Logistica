// Controle Veiculo Logistica — login por matrícula + PIN
// Confere o PIN no banco (com bloqueio após 5 erros) e devolve uma sessão do Supabase.
// Publicar com "Verify JWT" DESLIGADO: quem chama ainda não está logado.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const responder = (corpo: unknown) =>
  new Response(JSON.stringify(corpo), { headers: { ...cors, 'Content-Type': 'application/json' } });

const falha = (mensagem: string, erro = 'erro') => responder({ ok: false, erro, mensagem });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { acao, matricula, pin } = await req.json();
    if (typeof matricula !== 'string' || !/^\d{4,6}$/.test(matricula) ||
        typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
      return falha('Matrícula ou PIN em formato inválido.', 'formato');
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const chaveServico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const chavePublica = Deno.env.get('SUPABASE_ANON_KEY') ?? chaveServico;
    const admin = createClient(url, chaveServico, { auth: { persistSession: false, autoRefreshToken: false } });

    if (acao === 'criar_pin') {
      const { data, error } = await admin.rpc('auth_criar_pin', { p_matricula: matricula, p_pin: pin });
      if (error) return falha(error.message);
      if (!data.ok) return responder(data);
    } else if (acao !== 'login') {
      return falha('Ação inválida.');
    }

    const { data: r, error } = await admin.rpc('auth_verificar_login', { p_matricula: matricula, p_pin: pin });
    if (error) return falha(error.message);
    if (!r.ok) return responder(r);

    // Senha interna descartável: trocada a cada login, nunca sai do servidor
    const senha = crypto.randomUUID() + crypto.randomUUID();
    const email = `${r.usuario_id}@cvl.local`;
    let authId: string | null = r.auth_id;

    if (!authId) {
      const { data: novo, error: e } = await admin.auth.admin.createUser({
        email, password: senha, email_confirm: true, user_metadata: { nome: r.nome },
      });
      if (e || !novo.user) return falha('Não foi possível criar o acesso: ' + (e?.message ?? ''));
      authId = novo.user.id;
      const { error: e2 } = await admin.rpc('auth_vincular', { p_usuario_id: r.usuario_id, p_auth_id: authId });
      if (e2) return falha(e2.message);
    } else {
      const { error: e } = await admin.auth.admin.updateUserById(authId, { password: senha });
      if (e) return falha('Não foi possível abrir a sessão: ' + e.message);
    }

    const publico = createClient(url, chavePublica, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: s, error: e3 } = await publico.auth.signInWithPassword({ email, password: senha });
    if (e3 || !s.session) return falha('Não foi possível abrir a sessão: ' + (e3?.message ?? ''));

    return responder({
      ok: true,
      session: { access_token: s.session.access_token, refresh_token: s.session.refresh_token },
    });
  } catch (_e) {
    return falha('Erro inesperado no login. Tente de novo.');
  }
});
