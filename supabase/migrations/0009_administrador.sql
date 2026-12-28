-- Administrador: cadastra e edita usuários e os itens do checklist.
-- Não autoriza saídas, não valida manutenção e não decide avarias ou multas.

create or replace function _exigir_admin_usuarios() returns usuarios
language plpgsql stable security definer set search_path = public as $$
declare u usuarios;
begin
  u := _exigir_operador();
  if not (u.perfis && '{gerente,supervisor,administrador}'::perfil_usuario[]) then
    raise exception 'Somente Supervisor, Gerente ou Administrador pode fazer isso.';
  end if;
  return u;
end $$;
revoke all on function _exigir_admin_usuarios() from public, anon;

create or replace function salvar_usuario(p_id uuid, p_matricula text, p_nome text, p_telefone text, p_perfis perfil_usuario[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare op usuarios; u usuarios; novo uuid; ger boolean; adm boolean;
begin
  op := _exigir_admin_usuarios();
  ger := 'gerente' = any(op.perfis);
  adm := ger or 'administrador' = any(op.perfis);
  if p_matricula !~ '^[0-9]{4,6}$' then raise exception 'A matrícula deve ter de 4 a 6 números.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 3 then raise exception 'Informe o nome completo.'; end if;
  if coalesce(array_length(p_perfis, 1), 0) = 0 then raise exception 'Escolha pelo menos uma função.'; end if;
  if 'gerente' = any(p_perfis) and not ger then raise exception 'Somente o Gerente pode cadastrar outro gerente.'; end if;
  if 'administrador' = any(p_perfis) and not (p_perfis && '{gerente,supervisor,guardiao}'::perfil_usuario[]) then
    raise exception 'A função Administrador precisa vir junto com Gerente, Supervisor ou Guardião da Chave.';
  end if;
  if 'administrador' = any(p_perfis) and not adm
     and (p_id is null or not exists (select 1 from usuarios where id = p_id and 'administrador' = any(perfis))) then
    raise exception 'Somente o Gerente ou um Administrador pode dar a função Administrador.';
  end if;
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
    if u.id = op.id and not (p_perfis && '{gerente,supervisor,administrador}'::perfil_usuario[]) then
      raise exception 'Você não pode tirar de si mesmo a função de Supervisor, Gerente ou Administrador.';
    end if;
    if 'administrador' = any(u.perfis) and not ('administrador' = any(p_perfis)) and not adm then
      raise exception 'Somente o Gerente ou um Administrador pode tirar a função Administrador.';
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
  op := _exigir_admin_usuarios();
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
  op := _exigir_admin_usuarios();
  select * into u from usuarios where id = p_usuario_id for update;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if u.id = op.id then raise exception 'Para trocar o seu PIN, use "Alterar Meu PIN" na Conta.'; end if;
  if 'gerente' = any(u.perfis) and not ('gerente' = any(op.perfis)) then raise exception 'Somente o Gerente zera o PIN do gerente.'; end if;
  update usuarios set pin_hash = null, pin_erros = 0, bloqueado_ate = null where id = p_usuario_id;
  return jsonb_build_object('ok', true);
end $$;


create or replace function salvar_item_checklist(p_id uuid, p_grupo text, p_descricao text, p_aplica_a text,
                                                 p_exige_foto boolean, p_ativo boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; novo uuid;
begin
  op := _exigir_admin_usuarios();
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
  op := _exigir_admin_usuarios();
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
