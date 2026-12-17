-- =====================================================================
-- Controle Veiculo Logistica — estrutura do banco (Etapa 0)
-- Já aplicada no projeto em 17/12/2026 (não rodar de novo)
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type perfil_usuario    as enum ('gerente', 'supervisor', 'guardiao', 'motorista');
create type status_veiculo    as enum ('disponivel', 'manutencao', 'inativo');
create type status_viagem     as enum ('aguardando_autorizacao', 'autorizada', 'em_transito', 'concluida', 'recusada', 'cancelada');
create type tipo_assinatura   as enum ('autorizacao', 'retirada', 'devolucao');
create type meio_assinatura   as enum ('proprio_aparelho', 'aparelho_guardiao', 'link_whatsapp');
create type tipo_checklist    as enum ('retirada', 'devolucao');
create type resultado_item    as enum ('ok', 'problema');
create type origem_km         as enum ('carga_inicial', 'retirada', 'devolucao', 'manual', 'manutencao');
create type origem_ocorrencia as enum ('devolucao', 'nao_informada');
create type status_ocorrencia as enum ('aberta', 'em_apuracao', 'encaminhada_desconto', 'descontada', 'abonada');

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table usuarios (
  id             uuid primary key default gen_random_uuid(),
  auth_id        uuid unique references auth.users (id) on delete set null,
  matricula      text not null unique check (matricula ~ '^[0-9]{4,6}$'),
  nome           text not null check (length(trim(nome)) > 1),
  perfis         perfil_usuario[] not null check (cardinality(perfis) > 0),
  telefone       text check (telefone is null or telefone ~ '^[0-9]{12,13}$'),
  pin_hash       text,
  pin_erros      int not null default 0,
  bloqueado_ate  timestamptz,
  ativo          boolean not null default true,
  criado_por_id  uuid references usuarios (id),
  criado_em      timestamptz not null default now()
);
comment on column usuarios.telefone is 'Somente dígitos, com 55 + DDD. Ex.: 5585999999999';

create table veiculos (
  id                uuid primary key default gen_random_uuid(),
  placa             text not null unique,
  marca             text not null,
  modelo            text not null,
  ano_fabricacao    int,
  ano_modelo        int,
  cor               text,
  km_atual          int not null default 0 check (km_atual >= 0),
  km_atualizado_em  timestamptz,
  status            status_veiculo not null default 'disponivel',
  foto_url          text,
  criado_em         timestamptz not null default now()
);

create table configuracoes (
  chave  text primary key,
  valor  jsonb not null
);

create table viagens (
  id                           uuid primary key default gen_random_uuid(),
  numero                       bigint generated always as identity unique,
  veiculo_id                   uuid not null references veiculos (id),
  motorista_id                 uuid not null references usuarios (id),
  criada_por_id                uuid not null references usuarios (id),
  autorizador_id               uuid references usuarios (id),
  autorizada_em                timestamptz,
  destino                      text not null check (length(trim(destino)) > 0),
  motivo                       text not null check (length(trim(motivo)) > 0),
  previsao_retorno             timestamptz,
  status                       status_viagem not null,
  saida_em                     timestamptz,
  chegada_em                   timestamptz,
  km_inicial                   int check (km_inicial >= 0),
  km_final                     int check (km_final >= 0),
  km_rodado                    int generated always as (km_final - km_inicial) stored,
  conduzida_pelo_motorista     boolean not null default false,
  devolucao_registrada_por_id  uuid references usuarios (id),
  encerrada_por_id             uuid references usuarios (id),
  encerrada_em                 timestamptz,
  motivo_encerramento          text,
  criada_em                    timestamptz not null default now(),
  check (km_final is null or km_inicial is null or km_final >= km_inicial)
);
-- Uma saída ativa por veículo e por motorista
create unique index viagens_uma_ativa_por_veiculo on viagens (veiculo_id)
  where status in ('aguardando_autorizacao', 'autorizada', 'em_transito');
create unique index viagens_uma_ativa_por_motorista on viagens (motorista_id)
  where status in ('aguardando_autorizacao', 'autorizada', 'em_transito');
create index viagens_criada_em on viagens (criada_em desc);

create table links_assinatura (
  id              uuid primary key default gen_random_uuid(),
  viagem_id       uuid not null references viagens (id),
  tipo            tipo_assinatura not null,
  signatario_id   uuid references usuarios (id),
  token_hash      text not null unique,
  criado_por_id   uuid not null references usuarios (id),
  criado_em       timestamptz not null default now(),
  expira_em       timestamptz not null,
  usado_em        timestamptz,
  cancelado_em    timestamptz
);

create table assinaturas (
  id              uuid primary key default gen_random_uuid(),
  viagem_id       uuid not null references viagens (id),
  tipo            tipo_assinatura not null,
  signatario_id   uuid not null references usuarios (id),
  meio            meio_assinatura not null,
  aparelho_de_id  uuid references usuarios (id),
  link_id         uuid references links_assinatura (id),
  texto_termo     text not null,
  assinado_em     timestamptz not null default now(),
  dispositivo     text,
  unique (viagem_id, tipo)
);

create table checklist_modelo (
  id                      uuid primary key default gen_random_uuid(),
  grupo                   text not null check (grupo in ('limpeza', 'organizacao', 'condicoes')),
  descricao               text not null,
  aplica_a                text not null default 'ambos' check (aplica_a in ('retirada', 'devolucao', 'ambos')),
  exige_foto_se_problema  boolean not null default false,
  ordem                   int not null default 0,
  ativo                   boolean not null default true
);

create table checklists (
  id                 uuid primary key default gen_random_uuid(),
  viagem_id          uuid not null references viagens (id),
  tipo               tipo_checklist not null,
  conduzido_por_id   uuid not null references usuarios (id),
  assinatura_id      uuid not null references assinaturas (id),
  nivel_combustivel  text not null check (nivel_combustivel in ('reserva', '1/4', '1/2', '3/4', 'cheio')),
  km_informado       int,
  tem_problema       boolean not null default false,
  observacoes        text,
  criado_em          timestamptz not null default now(),
  unique (viagem_id, tipo)
);

create table checklist_respostas (
  id              uuid primary key default gen_random_uuid(),
  checklist_id    uuid not null references checklists (id),
  item_id         uuid not null references checklist_modelo (id),
  descricao_item  text not null,
  resultado       resultado_item not null,
  observacao      text,
  foto_url        text,
  unique (checklist_id, item_id),
  check (resultado = 'ok' or length(trim(coalesce(observacao, ''))) > 0)
);

create table ocorrencias_avaria (
  id                        uuid primary key default gen_random_uuid(),
  numero                    bigint generated always as identity unique,
  veiculo_id                uuid not null references veiculos (id),
  viagem_id                 uuid not null references viagens (id),
  motorista_id              uuid not null references usuarios (id),
  apontada_em_checklist_id  uuid not null references checklists (id),
  origem                    origem_ocorrencia not null,
  descricao                 text not null,
  status                    status_ocorrencia not null default 'aberta',
  oficina                   text,
  valor_orcamento           numeric(12, 2),
  valor_desconto            numeric(12, 2),
  justificativa             text,
  decidido_por_id           uuid references usuarios (id),
  decidido_em               timestamptz,
  criado_em                 timestamptz not null default now()
);

create table leituras_km (
  id                 uuid primary key default gen_random_uuid(),
  veiculo_id         uuid not null references veiculos (id),
  km                 int not null check (km >= 0),
  origem             origem_km not null,
  viagem_id          uuid references viagens (id),
  registrado_por_id  uuid references usuarios (id),
  registrado_em      timestamptz not null default now(),
  justificativa      text
);
create index leituras_km_veiculo on leituras_km (veiculo_id, registrado_em desc);

create table itens_manutencao (
  id                uuid primary key default gen_random_uuid(),
  veiculo_id        uuid not null references veiculos (id),
  nome              text not null,
  descricao         text,
  intervalo_km      int check (intervalo_km > 0),
  intervalo_meses   int check (intervalo_meses > 0),
  aviso_km_antes    int not null default 1000,
  aviso_dias_antes  int not null default 30,
  ultima_km         int,
  ultima_data       date,
  personalizado     boolean not null default false,
  ativo             boolean not null default true,
  check (intervalo_km is not null or intervalo_meses is not null)
);

create table manutencoes_realizadas (
  id                 uuid primary key default gen_random_uuid(),
  item_id            uuid references itens_manutencao (id),
  veiculo_id         uuid not null references veiculos (id),
  data               date not null,
  km                 int,
  oficina            text,
  descricao          text not null,
  custo              numeric(12, 2),
  anexo_url          text,
  registrado_por_id  uuid references usuarios (id),
  criado_em          timestamptz not null default now()
);

create table historico_eventos (
  id            bigint generated always as identity primary key,
  tabela        text not null,
  registro_id   uuid,
  acao          text not null,
  usuario_id    uuid,
  dados_antes   jsonb,
  dados_depois  jsonb,
  em            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Funções de apoio (quem é o usuário logado)
-- ---------------------------------------------------------------------
create function usuario_atual_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from usuarios where auth_id = auth.uid() and ativo;
$$;

create function tem_perfil(p perfil_usuario[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios where auth_id = auth.uid() and ativo and perfis && p);
$$;

create function eh_gerente()  returns boolean language sql stable as $$ select tem_perfil('{gerente}'); $$;
create function eh_gestor()   returns boolean language sql stable as $$ select tem_perfil('{gerente,supervisor}'); $$;
create function eh_operador() returns boolean language sql stable as $$ select tem_perfil('{gerente,supervisor,guardiao}'); $$;

create function _exigir_operador() returns usuarios
language plpgsql stable security definer set search_path = public as $$
declare u usuarios;
begin
  select * into u from usuarios
   where auth_id = auth.uid() and ativo and perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[];
  if not found then
    raise exception 'Acesso não permitido para este usuário.';
  end if;
  return u;
end $$;

create function _exigir_gestor() returns usuarios
language plpgsql stable security definer set search_path = public as $$
declare u usuarios;
begin
  u := _exigir_operador();
  if not (u.perfis && '{gerente,supervisor}'::perfil_usuario[]) then
    raise exception 'Somente supervisor ou gerente pode fazer isso.';
  end if;
  return u;
end $$;

create function _hora_local(t timestamptz) returns text
language sql immutable as $$
  select to_char(t at time zone 'America/Fortaleza', 'DD/MM/YYYY HH24:MI');
$$;

-- ---------------------------------------------------------------------
-- PIN: conferência com bloqueio após 5 erros (15 minutos)
-- Retorna jsonb em vez de gerar erro, para que a contagem de erros seja gravada.
-- ---------------------------------------------------------------------
create function _verificar_pin(p_matricula text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  u usuarios;
  erros int;
begin
  select * into u from usuarios where matricula = p_matricula for update;
  if not found or not u.ativo then
    return jsonb_build_object('ok', false, 'erro', 'matricula_invalida',
                              'mensagem', 'Matrícula não encontrada ou inativa.');
  end if;
  if u.bloqueado_ate is not null and u.bloqueado_ate > now() then
    return jsonb_build_object('ok', false, 'erro', 'bloqueado',
      'mensagem', 'Matrícula bloqueada por excesso de tentativas. Tente de novo depois de '
                  || to_char(u.bloqueado_ate at time zone 'America/Fortaleza', 'HH24:MI') || '.');
  end if;
  if u.pin_hash is null then
    return jsonb_build_object('ok', false, 'erro', 'sem_pin', 'usuario_id', u.id, 'nome', u.nome,
                              'mensagem', 'Esta matrícula ainda não tem PIN.');
  end if;
  if crypt(coalesce(p_pin, ''), u.pin_hash) = u.pin_hash then
    update usuarios set pin_erros = 0, bloqueado_ate = null where id = u.id;
    return jsonb_build_object('ok', true, 'usuario_id', u.id, 'nome', u.nome);
  end if;

  erros := u.pin_erros + 1;
  if erros >= 5 then
    update usuarios set pin_erros = 0, bloqueado_ate = now() + interval '15 minutes' where id = u.id;
    return jsonb_build_object('ok', false, 'erro', 'bloqueado',
      'mensagem', 'PIN incorreto. Matrícula bloqueada por 15 minutos.');
  end if;
  update usuarios set pin_erros = erros where id = u.id;
  return jsonb_build_object('ok', false, 'erro', 'pin_incorreto',
    'mensagem', 'PIN incorreto. Restam ' || (5 - erros) || ' tentativa(s).');
end $$;

create function _gravar_pin(p_usuario_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'O PIN deve ter 4 números.';
  end if;
  if p_pin in ('0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321') then
    raise exception 'PIN muito fácil. Escolha outro.';
  end if;
  update usuarios set pin_hash = crypt(p_pin, gen_salt('bf')), pin_erros = 0, bloqueado_ate = null
   where id = p_usuario_id;
end $$;

-- Usadas somente pela função de login (Edge Function, chave de serviço)
create function auth_verificar_login(p_matricula text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u usuarios;
  r jsonb;
begin
  select * into u from usuarios where matricula = p_matricula;
  if not found or not u.ativo or not (u.perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[]) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso',
      'mensagem', 'Esta matrícula não tem acesso ao aplicativo.');
  end if;
  r := _verificar_pin(p_matricula, p_pin);
  if (r ->> 'ok')::boolean then
    r := r || jsonb_build_object('auth_id', u.auth_id);
  end if;
  return r;
end $$;

create function auth_criar_pin(p_matricula text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u usuarios;
begin
  select * into u from usuarios where matricula = p_matricula for update;
  if not found or not u.ativo or not (u.perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[]) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso',
      'mensagem', 'Esta matrícula não tem acesso ao aplicativo.');
  end if;
  if u.pin_hash is not null then
    return jsonb_build_object('ok', false, 'erro', 'ja_tem_pin', 'mensagem', 'Esta matrícula já tem PIN.');
  end if;
  perform _gravar_pin(u.id, p_pin);
  return jsonb_build_object('ok', true);
end $$;

create function auth_vincular(p_usuario_id uuid, p_auth_id uuid) returns void
language sql security definer set search_path = public as $$
  update usuarios set auth_id = p_auth_id where id = p_usuario_id;
$$;

-- ---------------------------------------------------------------------
-- Termos de aceite (texto vem de configuracoes.termos)
-- ---------------------------------------------------------------------
create function _texto_termo(p_tipo tipo_assinatura, p_viagem_id uuid, p_signatario_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  t text;
  v viagens;
  ve veiculos;
  m usuarios;
  s usuarios;
begin
  select * into v from viagens where id = p_viagem_id;
  select * into ve from veiculos where id = v.veiculo_id;
  select * into m from usuarios where id = v.motorista_id;
  select * into s from usuarios where id = p_signatario_id;
  select valor ->> p_tipo::text into t from configuracoes where chave = 'termos';
  t := coalesce(t, 'Confirmo a operação.');
  return replace(replace(replace(replace(replace(replace(replace(t,
    '{numero}', v.numero::text),
    '{placa}', ve.placa),
    '{veiculo}', ve.modelo),
    '{motorista}', m.nome),
    '{matricula}', m.matricula),
    '{signatario}', coalesce(s.nome, '')),
    '{data_hora}', _hora_local(now()));
end $$;

create function texto_termo(p_viagem_id uuid, p_tipo tipo_assinatura) returns text
language plpgsql stable security definer set search_path = public as $$
declare v viagens; sig uuid;
begin
  perform _exigir_operador();
  select * into v from viagens where id = p_viagem_id;
  sig := case when p_tipo = 'autorizacao' then null else v.motorista_id end;
  return _texto_termo(p_tipo, p_viagem_id, sig);
end $$;

-- ---------------------------------------------------------------------
-- Quilometragem
-- ---------------------------------------------------------------------
create function _apos_leitura_km() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update veiculos
     set km_atual = new.km, km_atualizado_em = new.registrado_em
   where id = new.veiculo_id
     and (new.origem in ('manual', 'carga_inicial') or new.km >= km_atual);
  return new;
end $$;
create trigger leituras_km_atualiza_veiculo after insert on leituras_km
  for each row execute function _apos_leitura_km();

create function _registrar_km_viagem(p_veiculo_id uuid, p_km int, p_origem origem_km,
                                     p_viagem_id uuid, p_usuario_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare atual int;
begin
  if p_km is null then return; end if;
  select km_atual into atual from veiculos where id = p_veiculo_id for update;
  if p_km < atual then
    raise exception 'KM informado (%) é menor que o último registrado (%). Confira o hodômetro ou deixe em branco.',
      p_km, atual;
  end if;
  if p_km > atual + 3000 then
    raise exception 'KM informado (%) está mais de 3.000 km acima do último registrado (%). Confira o número.',
      p_km, atual;
  end if;
  insert into leituras_km (veiculo_id, km, origem, viagem_id, registrado_por_id)
  values (p_veiculo_id, p_km, p_origem, p_viagem_id, p_usuario_id);
end $$;

create function corrigir_km(p_veiculo_id uuid, p_km int, p_justificativa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; atual int;
begin
  op := _exigir_gestor();
  select km_atual into atual from veiculos where id = p_veiculo_id for update;
  if not found then raise exception 'Veículo não encontrado.'; end if;
  if p_km is null or p_km < 0 then raise exception 'Informe um KM válido.'; end if;
  if p_km < atual and length(trim(coalesce(p_justificativa, ''))) = 0 then
    raise exception 'Para diminuir o KM é obrigatório informar a justificativa.';
  end if;
  insert into leituras_km (veiculo_id, km, origem, registrado_por_id, justificativa)
  values (p_veiculo_id, p_km, 'manual', op.id, nullif(trim(p_justificativa), ''));
  return jsonb_build_object('ok', true, 'km_atual', p_km);
end $$;

-- ---------------------------------------------------------------------
-- Saídas: criação e autorização
-- ---------------------------------------------------------------------
create function criar_saida(p_veiculo_id uuid, p_motorista_id uuid, p_destino text, p_motivo text,
                            p_previsao_retorno timestamptz default null, p_dispositivo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  op usuarios;
  ve veiculos;
  mot usuarios;
  ativa viagens;
  nova viagens;
  gestor boolean;
  vencidos int;
begin
  op := _exigir_operador();
  gestor := op.perfis && '{gerente,supervisor}'::perfil_usuario[];

  select * into ve from veiculos where id = p_veiculo_id for update;
  if not found then raise exception 'Veículo não encontrado.'; end if;
  if ve.status <> 'disponivel' then
    raise exception 'O veículo % está marcado como "%" e não pode sair.', ve.placa, ve.status;
  end if;

  select * into mot from usuarios where id = p_motorista_id;
  if not found or not mot.ativo then raise exception 'Motorista não encontrado ou inativo.'; end if;

  select * into ativa from viagens
   where veiculo_id = p_veiculo_id and status in ('aguardando_autorizacao', 'autorizada', 'em_transito');
  if found then
    raise exception 'O veículo % já tem a saída nº % em andamento.', ve.placa, ativa.numero;
  end if;
  select * into ativa from viagens
   where motorista_id = p_motorista_id and status in ('aguardando_autorizacao', 'autorizada', 'em_transito');
  if found then
    raise exception '% já tem a saída nº % em andamento.', mot.nome, ativa.numero;
  end if;

  if length(trim(coalesce(p_destino, ''))) = 0 then raise exception 'Informe o destino.'; end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Informe o motivo.'; end if;

  insert into viagens (veiculo_id, motorista_id, criada_por_id, destino, motivo, previsao_retorno, status,
                       autorizador_id, autorizada_em)
  values (p_veiculo_id, p_motorista_id, op.id, trim(p_destino), trim(p_motivo), p_previsao_retorno,
          case when gestor then 'autorizada' else 'aguardando_autorizacao' end::status_viagem,
          case when gestor then op.id end,
          case when gestor then now() end)
  returning * into nova;

  if gestor then
    insert into assinaturas (viagem_id, tipo, signatario_id, meio, texto_termo, dispositivo)
    values (nova.id, 'autorizacao', op.id, 'proprio_aparelho',
            _texto_termo('autorizacao', nova.id, op.id), p_dispositivo);
  end if;

  select count(*) into vencidos from situacao_manutencao
   where veiculo_id = p_veiculo_id and situacao = 'vencido';

  return jsonb_build_object('ok', true, 'viagem_id', nova.id, 'numero', nova.numero,
                            'status', nova.status, 'manutencoes_vencidas', vencidos);
end $$;

create function _decidir_autorizacao(p_viagem viagens, p_signatario usuarios, p_decisao text, p_motivo text,
                                     p_meio meio_assinatura, p_aparelho_de uuid, p_link_id uuid,
                                     p_dispositivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_decisao = 'recusar' then
    if length(trim(coalesce(p_motivo, ''))) = 0 then
      raise exception 'Informe o motivo da recusa.';
    end if;
    update viagens set status = 'recusada', encerrada_por_id = p_signatario.id, encerrada_em = now(),
                       motivo_encerramento = trim(p_motivo)
     where id = p_viagem.id;
    return jsonb_build_object('ok', true, 'status', 'recusada', 'numero', p_viagem.numero);
  elsif p_decisao = 'autorizar' then
    update viagens set status = 'autorizada', autorizador_id = p_signatario.id, autorizada_em = now()
     where id = p_viagem.id;
    insert into assinaturas (viagem_id, tipo, signatario_id, meio, aparelho_de_id, link_id, texto_termo, dispositivo)
    values (p_viagem.id, 'autorizacao', p_signatario.id, p_meio, p_aparelho_de, p_link_id,
            _texto_termo('autorizacao', p_viagem.id, p_signatario.id), p_dispositivo);
    return jsonb_build_object('ok', true, 'status', 'autorizada', 'numero', p_viagem.numero,
                              'autorizador', p_signatario.nome);
  end if;
  raise exception 'Decisão inválida.';
end $$;

-- Autorização com PIN no aparelho de quem está logado (supervisor ou guardião)
create function autorizar_saida(p_viagem_id uuid, p_matricula text, p_pin text,
                                p_decisao text default 'autorizar', p_motivo text default null,
                                p_dispositivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  op usuarios;
  v viagens;
  s usuarios;
  r jsonb;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id for update;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if v.status <> 'aguardando_autorizacao' then
    raise exception 'A saída nº % não está aguardando autorização.', v.numero;
  end if;
  select * into s from usuarios where matricula = p_matricula;
  if not found or not s.ativo or not (s.perfis && '{gerente,supervisor}'::perfil_usuario[]) then
    raise exception 'Somente supervisor ou gerente pode autorizar ou recusar.';
  end if;

  r := _verificar_pin(p_matricula, p_pin);
  if not (r ->> 'ok')::boolean then return r; end if;

  return _decidir_autorizacao(v, s, p_decisao, p_motivo,
    case when s.id = op.id then 'proprio_aparelho' else 'aparelho_guardiao' end::meio_assinatura,
    case when s.id = op.id then null else op.id end, null, p_dispositivo);
end $$;

-- Link de autorização para enviar pelo WhatsApp
create function criar_link_autorizacao(p_viagem_id uuid, p_signatario_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  op usuarios;
  v viagens;
  s usuarios;
  token text;
  minutos int;
  expira timestamptz;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if v.status <> 'aguardando_autorizacao' then
    raise exception 'A saída nº % não está aguardando autorização.', v.numero;
  end if;
  if p_signatario_id is not null then
    select * into s from usuarios where id = p_signatario_id;
    if not found or not s.ativo or not (s.perfis && '{gerente,supervisor}'::perfil_usuario[]) then
      raise exception 'O link só pode ser enviado para supervisor ou gerente.';
    end if;
  end if;

  select coalesce((valor #>> '{}')::int, 120) into minutos from configuracoes where chave = 'link_validade_minutos';
  minutos := coalesce(minutos, 120);
  expira := now() + make_interval(mins => minutos);
  token := encode(gen_random_bytes(18), 'hex');

  insert into links_assinatura (viagem_id, tipo, signatario_id, token_hash, criado_por_id, expira_em)
  values (v.id, 'autorizacao', p_signatario_id, encode(digest(token, 'sha256'), 'hex'), op.id, expira);

  return jsonb_build_object('ok', true, 'token', token, 'expira_em', expira,
                            'expira_hora', to_char(expira at time zone 'America/Fortaleza', 'HH24:MI'),
                            'telefone', s.telefone, 'signatario', s.nome);
end $$;

create function _link_valido(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  l links_assinatura;
  v viagens;
  quem text;
begin
  select * into l from links_assinatura where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'link_invalido', 'mensagem', 'Link inválido.');
  end if;
  select * into v from viagens where id = l.viagem_id;
  if l.cancelado_em is not null then
    return jsonb_build_object('ok', false, 'erro', 'cancelado', 'mensagem', 'Este link foi cancelado.');
  end if;
  if v.status <> 'aguardando_autorizacao' then
    select nome into quem from usuarios where id = coalesce(v.autorizador_id, v.encerrada_por_id);
    return jsonb_build_object('ok', false, 'erro', 'ja_decidido',
      'mensagem', 'A saída nº ' || v.numero || ' já foi ' ||
        case v.status when 'autorizada' then 'autorizada'
                      when 'em_transito' then 'autorizada e retirada'
                      when 'concluida' then 'concluída'
                      when 'recusada' then 'recusada'
                      when 'cancelada' then 'cancelada' else v.status::text end ||
        coalesce(' por ' || quem, '') || '.');
  end if;
  if l.usado_em is not null then
    return jsonb_build_object('ok', false, 'erro', 'ja_usado', 'mensagem', 'Este link já foi usado.');
  end if;
  if l.expira_em < now() then
    return jsonb_build_object('ok', false, 'erro', 'expirado',
      'mensagem', 'Este link expirou às ' || to_char(l.expira_em at time zone 'America/Fortaleza', 'HH24:MI') ||
                  '. Peça ao guardião para enviar um novo.');
  end if;
  return jsonb_build_object('ok', true, 'link_id', l.id, 'viagem_id', l.viagem_id);
end $$;

-- Página aberta pelo link (sem login)
create function ver_link(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
  l links_assinatura;
  v viagens;
  ve veiculos;
  m usuarios;
  c usuarios;
  s usuarios;
begin
  r := _link_valido(p_token);
  if not (r ->> 'ok')::boolean then return r; end if;
  select * into l from links_assinatura where id = (r ->> 'link_id')::uuid;
  select * into v from viagens where id = l.viagem_id;
  select * into ve from veiculos where id = v.veiculo_id;
  select * into m from usuarios where id = v.motorista_id;
  select * into c from usuarios where id = v.criada_por_id;
  select * into s from usuarios where id = l.signatario_id;
  return jsonb_build_object(
    'ok', true,
    'numero', v.numero,
    'placa', ve.placa, 'veiculo', ve.marca || ' ' || ve.modelo,
    'motorista', m.nome, 'motorista_matricula', m.matricula,
    'destino', v.destino, 'motivo', v.motivo,
    'previsao_retorno', v.previsao_retorno,
    'pedido_por', c.nome, 'pedido_em', _hora_local(v.criada_em),
    'expira_hora', to_char(l.expira_em at time zone 'America/Fortaleza', 'HH24:MI'),
    'signatario_matricula', s.matricula, 'signatario_nome', s.nome,
    'texto_termo', _texto_termo('autorizacao', v.id, s.id));
end $$;

create function assinar_link(p_token text, p_matricula text, p_pin text,
                             p_decisao text default 'autorizar', p_motivo text default null,
                             p_dispositivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  l links_assinatura;
  v viagens;
  s usuarios;
begin
  r := _link_valido(p_token);
  if not (r ->> 'ok')::boolean then return r; end if;
  select * into l from links_assinatura where id = (r ->> 'link_id')::uuid for update;
  select * into v from viagens where id = l.viagem_id for update;

  select * into s from usuarios where matricula = p_matricula;
  if not found or not s.ativo or not (s.perfis && '{gerente,supervisor}'::perfil_usuario[]) then
    return jsonb_build_object('ok', false, 'erro', 'sem_permissao',
      'mensagem', 'Somente supervisor ou gerente pode autorizar ou recusar.');
  end if;
  if l.signatario_id is not null and l.signatario_id <> s.id then
    return jsonb_build_object('ok', false, 'erro', 'outro_signatario',
      'mensagem', 'Este link foi enviado para outra pessoa.');
  end if;

  r := _verificar_pin(p_matricula, p_pin);
  if not (r ->> 'ok')::boolean then return r; end if;

  update links_assinatura set usado_em = now() where id = l.id;
  return _decidir_autorizacao(v, s, p_decisao, p_motivo, 'link_whatsapp', null, l.id, p_dispositivo);
end $$;

create function cancelar_saida(p_viagem_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; v viagens;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id for update;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if v.status not in ('aguardando_autorizacao', 'autorizada') then
    raise exception 'Só é possível cancelar antes da retirada.';
  end if;
  if not (op.perfis && '{gerente,supervisor}'::perfil_usuario[])
     and not (v.criada_por_id = op.id and v.status = 'aguardando_autorizacao') then
    raise exception 'O guardião só pode cancelar o pedido que ele mesmo registrou, antes da autorização.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Informe o motivo do cancelamento.'; end if;
  update viagens set status = 'cancelada', encerrada_por_id = op.id, encerrada_em = now(),
                     motivo_encerramento = trim(p_motivo)
   where id = v.id;
  update links_assinatura set cancelado_em = now() where viagem_id = v.id and usado_em is null and cancelado_em is null;
  return jsonb_build_object('ok', true, 'status', 'cancelada');
end $$;

-- ---------------------------------------------------------------------
-- Checklist (retirada e devolução)
-- p_respostas: [{"item_id": "...", "resultado": "ok"|"problema", "observacao": "...", "foto_url": "..."}]
-- ---------------------------------------------------------------------
create function _gravar_checklist(p_viagem viagens, p_tipo tipo_checklist, p_op usuarios, p_assinatura_id uuid,
                                  p_respostas jsonb, p_nivel_combustivel text, p_km int, p_observacoes text)
returns checklists
language plpgsql security definer set search_path = public as $$
declare
  c checklists;
  faltando text;
  invalido text;
begin
  if jsonb_typeof(p_respostas) is distinct from 'array' then
    raise exception 'Checklist sem respostas.';
  end if;
  if p_nivel_combustivel is null or p_nivel_combustivel not in ('reserva', '1/4', '1/2', '3/4', 'cheio') then
    raise exception 'Informe o nível de combustível.';
  end if;

  create temp table if not exists _resp (item_id uuid, resultado resultado_item, observacao text, foto_url text)
    on commit drop;
  truncate _resp;
  insert into _resp
  select item_id, resultado, nullif(trim(observacao), ''), nullif(trim(foto_url), '')
    from jsonb_to_recordset(p_respostas) as x(item_id uuid, resultado resultado_item, observacao text, foto_url text);

  select string_agg(m.descricao, ', ' order by m.ordem) into faltando
    from checklist_modelo m
   where m.ativo and m.aplica_a in (p_tipo::text, 'ambos')
     and not exists (select 1 from _resp r where r.item_id = m.id);
  if faltando is not null then raise exception 'Faltou responder: %.', faltando; end if;

  select string_agg(m.descricao, ', ') into invalido
    from _resp r join checklist_modelo m on m.id = r.item_id
   where r.resultado = 'problema' and r.observacao is null;
  if invalido is not null then raise exception 'Descreva o problema em: %.', invalido; end if;

  select string_agg(m.descricao, ', ') into invalido
    from _resp r join checklist_modelo m on m.id = r.item_id
   where r.resultado = 'problema' and m.exige_foto_se_problema and r.foto_url is null;
  if invalido is not null then raise exception 'Tire uma foto do problema em: %.', invalido; end if;

  insert into checklists (viagem_id, tipo, conduzido_por_id, assinatura_id, nivel_combustivel, km_informado,
                          tem_problema, observacoes)
  values (p_viagem.id, p_tipo, p_op.id, p_assinatura_id, p_nivel_combustivel, p_km,
          exists (select 1 from _resp where resultado = 'problema'), nullif(trim(p_observacoes), ''))
  returning * into c;

  insert into checklist_respostas (checklist_id, item_id, descricao_item, resultado, observacao, foto_url)
  select c.id, r.item_id, m.descricao, r.resultado, r.observacao, r.foto_url
    from _resp r join checklist_modelo m on m.id = r.item_id;

  return c;
end $$;

create function _validar_assinante_motorista(p_viagem viagens, p_matricula text) returns usuarios
language plpgsql stable security definer set search_path = public as $$
declare m usuarios;
begin
  select * into m from usuarios where id = p_viagem.motorista_id;
  if m.matricula <> p_matricula then
    raise exception 'Quem assina é o motorista da saída: % (matrícula %).', m.nome, m.matricula;
  end if;
  return m;
end $$;

create function registrar_retirada(p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb,
                                   p_nivel_combustivel text, p_km int default null,
                                   p_observacoes text default null, p_dispositivo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  op usuarios;
  v viagens;
  m usuarios;
  r jsonb;
  ass_id uuid;
  c checklists;
  anterior viagens;
  dev checklists;
  desc_nao_inf text;
  oc_id uuid;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id for update;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if v.status <> 'autorizada' then
    raise exception 'A saída nº % não está autorizada para retirada.', v.numero;
  end if;
  m := _validar_assinante_motorista(v, p_matricula);

  r := _verificar_pin(p_matricula, p_pin);
  if not (r ->> 'ok')::boolean then return r; end if;

  insert into assinaturas (viagem_id, tipo, signatario_id, meio, aparelho_de_id, texto_termo, dispositivo)
  values (v.id, 'retirada', m.id,
          case when m.id = op.id then 'proprio_aparelho' else 'aparelho_guardiao' end::meio_assinatura,
          case when m.id = op.id then null else op.id end,
          _texto_termo('retirada', v.id, m.id), p_dispositivo)
  returning id into ass_id;

  c := _gravar_checklist(v, 'retirada', op, ass_id, p_respostas, p_nivel_combustivel, p_km, p_observacoes);
  perform _registrar_km_viagem(v.veiculo_id, p_km, 'retirada', v.id, op.id);

  update viagens set status = 'em_transito', saida_em = now(), km_inicial = p_km,
                     conduzida_pelo_motorista = (m.id = op.id)
   where id = v.id;

  -- Avaria encontrada agora que não constava na devolução anterior
  select * into anterior from viagens
   where veiculo_id = v.veiculo_id and status = 'concluida' and id <> v.id
   order by chegada_em desc limit 1;
  if found then
    select * into dev from checklists where viagem_id = anterior.id and tipo = 'devolucao';
    if found then
      select string_agg(ra.descricao_item || ': ' || ra.observacao, '; ') into desc_nao_inf
        from checklist_respostas ra
        join checklist_respostas rd on rd.item_id = ra.item_id and rd.checklist_id = dev.id
       where ra.checklist_id = c.id and ra.resultado = 'problema' and rd.resultado = 'ok';
      if desc_nao_inf is not null then
        insert into ocorrencias_avaria (veiculo_id, viagem_id, motorista_id, apontada_em_checklist_id, origem, descricao)
        values (v.veiculo_id, anterior.id, anterior.motorista_id, c.id, 'nao_informada', desc_nao_inf)
        returning id into oc_id;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'numero', v.numero, 'status', 'em_transito',
                            'assinado_por', m.nome, 'hora', to_char(now() at time zone 'America/Fortaleza', 'HH24:MI'),
                            'ocorrencia_id', oc_id);
end $$;

create function registrar_devolucao(p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb,
                                    p_nivel_combustivel text, p_km int default null,
                                    p_observacoes text default null, p_dispositivo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  op usuarios;
  v viagens;
  m usuarios;
  r jsonb;
  ass_id uuid;
  c checklists;
  ret checklists;
  desc_avaria text;
  oc_id uuid;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id for update;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if v.status <> 'em_transito' then
    raise exception 'A saída nº % não está em trânsito.', v.numero;
  end if;
  if p_km is not null and v.km_inicial is not null and p_km < v.km_inicial then
    raise exception 'KM final (%) menor que o KM da retirada (%).', p_km, v.km_inicial;
  end if;
  m := _validar_assinante_motorista(v, p_matricula);

  r := _verificar_pin(p_matricula, p_pin);
  if not (r ->> 'ok')::boolean then return r; end if;

  insert into assinaturas (viagem_id, tipo, signatario_id, meio, aparelho_de_id, texto_termo, dispositivo)
  values (v.id, 'devolucao', m.id,
          case when m.id = op.id then 'proprio_aparelho' else 'aparelho_guardiao' end::meio_assinatura,
          case when m.id = op.id then null else op.id end,
          _texto_termo('devolucao', v.id, m.id), p_dispositivo)
  returning id into ass_id;

  c := _gravar_checklist(v, 'devolucao', op, ass_id, p_respostas, p_nivel_combustivel, p_km, p_observacoes);
  perform _registrar_km_viagem(v.veiculo_id, p_km, 'devolucao', v.id, op.id);

  update viagens set status = 'concluida', chegada_em = now(), km_final = p_km,
                     devolucao_registrada_por_id = op.id
   where id = v.id;

  -- Problema na devolução que não existia na retirada desta mesma saída
  select * into ret from checklists where viagem_id = v.id and tipo = 'retirada';
  select string_agg(rd.descricao_item || ': ' || rd.observacao, '; ') into desc_avaria
    from checklist_respostas rd
    left join checklist_respostas rr on rr.item_id = rd.item_id and rr.checklist_id = ret.id
   where rd.checklist_id = c.id and rd.resultado = 'problema'
     and coalesce(rr.resultado, 'ok') = 'ok';
  if desc_avaria is not null then
    insert into ocorrencias_avaria (veiculo_id, viagem_id, motorista_id, apontada_em_checklist_id, origem, descricao)
    values (v.veiculo_id, v.id, v.motorista_id, c.id, 'devolucao', desc_avaria)
    returning id into oc_id;
  end if;

  return jsonb_build_object('ok', true, 'numero', v.numero, 'status', 'concluida',
                            'assinado_por', m.nome, 'hora', to_char(now() at time zone 'America/Fortaleza', 'HH24:MI'),
                            'km_rodado', case when p_km is not null and v.km_inicial is not null then p_km - v.km_inicial end,
                            'ocorrencia_id', oc_id);
end $$;

-- ---------------------------------------------------------------------
-- Ocorrências de avaria
-- ---------------------------------------------------------------------
create function decidir_ocorrencia(p_id uuid, p_status status_ocorrencia, p_oficina text default null,
                                   p_valor_orcamento numeric default null, p_valor_desconto numeric default null,
                                   p_justificativa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; o ocorrencias_avaria;
begin
  op := _exigir_gestor();
  select * into o from ocorrencias_avaria where id = p_id for update;
  if not found then raise exception 'Ocorrência não encontrada.'; end if;
  if o.status in ('descontada', 'abonada') then
    raise exception 'Esta ocorrência já foi encerrada (%).', o.status;
  end if;
  if p_status = 'abonada' then
    if not ('gerente' = any(op.perfis)) then raise exception 'Somente o gerente pode abonar.'; end if;
    if length(trim(coalesce(p_justificativa, ''))) = 0 then raise exception 'O abono exige justificativa.'; end if;
  end if;
  if p_status = 'descontada' and coalesce(p_valor_desconto, o.valor_desconto) is null then
    raise exception 'Informe o valor descontado.';
  end if;
  update ocorrencias_avaria
     set status = p_status,
         oficina = coalesce(nullif(trim(p_oficina), ''), oficina),
         valor_orcamento = coalesce(p_valor_orcamento, valor_orcamento),
         valor_desconto = coalesce(p_valor_desconto, valor_desconto),
         justificativa = coalesce(nullif(trim(p_justificativa), ''), justificativa),
         decidido_por_id = op.id, decidido_em = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

-- ---------------------------------------------------------------------
-- Manutenção
-- ---------------------------------------------------------------------
create view situacao_manutencao with (security_invoker = true) as
with base as (
  select i.*, v.placa, v.km_atual,
         i.ultima_km + i.intervalo_km as proximo_km,
         (i.ultima_data + make_interval(months => i.intervalo_meses))::date as proxima_data,
         (now() at time zone 'America/Fortaleza')::date as hoje
    from itens_manutencao i
    join veiculos v on v.id = i.veiculo_id
   where i.ativo
)
select id, veiculo_id, placa, nome, descricao, intervalo_km, intervalo_meses, aviso_km_antes, aviso_dias_antes,
       ultima_km, ultima_data, km_atual, proximo_km, proxima_data,
       proximo_km - km_atual as faltam_km,
       proxima_data - hoje   as faltam_dias,
       case
         when proximo_km is null and proxima_data is null then 'sem_registro'
         when proximo_km - km_atual <= 0 or proxima_data - hoje <= 0 then 'vencido'
         when proximo_km - km_atual <= aviso_km_antes or proxima_data - hoje <= aviso_dias_antes then 'atencao'
         else 'ok'
       end as situacao
  from base;

create function registrar_manutencao(p_veiculo_id uuid, p_item_id uuid, p_data date, p_km int,
                                     p_descricao text, p_oficina text default null, p_custo numeric default null,
                                     p_anexo_url text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; novo_id uuid;
begin
  op := _exigir_gestor();
  if p_data is null then raise exception 'Informe a data.'; end if;
  if length(trim(coalesce(p_descricao, ''))) = 0 then raise exception 'Descreva o serviço feito.'; end if;
  insert into manutencoes_realizadas (item_id, veiculo_id, data, km, oficina, descricao, custo, anexo_url, registrado_por_id)
  values (p_item_id, p_veiculo_id, p_data, p_km, nullif(trim(p_oficina), ''), trim(p_descricao), p_custo, p_anexo_url, op.id)
  returning id into novo_id;
  if p_item_id is not null then
    update itens_manutencao set ultima_km = coalesce(p_km, ultima_km), ultima_data = p_data
     where id = p_item_id and veiculo_id = p_veiculo_id and (ultima_data is null or p_data >= ultima_data);
  end if;
  if p_km is not null then
    insert into leituras_km (veiculo_id, km, origem, registrado_por_id) values (p_veiculo_id, p_km, 'manutencao', op.id);
  end if;
  return jsonb_build_object('ok', true, 'id', novo_id);
end $$;

-- ---------------------------------------------------------------------
-- Usuários
-- ---------------------------------------------------------------------
create function _normalizar_telefone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  if length(d) in (10, 11) then d := '55' || d; end if;
  if d !~ '^55[0-9]{10,11}$' then
    raise exception 'Telefone inválido. Use DDD + número, ex.: (85) 99999-9999.';
  end if;
  return d;
end $$;

create function cadastrar_motorista(p_matricula text, p_nome text, p_telefone text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; novo usuarios;
begin
  op := _exigir_operador();
  if p_matricula !~ '^[0-9]{4,6}$' then raise exception 'A matrícula deve ter de 4 a 6 números.'; end if;
  if exists (select 1 from usuarios where matricula = p_matricula) then
    raise exception 'A matrícula % já está cadastrada.', p_matricula;
  end if;
  insert into usuarios (matricula, nome, perfis, telefone, criado_por_id)
  values (p_matricula, trim(p_nome), '{motorista}', _normalizar_telefone(p_telefone), op.id)
  returning * into novo;
  return jsonb_build_object('ok', true, 'id', novo.id, 'nome', novo.nome, 'matricula', novo.matricula);
end $$;

-- PIN do motorista criado na primeira assinatura, no aparelho do guardião
create function definir_pin_inicial(p_matricula text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; u usuarios;
begin
  op := _exigir_operador();
  select * into u from usuarios where matricula = p_matricula for update;
  if not found or not u.ativo then raise exception 'Matrícula não encontrada ou inativa.'; end if;
  if u.pin_hash is not null then raise exception 'Esta matrícula já tem PIN.'; end if;
  if u.id <> op.id and u.perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[] then
    raise exception 'Supervisores, gerente e guardiões criam o PIN no primeiro acesso ao aplicativo.';
  end if;
  perform _gravar_pin(u.id, p_pin);
  return jsonb_build_object('ok', true);
end $$;

create function zerar_pin(p_usuario_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _exigir_gestor();
  update usuarios set pin_hash = null, pin_erros = 0, bloqueado_ate = null where id = p_usuario_id;
  return jsonb_build_object('ok', true);
end $$;

create function alterar_meu_pin(p_pin_atual text, p_pin_novo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; r jsonb;
begin
  op := _exigir_operador();
  r := _verificar_pin(op.matricula, p_pin_atual);
  if not (r ->> 'ok')::boolean then return r; end if;
  perform _gravar_pin(op.id, p_pin_novo);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Visões para as telas
-- ---------------------------------------------------------------------
create view viagens_detalhe with (security_invoker = true) as
select v.*,
       ve.placa, ve.marca || ' ' || ve.modelo as veiculo,
       m.nome as motorista_nome, m.matricula as motorista_matricula,
       c.nome as criada_por_nome,
       a.nome as autorizador_nome,
       (select s.meio from assinaturas s where s.viagem_id = v.id and s.tipo = 'autorizacao') as autorizacao_meio
  from viagens v
  join veiculos ve on ve.id = v.veiculo_id
  join usuarios m on m.id = v.motorista_id
  join usuarios c on c.id = v.criada_por_id
  left join usuarios a on a.id = v.autorizador_id;

create view veiculos_painel with (security_invoker = true) as
select ve.*,
       va.id as viagem_ativa_id, va.numero as viagem_ativa_numero, va.status as viagem_ativa_status,
       va.motorista_nome, va.destino as viagem_ativa_destino, va.saida_em as viagem_ativa_saida_em,
       (select count(*) from situacao_manutencao s where s.veiculo_id = ve.id and s.situacao = 'vencido') as manut_vencidas,
       (select count(*) from situacao_manutencao s where s.veiculo_id = ve.id and s.situacao = 'atencao') as manut_atencao
  from veiculos ve
  left join viagens_detalhe va on va.veiculo_id = ve.id
       and va.status in ('aguardando_autorizacao', 'autorizada', 'em_transito');

-- Usuários sem colunas sensíveis
-- (sem security_invoker de propósito: lê pin_hash só para dizer se existe; filtra por perfil no where)
create view usuarios_publico as
select id, matricula, nome, perfis, telefone, ativo,
       (pin_hash is not null) as tem_pin,
       (bloqueado_ate is not null and bloqueado_ate > now()) as bloqueado,
       criado_em
  from usuarios
 where eh_operador();

-- ---------------------------------------------------------------------
-- Histórico automático
-- ---------------------------------------------------------------------
create function _auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare antes jsonb; depois jsonb;
begin
  antes  := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'pin_hash' - 'pin_erros' - 'bloqueado_ate' end;
  depois := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'pin_hash' - 'pin_erros' - 'bloqueado_ate' end;
  if tg_op = 'UPDATE' and antes = depois then return new; end if;
  insert into historico_eventos (tabela, registro_id, acao, usuario_id, dados_antes, dados_depois)
  values (tg_table_name, coalesce((depois ->> 'id'), (antes ->> 'id'))::uuid, lower(tg_op),
          (select id from usuarios where auth_id = auth.uid()), antes, depois);
  return coalesce(new, old);
end $$;

create trigger auditar_usuarios     after insert or update or delete on usuarios            for each row execute function _auditar();
create trigger auditar_veiculos     after insert or update or delete on veiculos            for each row execute function _auditar();
create trigger auditar_viagens      after insert or update or delete on viagens             for each row execute function _auditar();
create trigger auditar_assinaturas  after insert or update or delete on assinaturas         for each row execute function _auditar();
create trigger auditar_ocorrencias  after insert or update or delete on ocorrencias_avaria  for each row execute function _auditar();
create trigger auditar_leituras     after insert or update or delete on leituras_km         for each row execute function _auditar();
create trigger auditar_itens_manut  after insert or update or delete on itens_manutencao    for each row execute function _auditar();
create trigger auditar_manutencoes  after insert or update or delete on manutencoes_realizadas for each row execute function _auditar();
create trigger auditar_config       after insert or update or delete on configuracoes       for each row execute function _auditar();

-- ---------------------------------------------------------------------
-- Segurança: RLS e permissões
-- ---------------------------------------------------------------------
alter table usuarios               enable row level security;
alter table veiculos               enable row level security;
alter table configuracoes          enable row level security;
alter table viagens                enable row level security;
alter table links_assinatura       enable row level security;
alter table assinaturas            enable row level security;
alter table checklist_modelo       enable row level security;
alter table checklists             enable row level security;
alter table checklist_respostas    enable row level security;
alter table ocorrencias_avaria     enable row level security;
alter table leituras_km            enable row level security;
alter table itens_manutencao       enable row level security;
alter table manutencoes_realizadas enable row level security;
alter table historico_eventos      enable row level security;

-- Leitura para gerente, supervisores e guardiões
create policy leitura on usuarios               for select to authenticated using (eh_operador());
create policy leitura on veiculos               for select to authenticated using (eh_operador());
create policy leitura on configuracoes          for select to authenticated using (eh_operador());
create policy leitura on viagens                for select to authenticated using (eh_operador());
create policy leitura on assinaturas            for select to authenticated using (eh_operador());
create policy leitura on checklist_modelo       for select to authenticated using (eh_operador());
create policy leitura on checklists             for select to authenticated using (eh_operador());
create policy leitura on checklist_respostas    for select to authenticated using (eh_operador());
create policy leitura on ocorrencias_avaria     for select to authenticated using (eh_operador());
create policy leitura on leituras_km            for select to authenticated using (eh_operador());
create policy leitura on itens_manutencao       for select to authenticated using (eh_operador());
create policy leitura on manutencoes_realizadas for select to authenticated using (eh_operador());
create policy leitura on historico_eventos      for select to authenticated using (eh_gestor());

-- Escrita direta só onde não há regra de negócio envolvida (gestores)
create policy gestor_insere  on usuarios         for insert to authenticated with check (eh_gestor());
create policy gestor_altera  on usuarios         for update to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_insere  on veiculos         for insert to authenticated with check (eh_gestor());
create policy gestor_altera  on veiculos         for update to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_altera  on configuracoes    for update to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_insere  on checklist_modelo for insert to authenticated with check (eh_gestor());
create policy gestor_altera  on checklist_modelo for update to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_insere  on itens_manutencao for insert to authenticated with check (eh_gestor());
create policy gestor_altera  on itens_manutencao for update to authenticated using (eh_gestor()) with check (eh_gestor());

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on veiculos, configuracoes, viagens, assinaturas, checklist_modelo, checklists,
               checklist_respostas, ocorrencias_avaria, leituras_km, itens_manutencao,
               manutencoes_realizadas, historico_eventos,
               situacao_manutencao, viagens_detalhe, veiculos_painel, usuarios_publico
  to authenticated;
grant select (id, auth_id, matricula, nome, perfis, telefone, ativo, criado_por_id, criado_em) on usuarios to authenticated;
grant insert (matricula, nome, perfis, telefone, criado_por_id) on usuarios to authenticated;
grant update (nome, perfis, telefone, ativo) on usuarios to authenticated;
grant insert, update on veiculos, checklist_modelo, itens_manutencao to authenticated;
grant update on configuracoes to authenticated;

grant execute on function
  usuario_atual_id(), tem_perfil(perfil_usuario[]), eh_gerente(), eh_gestor(), eh_operador(),
  texto_termo(uuid, tipo_assinatura),
  criar_saida(uuid, uuid, text, text, timestamptz, text),
  autorizar_saida(uuid, text, text, text, text, text),
  criar_link_autorizacao(uuid, uuid),
  cancelar_saida(uuid, text),
  registrar_retirada(uuid, text, text, jsonb, text, int, text, text),
  registrar_devolucao(uuid, text, text, jsonb, text, int, text, text),
  decidir_ocorrencia(uuid, status_ocorrencia, text, numeric, numeric, text),
  corrigir_km(uuid, int, text),
  registrar_manutencao(uuid, uuid, date, int, text, text, numeric, text),
  cadastrar_motorista(text, text, text),
  definir_pin_inicial(text, text),
  zerar_pin(uuid),
  alterar_meu_pin(text, text)
  to authenticated;

grant execute on function ver_link(text), assinar_link(text, text, text, text, text, text) to anon, authenticated;

grant execute on function auth_verificar_login(text, text), auth_criar_pin(text, text), auth_vincular(uuid, uuid)
  to service_role;

-- ---------------------------------------------------------------------
-- Recursos do Supabase (ignorados fora dele)
-- ---------------------------------------------------------------------
do $$
begin
  -- Atualização em tempo real das telas
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table viagens;
  end if;
  -- Pasta de fotos do checklist
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false) on conflict do nothing;
    execute $p$ create policy fotos_envio on storage.objects for insert to authenticated
                with check (bucket_id = 'fotos' and public.eh_operador()) $p$;
    execute $p$ create policy fotos_leitura on storage.objects for select to authenticated
                using (bucket_id = 'fotos' and public.eh_operador()) $p$;
  end if;
end $$;
