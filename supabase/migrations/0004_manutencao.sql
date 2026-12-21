-- Etapa 5: registro de serviços com vários itens, edição do plano e histórico de KM.

alter table manutencoes_realizadas add column if not exists servico_id uuid;
create index if not exists manutencoes_servico on manutencoes_realizadas (veiculo_id, data desc, servico_id);

-- Um serviço (ex.: revisão na oficina) pode cobrir vários itens do plano.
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
begin
  op := _exigir_gestor();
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
    insert into manutencoes_realizadas (servico_id, item_id, veiculo_id, data, km, oficina, descricao, custo, anexo_url, registrado_por_id)
    values (sid, null, p_veiculo_id, p_data, p_km, nullif(trim(p_oficina), ''), trim(p_descricao), p_custo, p_anexo_url, op.id);
  else
    foreach it in array p_itens loop
      if not exists (select 1 from itens_manutencao where id = it and veiculo_id = p_veiculo_id) then
        raise exception 'Item de manutenção não pertence a este veículo.';
      end if;
      -- o custo fica só na primeira linha, para não somar em dobro
      insert into manutencoes_realizadas (servico_id, item_id, veiculo_id, data, km, oficina, descricao, custo, anexo_url, registrado_por_id)
      values (sid, it, p_veiculo_id, p_data, p_km, nullif(trim(p_oficina), ''), trim(p_descricao),
              case when qtd = 0 then p_custo end, p_anexo_url, op.id);
      update itens_manutencao set ultima_km = coalesce(p_km, ultima_km), ultima_data = p_data
       where id = it and (ultima_data is null or p_data >= ultima_data);
      qtd := qtd + 1;
    end loop;
  end if;

  if p_km is not null and p_km > atual then
    insert into leituras_km (veiculo_id, km, origem, registrado_por_id) values (p_veiculo_id, p_km, 'manutencao', op.id);
  end if;
  return jsonb_build_object('ok', true, 'servico_id', sid, 'itens', qtd);
end $$;

-- Criar ou editar um item do plano. Desativar em vez de apagar.
create or replace function salvar_item_manutencao(
  p_id uuid, p_veiculo_id uuid, p_nome text, p_descricao text,
  p_intervalo_km int, p_intervalo_meses int,
  p_aviso_km_antes int default 1000, p_aviso_dias_antes int default 30, p_ativo boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; novo uuid;
begin
  op := _exigir_gestor();
  if length(trim(coalesce(p_nome, ''))) = 0 then raise exception 'Informe o nome do item.'; end if;
  if p_intervalo_km is null and p_intervalo_meses is null then
    raise exception 'Informe o intervalo em KM, em meses ou os dois.';
  end if;
  if coalesce(p_intervalo_km, 1) <= 0 or coalesce(p_intervalo_meses, 1) <= 0 then raise exception 'Intervalo inválido.'; end if;
  if coalesce(p_aviso_km_antes, 0) < 0 or coalesce(p_aviso_dias_antes, 0) < 0 then raise exception 'Aviso inválido.'; end if;

  if p_id is null then
    if not exists (select 1 from veiculos where id = p_veiculo_id) then raise exception 'Veículo não encontrado.'; end if;
    insert into itens_manutencao (veiculo_id, nome, descricao, intervalo_km, intervalo_meses, aviso_km_antes, aviso_dias_antes, personalizado, ativo)
    values (p_veiculo_id, trim(p_nome), nullif(trim(p_descricao), ''), p_intervalo_km, p_intervalo_meses,
            coalesce(p_aviso_km_antes, 1000), coalesce(p_aviso_dias_antes, 30), true, coalesce(p_ativo, true))
    returning id into novo;
  else
    update itens_manutencao
       set nome = trim(p_nome), descricao = nullif(trim(p_descricao), ''),
           intervalo_km = p_intervalo_km, intervalo_meses = p_intervalo_meses,
           aviso_km_antes = coalesce(p_aviso_km_antes, aviso_km_antes),
           aviso_dias_antes = coalesce(p_aviso_dias_antes, aviso_dias_antes),
           ativo = coalesce(p_ativo, ativo)
     where id = p_id
    returning id into novo;
    if novo is null then raise exception 'Item não encontrado.'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', novo);
end $$;

-- Histórico de serviços (um registro por serviço, com os itens juntos).
create or replace view historico_servicos with (security_invoker = true) as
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
  min(u.nome) as registrado_por,
  min(m.criado_em) as criado_em
from manutencoes_realizadas m
left join itens_manutencao i on i.id = m.item_id
left join usuarios u on u.id = m.registrado_por_id
group by coalesce(m.servico_id, m.id), m.veiculo_id;

-- Histórico de leituras de KM com o nome de quem registrou.
create or replace view historico_km with (security_invoker = true) as
select l.id, l.veiculo_id, l.km, l.origem, l.registrado_em, l.justificativa,
       u.nome as registrado_por, v.numero as viagem_numero
from leituras_km l
left join usuarios u on u.id = l.registrado_por_id
left join viagens v on v.id = l.viagem_id;

grant select on historico_servicos, historico_km to authenticated;
revoke all on function registrar_servico(uuid, uuid[], date, int, text, text, numeric, text) from public, anon;
revoke all on function salvar_item_manutencao(uuid, uuid, text, text, int, int, int, int, boolean) from public, anon;
grant execute on function registrar_servico(uuid, uuid[], date, int, text, text, numeric, text) to authenticated;
grant execute on function salvar_item_manutencao(uuid, uuid, text, text, int, int, int, int, boolean) to authenticated;
