-- Cadastro pelo link do WhatsApp
-- O Administrador (ou Supervisor/Gerente) gera um convite individual, válido por 48 horas e uma única vez.
-- A pessoa preenche nome, matrícula, WhatsApp, a função (Motorista e/ou Supervisor) e cria o PIN.
-- O cadastro só passa a valer depois de aprovado por Administrador, Supervisor ou Gerente.

create table convites_cadastro (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique,
  nome_sugerido text,
  criado_por_id uuid not null references usuarios(id),
  criado_em     timestamptz not null default now(),
  expira_em     timestamptz not null,
  usado_em      timestamptz
);

create table pedidos_cadastro (
  id              uuid primary key default gen_random_uuid(),
  convite_id      uuid not null unique references convites_cadastro(id),
  matricula       text not null,
  nome            text not null,
  telefone        text,
  perfis_pedidos  perfil_usuario[] not null,
  pin_hash        text not null,
  status          text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  motivo_recusa   text,
  criado_em       timestamptz not null default now(),
  decidido_por_id uuid references usuarios(id),
  decidido_em     timestamptz,
  usuario_id      uuid references usuarios(id)
);
create unique index pedidos_cadastro_matricula_pendente on pedidos_cadastro (matricula) where status = 'pendente';

alter table convites_cadastro enable row level security;
alter table pedidos_cadastro enable row level security;
-- Sem políticas: só as funções abaixo leem e gravam.

-- Gera o convite. Devolve o token uma única vez (no banco fica só o hash).
create or replace function criar_convite_cadastro(p_nome text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare op usuarios; token text; expira timestamptz;
begin
  op := _exigir_admin_usuarios();
  token := encode(gen_random_bytes(18), 'hex');
  expira := now() + interval '48 hours';
  insert into convites_cadastro (token_hash, nome_sugerido, criado_por_id, expira_em)
  values (encode(digest(token, 'sha256'), 'hex'), nullif(trim(coalesce(p_nome, '')), ''), op.id, expira);
  return jsonb_build_object('ok', true, 'token', token, 'expira_em', expira, 'expira_hora', _hora_local(expira));
end $$;

create or replace function _convite_valido(p_token text) returns convites_cadastro
language plpgsql security definer set search_path = public, extensions as $$
declare c convites_cadastro;
begin
  select * into c from convites_cadastro
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if not found then raise exception 'Link de cadastro inválido. Peça um novo ao administrador.'; end if;
  if c.usado_em is not null then raise exception 'Este link de cadastro já foi usado.'; end if;
  if c.expira_em < now() then raise exception 'Este link de cadastro venceu. Peça um novo ao administrador.'; end if;
  return c;
end $$;

-- Página pública: confere o link antes de mostrar o formulário
create or replace function ver_convite_cadastro(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c convites_cadastro; quem text;
begin
  c := _convite_valido(p_token);
  select nome into quem from usuarios where id = c.criado_por_id;
  return jsonb_build_object('ok', true, 'nome_sugerido', c.nome_sugerido, 'enviado_por', quem,
                            'expira_hora', _hora_local(c.expira_em));
end $$;

-- Página pública: a pessoa envia o pedido de cadastro
create or replace function pedir_cadastro(p_token text, p_matricula text, p_nome text, p_telefone text,
                                          p_perfis perfil_usuario[], p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c convites_cadastro; novo uuid;
begin
  c := _convite_valido(p_token);
  p_matricula := trim(coalesce(p_matricula, ''));
  if p_matricula !~ '^[0-9]{4,6}$' then raise exception 'A matrícula deve ter de 4 a 6 números.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 3 or position(' ' in trim(p_nome)) = 0 then
    raise exception 'Informe o nome completo.';
  end if;
  if coalesce(array_length(p_perfis, 1), 0) = 0 then raise exception 'Escolha pelo menos uma função.'; end if;
  if not (p_perfis <@ '{motorista,supervisor}'::perfil_usuario[]) then
    raise exception 'Pelo link só é possível pedir Motorista ou Supervisor.';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'O PIN deve ter 4 números.'; end if;
  if p_pin in ('0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321') then
    raise exception 'PIN muito fácil. Escolha outro.';
  end if;
  if exists (select 1 from usuarios where matricula = p_matricula) then
    raise exception 'A matrícula % já está cadastrada. Fale com o administrador.', p_matricula;
  end if;
  if exists (select 1 from pedidos_cadastro where matricula = p_matricula and status = 'pendente') then
    raise exception 'Já existe um pedido de cadastro para a matrícula %, aguardando aprovação.', p_matricula;
  end if;

  insert into pedidos_cadastro (convite_id, matricula, nome, telefone, perfis_pedidos, pin_hash)
  values (c.id, p_matricula, trim(p_nome), _normalizar_telefone(p_telefone),
          array(select distinct unnest(p_perfis) order by 1), crypt(p_pin, gen_salt('bf')))
  returning id into novo;
  update convites_cadastro set usado_em = now() where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- Lista para quem aprova (sem o PIN)
create or replace function pedidos_cadastro_pendentes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _exigir_admin_usuarios();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'matricula', p.matricula, 'nome', p.nome, 'telefone', p.telefone,
             'perfis', p.perfis_pedidos, 'criado_em', p.criado_em, 'enviado_por', u.nome) order by p.criado_em)
      from pedidos_cadastro p
      join convites_cadastro c on c.id = p.convite_id
      join usuarios u on u.id = c.criado_por_id
     where p.status = 'pendente'), '[]'::jsonb);
end $$;

-- Aprovar (com a função final) ou recusar (com motivo)
create or replace function decidir_cadastro(p_pedido_id uuid, p_aprovar boolean,
                                            p_perfis perfil_usuario[] default null, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; p pedidos_cadastro; novo uuid;
begin
  op := _exigir_admin_usuarios();
  select * into p from pedidos_cadastro where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if p.status <> 'pendente' then raise exception 'Este pedido já foi decidido.'; end if;

  if not p_aprovar then
    if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da recusa.'; end if;
    update pedidos_cadastro set status = 'recusado', motivo_recusa = trim(p_motivo),
           decidido_por_id = op.id, decidido_em = now(), pin_hash = 'removido'
     where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'recusado');
  end if;

  p_perfis := coalesce(p_perfis, p.perfis_pedidos);
  if coalesce(array_length(p_perfis, 1), 0) = 0 then raise exception 'Escolha pelo menos uma função.'; end if;
  if not (p_perfis <@ '{supervisor,guardiao,motorista}'::perfil_usuario[]) then
    raise exception 'Na aprovação só é possível dar Supervisor, Guardião da Chave ou Motorista.';
  end if;
  if exists (select 1 from usuarios where matricula = p.matricula) then
    raise exception 'A matrícula % já foi cadastrada por outro caminho. Recuse este pedido.', p.matricula;
  end if;

  insert into usuarios (matricula, nome, perfis, telefone, criado_por_id, pin_hash)
  values (p.matricula, p.nome, p_perfis, p.telefone, op.id, p.pin_hash)
  returning id into novo;
  update pedidos_cadastro set status = 'aprovado', decidido_por_id = op.id, decidido_em = now(),
         usuario_id = novo, pin_hash = 'transferido'
   where id = p.id;
  return jsonb_build_object('ok', true, 'status', 'aprovado', 'id', novo);
end $$;

revoke all on function _convite_valido(text) from public, anon, authenticated;
revoke all on function criar_convite_cadastro(text) from public, anon;
revoke all on function pedidos_cadastro_pendentes() from public, anon;
revoke all on function decidir_cadastro(uuid, boolean, perfil_usuario[], text) from public, anon;
revoke all on function ver_convite_cadastro(text) from public;
revoke all on function pedir_cadastro(text, text, text, text, perfil_usuario[], text) from public;
grant execute on function criar_convite_cadastro(text) to authenticated;
grant execute on function pedidos_cadastro_pendentes() to authenticated;
grant execute on function decidir_cadastro(uuid, boolean, perfil_usuario[], text) to authenticated;
grant execute on function ver_convite_cadastro(text) to anon, authenticated;
grant execute on function pedir_cadastro(text, text, text, text, perfil_usuario[], text) to anon, authenticated;
