-- Já aplicada no projeto jwmmsuzgeiwbguqotntq em 17/12/2026 (não rodar de novo)
drop view if exists usuarios_publico;

create function listar_usuarios()
returns table (id uuid, matricula text, nome text, perfis perfil_usuario[], telefone text, ativo boolean,
               tem_pin boolean, bloqueado boolean, criado_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_operador() then
    raise exception 'Acesso não permitido para este usuário.';
  end if;
  return query
    select u.id, u.matricula, u.nome, u.perfis, u.telefone, u.ativo,
           (u.pin_hash is not null), (u.bloqueado_ate is not null and u.bloqueado_ate > now()), u.criado_em
      from usuarios u
     order by u.nome;
end $$;
revoke execute on function listar_usuarios() from public, anon;
grant execute on function listar_usuarios() to authenticated;

alter function eh_gerente() set search_path = public;
alter function eh_gestor() set search_path = public;
alter function eh_operador() set search_path = public;
alter function _hora_local(timestamptz) set search_path = public;
alter function _normalizar_telefone(text) set search_path = public;

create policy leitura on links_assinatura for select to authenticated using (eh_gestor());
grant select (id, viagem_id, tipo, signatario_id, criado_por_id, criado_em, expira_em, usado_em, cancelado_em)
  on links_assinatura to authenticated;
