-- Guardião registra manutenção; Supervisor ou Gerente valida.
-- O plano e o KM só mudam depois da validação.

alter table manutencoes_realizadas
  add column if not exists status text not null default 'validada'
    check (status in ('pendente', 'validada', 'recusada')),
  add column if not exists validado_por_id uuid references usuarios (id),
  add column if not exists validado_em timestamptz,
  add column if not exists motivo_recusa text;

-- Aplica um serviço validado: atualiza os itens do plano e o KM do veículo.
create or replace function _aplicar_servico(p_servico_id uuid, p_usuario_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m record; atual int; ve uuid; km_serv int;
begin
  for m in select * from manutencoes_realizadas where servico_id = p_servico_id loop
    ve := m.veiculo_id; km_serv := m.km;
    if m.item_id is not null then
      update itens_manutencao set ultima_km = coalesce(m.km, ultima_km), ultima_data = m.data
       where id = m.item_id and (ultima_data is null or m.data >= ultima_data);
    end if;
  end loop;
  if km_serv is not null then
    select km_atual into atual from veiculos where id = ve for update;
    if km_serv > atual then
      insert into leituras_km (veiculo_id, km, origem, registrado_por_id) values (ve, km_serv, 'manutencao', p_usuario_id);
    end if;
  end if;
end $$;
revoke all on function _aplicar_servico(uuid, uuid) from public, anon, authenticated;

create or replace function registrar_servico(
  p_veiculo_id uuid, p_itens uuid[], p_data date, p_km int, p_descricao text,
  p_oficina text default null, p_custo numeric default null, p_anexo_url text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  op usuarios;
  atual int;
  sid uuid := gen_random_uuid();
  it uuid;
  qtd int := 0;
  gestor boolean;
  st text;
begin
  op := _exigir_operador();
  gestor := op.perfis && '{gerente,supervisor}'::perfil_usuario[];
  st := case when gestor then 'validada' else 'pendente' end;

  select km_atual into atual from veiculos where id = p_veiculo_id for update;
  if not found then raise exception 'Veículo não encontrado.'; end if;
  if p_data is null then raise exception 'Informe a data do serviço.'; end if;
  if p_data > (now() at time zone 'America/Fortaleza')::date then raise exception 'A data não pode ser no futuro.'; end if;
  if length(trim(coalesce(p_descricao, ''))) = 0 then raise exception 'Descreva o serviço feito.'; end if;
  if p_km is not null and (p_km < 0 or p_km > atual + 3000) then
    raise exception 'KM informado (%) está mais de 3.000 km acima do último registrado (%). Confira o número.', p_km, atual;
  end if;
  if p_custo is not null and p_custo < 0 then raise exception 'Custo inválido.'; end if;

  if coalesce(array_length(p_itens, 1), 0) = 0 then
    insert into manutencoes_realizadas (servico_id, item_id, veiculo_id, data, km, oficina, descricao, custo, anexo_url,
                                        registrado_por_id, status, validado_por_id, validado_em)
    values (sid, null, p_veiculo_id, p_data, p_km, nullif(trim(p_oficina), ''), trim(p_descricao), p_custo, p_anexo_url,
            op.id, st, case when gestor then op.id end, case when gestor then now() end);
  else
    foreach it in array p_itens loop
      if not exists (select 1 from itens_manutencao where id = it and veiculo_id = p_veiculo_id) then
        raise exception 'Item de manutenção não pertence a este veículo.';
      end if;
      insert into manutencoes_realizadas (servico_id, item_id, veiculo_id, data, km, oficina, descricao, custo, anexo_url,
                                          registrado_por_id, status, validado_por_id, validado_em)
      values (sid, it, p_veiculo_id, p_data, p_km, nullif(trim(p_oficina), ''), trim(p_descricao),
              case when qtd = 0 then p_custo end, p_anexo_url,
              op.id, st, case when gestor then op.id end, case when gestor then now() end);
      qtd := qtd + 1;
    end loop;
  end if;

  if gestor then perform _aplicar_servico(sid, op.id); end if;
  return jsonb_build_object('ok', true, 'servico_id', sid, 'itens', qtd, 'status', st);
end $$;

create or replace function validar_servico(p_servico_id uuid, p_decisao text, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; st text; n int;
begin
  op := _exigir_gestor();
  if p_decisao not in ('validar', 'recusar') then raise exception 'Decisão inválida.'; end if;
  select status into st from manutencoes_realizadas where servico_id = p_servico_id limit 1 for update;
  if not found then raise exception 'Serviço não encontrado.'; end if;
  if st <> 'pendente' then raise exception 'Este serviço já foi %.', case st when 'validada' then 'validado' else 'recusado' end; end if;
  if p_decisao = 'recusar' and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da recusa.';
  end if;

  update manutencoes_realizadas
     set status = case when p_decisao = 'validar' then 'validada' else 'recusada' end,
         validado_por_id = op.id, validado_em = now(),
         motivo_recusa = case when p_decisao = 'recusar' then trim(p_motivo) end
   where servico_id = p_servico_id;
  get diagnostics n = row_count;

  if p_decisao = 'validar' then perform _aplicar_servico(p_servico_id, op.id); end if;
  return jsonb_build_object('ok', true, 'status', case when p_decisao = 'validar' then 'validada' else 'recusada' end, 'itens', n);
end $$;

drop view if exists historico_servicos;
create view historico_servicos with (security_invoker = true) as
select
  coalesce(m.servico_id, m.id) as servico_id,
  m.veiculo_id,
  min(m.data) as data,
  min(m.km) as km,
  min(m.oficina) as oficina,
  min(m.descricao) as descricao,
  sum(m.custo) as custo,
  min(m.anexo_url) as anexo_url,
  string_agg(i.nome, ', ' order by i.nome) as itens,
  array_remove(array_agg(m.item_id), null) as item_ids,
  min(m.status) as status,
  min(u.nome) as registrado_por,
  min(v.nome) as validado_por,
  min(m.validado_em) as validado_em,
  min(m.motivo_recusa) as motivo_recusa,
  min(m.criado_em) as criado_em
from manutencoes_realizadas m
left join itens_manutencao i on i.id = m.item_id
left join usuarios u on u.id = m.registrado_por_id
left join usuarios v on v.id = m.validado_por_id
group by coalesce(m.servico_id, m.id), m.veiculo_id;

grant select on historico_servicos to authenticated;
revoke all on function registrar_servico(uuid, uuid[], date, int, text, text, numeric, text) from public, anon;
grant execute on function registrar_servico(uuid, uuid[], date, int, text, text, numeric, text) to authenticated;
revoke all on function validar_servico(uuid, text, text) from public, anon;
grant execute on function validar_servico(uuid, text, text) to authenticated;
