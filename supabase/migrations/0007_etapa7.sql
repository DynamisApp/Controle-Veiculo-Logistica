-- Etapa 7: assinatura do motorista pelo próprio celular, cadastro de usuários e itens do checklist.

CREATE OR REPLACE FUNCTION public._registrar_retirada(p_op uuid, p_meio meio_assinatura, p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb, p_nivel_combustivel text, p_km integer DEFAULT NULL::integer, p_observacoes text DEFAULT NULL::text, p_dispositivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  select * into op from usuarios where id = p_op and ativo;
  if not found then raise exception 'Operador inválido.'; end if;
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
          coalesce(p_meio, case when m.id = op.id then 'proprio_aparelho' else 'aparelho_guardiao' end::meio_assinatura),
          case when p_meio is not null or m.id = op.id then null else op.id end,
          _texto_termo('retirada', v.id, m.id), p_dispositivo)
  returning id into ass_id;

  c := _gravar_checklist(v, 'retirada', op, ass_id, p_respostas, p_nivel_combustivel, p_km, p_observacoes);
  perform _registrar_km_viagem(v.veiculo_id, p_km, 'retirada', v.id, op.id);

  update viagens set status = 'em_transito', saida_em = now(), km_inicial = p_km,
                     conduzida_pelo_motorista = (m.id = op.id)
   where id = v.id;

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
end $function$;

create or replace function registrar_retirada(p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb,
  p_nivel_combustivel text, p_km int default null, p_observacoes text default null, p_dispositivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare op usuarios;
begin
  op := _exigir_operador();
  return _registrar_retirada(op.id, null, p_viagem_id, p_matricula, p_pin, p_respostas, p_nivel_combustivel, p_km, p_observacoes, p_dispositivo);
end $$;
revoke all on function _registrar_retirada(uuid, meio_assinatura, uuid, text, text, jsonb, text, int, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._registrar_devolucao(p_op uuid, p_meio meio_assinatura, p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb, p_nivel_combustivel text, p_km integer DEFAULT NULL::integer, p_observacoes text DEFAULT NULL::text, p_dispositivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  select * into op from usuarios where id = p_op and ativo;
  if not found then raise exception 'Operador inválido.'; end if;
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
          coalesce(p_meio, case when m.id = op.id then 'proprio_aparelho' else 'aparelho_guardiao' end::meio_assinatura),
          case when p_meio is not null or m.id = op.id then null else op.id end,
          _texto_termo('devolucao', v.id, m.id), p_dispositivo)
  returning id into ass_id;

  c := _gravar_checklist(v, 'devolucao', op, ass_id, p_respostas, p_nivel_combustivel, p_km, p_observacoes);
  perform _registrar_km_viagem(v.veiculo_id, p_km, 'devolucao', v.id, op.id);

  update viagens set status = 'concluida', chegada_em = now(), km_final = p_km,
                     devolucao_registrada_por_id = op.id
   where id = v.id;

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
end $function$;

create or replace function registrar_devolucao(p_viagem_id uuid, p_matricula text, p_pin text, p_respostas jsonb,
  p_nivel_combustivel text, p_km int default null, p_observacoes text default null, p_dispositivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare op usuarios;
begin
  op := _exigir_operador();
  return _registrar_devolucao(op.id, null, p_viagem_id, p_matricula, p_pin, p_respostas, p_nivel_combustivel, p_km, p_observacoes, p_dispositivo);
end $$;
revoke all on function _registrar_devolucao(uuid, meio_assinatura, uuid, text, text, jsonb, text, int, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Assinatura remota: o guardião prepara o checklist e o motorista assina no próprio celular
-- ---------------------------------------------------------------------
create table if not exists checklists_remotos (
  id             uuid primary key default gen_random_uuid(),
  viagem_id      uuid not null references viagens (id),
  tipo           tipo_checklist not null,
  token_hash     text not null unique,
  criado_por_id  uuid not null references usuarios (id),
  dados          jsonb not null,
  expira_em      timestamptz not null,
  usado_em       timestamptz,
  cancelado_em   timestamptz,
  criado_em      timestamptz not null default now()
);
alter table checklists_remotos enable row level security;

create or replace function preparar_assinatura_remota(
  p_viagem_id uuid, p_tipo tipo_checklist, p_respostas jsonb, p_nivel_combustivel text,
  p_km int default null, p_observacoes text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare op usuarios; v viagens; m usuarios; token text; expira timestamptz;
begin
  op := _exigir_operador();
  select * into v from viagens where id = p_viagem_id;
  if not found then raise exception 'Saída não encontrada.'; end if;
  if (p_tipo = 'retirada' and v.status <> 'autorizada') or (p_tipo = 'devolucao' and v.status <> 'em_transito') then
    raise exception 'A saída nº % não está pronta para %.', v.numero, case p_tipo when 'retirada' then 'a retirada' else 'a devolução' end;
  end if;
  if p_nivel_combustivel is null then raise exception 'Informe o nível de combustível.'; end if;
  select * into m from usuarios where id = v.motorista_id;

  update checklists_remotos set cancelado_em = now()
   where viagem_id = v.id and tipo = p_tipo and usado_em is null and cancelado_em is null;

  token := encode(gen_random_bytes(18), 'hex');
  expira := now() + interval '30 minutes';
  insert into checklists_remotos (viagem_id, tipo, token_hash, criado_por_id, dados, expira_em)
  values (v.id, p_tipo, encode(digest(token, 'sha256'), 'hex'), op.id,
          jsonb_build_object('respostas', p_respostas, 'nivel_combustivel', p_nivel_combustivel,
                             'km', p_km, 'observacoes', nullif(trim(p_observacoes), '')),
          expira);
  return jsonb_build_object('ok', true, 'token', token,
                            'expira_hora', to_char(expira at time zone 'America/Fortaleza', 'HH24:MI'),
                            'telefone', m.telefone, 'motorista', m.nome);
end $$;

create or replace function _checklist_remoto_valido(p_token text) returns checklists_remotos
language plpgsql stable security definer set search_path = public, extensions as $$
declare c checklists_remotos;
begin
  select * into c from checklists_remotos where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if not found then raise exception 'Link inválido.'; end if;
  if c.usado_em is not null then raise exception 'Este checklist já foi assinado.'; end if;
  if c.cancelado_em is not null then raise exception 'Este link foi substituído por um novo. Peça o link mais recente ao guardião.'; end if;
  if c.expira_em < now() then raise exception 'O link expirou. Peça ao guardião para enviar de novo.'; end if;
  return c;
end $$;

create or replace function ver_assinatura_remota(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c checklists_remotos; v viagens; ve veiculos; m usuarios; g usuarios; probs jsonb;
begin
  begin
    c := _checklist_remoto_valido(p_token);
  exception when others then
    return jsonb_build_object('ok', false, 'erro', 'link', 'mensagem', sqlerrm);
  end;
  select * into v from viagens where id = c.viagem_id;
  select * into ve from veiculos where id = v.veiculo_id;
  select * into m from usuarios where id = v.motorista_id;
  select * into g from usuarios where id = c.criado_por_id;
  select coalesce(jsonb_agg(jsonb_build_object('item', cm.descricao, 'observacao', r ->> 'observacao') order by cm.ordem), '[]')
    into probs
    from jsonb_array_elements(c.dados -> 'respostas') r
    join checklist_modelo cm on cm.id = (r ->> 'item_id')::uuid
   where r ->> 'resultado' = 'problema';
  return jsonb_build_object(
    'ok', true, 'tipo', c.tipo, 'numero', v.numero, 'placa', ve.placa, 'veiculo', ve.marca || ' ' || ve.modelo,
    'destino', v.destino, 'motorista', m.nome, 'motorista_matricula', m.matricula,
    'tem_pin', m.pin_hash is not null,
    'acessa_app', m.perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[],
    'guardiao', g.nome, 'nivel_combustivel', c.dados ->> 'nivel_combustivel', 'km', (c.dados ->> 'km')::int,
    'observacoes', c.dados ->> 'observacoes', 'problemas', probs,
    'expira_hora', to_char(c.expira_em at time zone 'America/Fortaleza', 'HH24:MI'),
    'texto_termo', _texto_termo(c.tipo::text::tipo_assinatura, v.id, m.id));
end $$;

create or replace function assinar_remoto(p_token text, p_matricula text, p_pin text, p_dispositivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c checklists_remotos; r jsonb;
begin
  select * into c from checklists_remotos
   where id = (_checklist_remoto_valido(p_token)).id for update;
  if c.usado_em is not null then raise exception 'Este checklist já foi assinado.'; end if;
  if c.tipo = 'retirada' then
    r := _registrar_retirada(c.criado_por_id, 'link_whatsapp', c.viagem_id, p_matricula, p_pin, c.dados -> 'respostas',
                             c.dados ->> 'nivel_combustivel', (c.dados ->> 'km')::int, c.dados ->> 'observacoes', p_dispositivo);
  else
    r := _registrar_devolucao(c.criado_por_id, 'link_whatsapp', c.viagem_id, p_matricula, p_pin, c.dados -> 'respostas',
                              c.dados ->> 'nivel_combustivel', (c.dados ->> 'km')::int, c.dados ->> 'observacoes', p_dispositivo);
  end if;
  if (r ->> 'ok')::boolean then
    update checklists_remotos set usado_em = now() where id = c.id;
  end if;
  return r;
end $$;

-- Motorista sem acesso ao app cria o PIN pelo próprio link (quem acessa o app usa o primeiro acesso)
create or replace function criar_pin_remoto(p_token text, p_matricula text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c checklists_remotos; m usuarios;
begin
  c := _checklist_remoto_valido(p_token);
  select u.* into m from usuarios u join viagens v on v.motorista_id = u.id where v.id = c.viagem_id for update of u;
  if m.matricula <> p_matricula then raise exception 'Quem cria o PIN é o motorista da saída (matrícula %).', m.matricula; end if;
  if m.pin_hash is not null then raise exception 'Esta matrícula já tem PIN.'; end if;
  if m.perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[] then
    raise exception 'Supervisores, gerente e guardiões criam o PIN no primeiro acesso ao aplicativo.';
  end if;
  perform _gravar_pin(m.id, p_pin);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function _checklist_remoto_valido(text) from public, anon, authenticated;
revoke all on function preparar_assinatura_remota(uuid, tipo_checklist, jsonb, text, int, text) from public, anon;
grant execute on function preparar_assinatura_remota(uuid, tipo_checklist, jsonb, text, int, text) to authenticated;
revoke all on function ver_assinatura_remota(text) from public;
revoke all on function assinar_remoto(text, text, text, text) from public;
revoke all on function criar_pin_remoto(text, text, text) from public;
grant execute on function ver_assinatura_remota(text) to anon, authenticated;
grant execute on function assinar_remoto(text, text, text, text) to anon, authenticated;
grant execute on function criar_pin_remoto(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Usuários
-- ---------------------------------------------------------------------
create or replace function salvar_usuario(p_id uuid, p_matricula text, p_nome text, p_telefone text, p_perfis perfil_usuario[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare op usuarios; u usuarios; novo uuid; ger boolean;
begin
  op := _exigir_gestor();
  ger := 'gerente' = any(op.perfis);
  if p_matricula !~ '^[0-9]{4,6}$' then raise exception 'A matrícula deve ter de 4 a 6 números.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 3 then raise exception 'Informe o nome completo.'; end if;
  if coalesce(array_length(p_perfis, 1), 0) = 0 then raise exception 'Escolha pelo menos uma função.'; end if;
  if 'gerente' = any(p_perfis) and not ger then raise exception 'Somente o Gerente pode cadastrar outro gerente.'; end if;
  if exists (select 1 from usuarios where matricula = p_matricula and id is distinct from p_id) then
    raise exception 'A matrícula % já está cadastrada.', p_matricula;
  end if;

  if p_id is null then
    insert into usuarios (matricula, nome, perfis, telefone, criado_por_id)
    values (p_matricula, trim(p_nome), p_perfis, _normalizar_telefone(p_telefone), op.id)
    returning id into novo;
  else
    select * into u from usuarios where id = p_id for update;
    if not found then raise exception 'Usuário não encontrado.'; end if;
    if 'gerente' = any(u.perfis) and not ger then raise exception 'Somente o Gerente altera o cadastro do gerente.'; end if;
    if u.id = op.id and not (p_perfis && '{gerente,supervisor}'::perfil_usuario[]) then
      raise exception 'Você não pode tirar de si mesmo a função de Supervisor ou Gerente.';
    end if;
    if u.matricula <> p_matricula and u.auth_id is not null then
      raise exception 'A matrícula de quem já entrou no aplicativo não pode ser trocada.';
    end if;
    update usuarios set matricula = p_matricula, nome = trim(p_nome), perfis = p_perfis,
                        telefone = _normalizar_telefone(p_telefone)
     where id = p_id
    returning id into novo;
  end if;
  return jsonb_build_object('ok', true, 'id', novo);
end $$;

create or replace function definir_ativo_usuario(p_id uuid, p_ativo boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; u usuarios;
begin
  op := _exigir_gestor();
  select * into u from usuarios where id = p_id for update;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if u.id = op.id then raise exception 'Você não pode desativar a si mesmo.'; end if;
  if 'gerente' = any(u.perfis) and not ('gerente' = any(op.perfis)) then raise exception 'Somente o Gerente altera o cadastro do gerente.'; end if;
  if not p_ativo and exists (select 1 from viagens where motorista_id = u.id and status in ('aguardando_autorizacao', 'autorizada', 'em_transito')) then
    raise exception '% tem uma saída em andamento. Encerre a saída antes de desativar.', u.nome;
  end if;
  update usuarios set ativo = p_ativo where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function zerar_pin(p_usuario_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; u usuarios;
begin
  op := _exigir_gestor();
  select * into u from usuarios where id = p_usuario_id for update;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if u.id = op.id then raise exception 'Para trocar o seu PIN, use "Alterar Meu PIN" na Conta.'; end if;
  if 'gerente' = any(u.perfis) and not ('gerente' = any(op.perfis)) then raise exception 'Somente o Gerente zera o PIN do gerente.'; end if;
  update usuarios set pin_hash = null, pin_erros = 0, bloqueado_ate = null where id = p_usuario_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function salvar_usuario(uuid, text, text, text, perfil_usuario[]) from public, anon;
revoke all on function definir_ativo_usuario(uuid, boolean) from public, anon;
grant execute on function salvar_usuario(uuid, text, text, text, perfil_usuario[]) to authenticated;
grant execute on function definir_ativo_usuario(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Itens do checklist
-- ---------------------------------------------------------------------
create or replace function salvar_item_checklist(p_id uuid, p_grupo text, p_descricao text, p_aplica_a text,
                                                 p_exige_foto boolean, p_ativo boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; novo uuid;
begin
  op := _exigir_gestor();
  if p_grupo not in ('limpeza', 'organizacao', 'condicoes') then raise exception 'Grupo inválido.'; end if;
  if p_aplica_a not in ('retirada', 'devolucao', 'ambos') then raise exception 'Escolha quando o item aparece.'; end if;
  if length(trim(coalesce(p_descricao, ''))) < 3 then raise exception 'Descreva o item.'; end if;
  if p_id is null then
    insert into checklist_modelo (grupo, descricao, aplica_a, exige_foto_se_problema, ordem, ativo)
    values (p_grupo, trim(p_descricao), p_aplica_a, coalesce(p_exige_foto, false),
            coalesce((select max(ordem) from checklist_modelo where grupo = p_grupo), 0) + 1, coalesce(p_ativo, true))
    returning id into novo;
  else
    update checklist_modelo
       set grupo = p_grupo, descricao = trim(p_descricao), aplica_a = p_aplica_a,
           exige_foto_se_problema = coalesce(p_exige_foto, false), ativo = coalesce(p_ativo, true),
           ordem = case when grupo = p_grupo then ordem
                        else coalesce((select max(ordem) from checklist_modelo where grupo = p_grupo), 0) + 1 end
     where id = p_id
    returning id into novo;
    if novo is null then raise exception 'Item não encontrado.'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', novo);
end $$;

create or replace function mover_item_checklist(p_id uuid, p_para_cima boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; a checklist_modelo; b checklist_modelo;
begin
  op := _exigir_gestor();
  select * into a from checklist_modelo where id = p_id;
  if not found then raise exception 'Item não encontrado.'; end if;
  -- renumera o grupo (1, 2, 3...) e troca com o vizinho
  update checklist_modelo c set ordem = n.pos
    from (select id, row_number() over (order by ordem, descricao) as pos from checklist_modelo where grupo = a.grupo) n
   where c.id = n.id;
  select * into a from checklist_modelo where id = p_id;
  select * into b from checklist_modelo
   where grupo = a.grupo and ordem = a.ordem + case when p_para_cima then -1 else 1 end;
  if not found then return jsonb_build_object('ok', true); end if;
  update checklist_modelo set ordem = b.ordem where id = a.id;
  update checklist_modelo set ordem = a.ordem where id = b.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function salvar_item_checklist(uuid, text, text, text, boolean, boolean) from public, anon;
revoke all on function mover_item_checklist(uuid, boolean) from public, anon;
grant execute on function salvar_item_checklist(uuid, text, text, text, boolean, boolean) to authenticated;
grant execute on function mover_item_checklist(uuid, boolean) to authenticated;
