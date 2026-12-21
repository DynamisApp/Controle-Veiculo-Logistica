-- Etapa 6: decisão das ocorrências de avaria, multas de trânsito e dados dos formulários oficiais.

-- Avarias: dados do desconto (GC-F01-POP-19)
alter table ocorrencias_avaria
  add column if not exists parcelas int check (parcelas between 1 and 24),
  add column if not exists empresa text,
  add column if not exists centro_custo text,
  add column if not exists projeto text;

-- Multas de trânsito (GC-F02-POP-19)
create table if not exists multas (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity unique,
  veiculo_id         uuid not null references veiculos (id),
  data_infracao      timestamptz not null,
  auto_infracao      text,
  infracao           text not null,
  local_infracao     text,
  orgao              text,
  valor_multa        numeric(12, 2) check (valor_multa >= 0),
  anexo_url          text,
  viagem_id          uuid references viagens (id),
  motorista_id       uuid references usuarios (id),
  condutor_origem    text not null default 'saida' check (condutor_origem in ('saida', 'manual', 'nao_identificado')),
  status             status_ocorrencia not null default 'aberta',
  valor_desconto     numeric(12, 2),
  parcelas           int check (parcelas between 1 and 24),
  empresa            text,
  centro_custo       text,
  projeto            text,
  justificativa      text,
  registrado_por_id  uuid references usuarios (id),
  decidido_por_id    uuid references usuarios (id),
  decidido_em        timestamptz,
  criado_em          timestamptz not null default now()
);
create index if not exists multas_veiculo on multas (veiculo_id, data_infracao desc);

alter table multas enable row level security;
drop policy if exists leitura on multas;
create policy leitura on multas for select to authenticated using (eh_operador());
grant select on multas to authenticated;
create trigger auditar_multas after insert or update or delete on multas for each row execute function _auditar();

-- Quem estava com o veículo num momento: a saída cuja retirada foi antes e a devolução depois (ou ainda em trânsito).
create or replace function identificar_condutor(p_veiculo_id uuid, p_quando timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  perform _exigir_operador();
  select vi.id, vi.numero, vi.saida_em, vi.chegada_em, vi.destino, u.id as motorista_id, u.nome, u.matricula
    into v
    from viagens vi join usuarios u on u.id = vi.motorista_id
   where vi.veiculo_id = p_veiculo_id
     and vi.saida_em is not null and vi.saida_em <= p_quando
     and (vi.chegada_em >= p_quando or (vi.chegada_em is null and vi.status = 'em_transito'))
   order by vi.saida_em desc
   limit 1;
  if not found then
    return jsonb_build_object('encontrado', false);
  end if;
  return jsonb_build_object('encontrado', true, 'viagem_id', v.id, 'numero', v.numero, 'saida_em', v.saida_em,
                            'chegada_em', v.chegada_em, 'destino', v.destino,
                            'motorista_id', v.motorista_id, 'nome', v.nome, 'matricula', v.matricula);
end $$;

create or replace function registrar_multa(
  p_veiculo_id uuid, p_data_infracao timestamptz, p_infracao text, p_auto text default null,
  p_local text default null, p_orgao text default null, p_valor numeric default null,
  p_anexo_url text default null, p_motorista_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; ident jsonb; mot uuid; via uuid; origem text; nova multas;
begin
  op := _exigir_operador();
  if not exists (select 1 from veiculos where id = p_veiculo_id) then raise exception 'Veículo não encontrado.'; end if;
  if p_data_infracao is null then raise exception 'Informe a data e a hora da infração.'; end if;
  if p_data_infracao > now() then raise exception 'A data da infração não pode ser no futuro.'; end if;
  if length(trim(coalesce(p_infracao, ''))) = 0 then raise exception 'Descreva a infração.'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;

  ident := identificar_condutor(p_veiculo_id, p_data_infracao);
  if (ident ->> 'encontrado')::boolean then
    via := (ident ->> 'viagem_id')::uuid;
    mot := (ident ->> 'motorista_id')::uuid;
    origem := 'saida';
  end if;
  if p_motorista_id is not null and p_motorista_id is distinct from mot then
    if not exists (select 1 from usuarios where id = p_motorista_id and 'motorista' = any(perfis)) then
      raise exception 'Motorista não encontrado.';
    end if;
    mot := p_motorista_id;
    origem := 'manual';
  end if;
  if mot is null then origem := 'nao_identificado'; end if;

  insert into multas (veiculo_id, data_infracao, auto_infracao, infracao, local_infracao, orgao, valor_multa, anexo_url,
                      viagem_id, motorista_id, condutor_origem, registrado_por_id)
  values (p_veiculo_id, p_data_infracao, nullif(trim(p_auto), ''), trim(p_infracao), nullif(trim(p_local), ''),
          nullif(trim(p_orgao), ''), p_valor, p_anexo_url, via, mot, origem, op.id)
  returning * into nova;
  return jsonb_build_object('ok', true, 'id', nova.id, 'numero', nova.numero, 'condutor_origem', origem);
end $$;

-- Decisão de avaria ou multa.
create or replace function decidir_caso(
  p_tipo text, p_id uuid, p_status status_ocorrencia,
  p_valor_desconto numeric default null, p_parcelas int default null,
  p_empresa text default null, p_centro_custo text default null, p_projeto text default null,
  p_justificativa text default null, p_oficina text default null, p_valor_orcamento numeric default null,
  p_motorista_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare op usuarios; atual status_ocorrencia; mot uuid;
begin
  op := _exigir_gestor();
  if p_tipo not in ('avaria', 'multa') then raise exception 'Tipo inválido.'; end if;
  if p_tipo = 'avaria' then
    select status, motorista_id into atual, mot from ocorrencias_avaria where id = p_id for update;
  else
    select status, motorista_id into atual, mot from multas where id = p_id for update;
  end if;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if atual in ('descontada', 'abonada') then
    raise exception 'Este caso já foi encerrado (%).', case atual when 'descontada' then 'descontado' else 'abonado' end;
  end if;

  if p_status = 'abonada' then
    if not ('gerente' = any(op.perfis)) then raise exception 'Somente o Gerente pode abonar.'; end if;
    if length(trim(coalesce(p_justificativa, ''))) = 0 then raise exception 'O abono exige justificativa.'; end if;
  elsif p_status = 'encaminhada_desconto' then
    if coalesce(p_valor_desconto, 0) <= 0 then raise exception 'Informe o valor do desconto.'; end if;
    if p_parcelas is null or p_parcelas < 1 or p_parcelas > 24 then raise exception 'Informe de 1 a 24 parcelas.'; end if;
    if length(trim(coalesce(p_empresa, ''))) = 0 then raise exception 'Informe a empresa.'; end if;
  elsif p_status = 'descontada' then
    if atual <> 'encaminhada_desconto' then raise exception 'Primeiro encaminhe para desconto.'; end if;
  elsif p_status = 'aberta' then
    raise exception 'Status inválido.';
  end if;

  if p_tipo = 'multa' and p_motorista_id is not null and p_motorista_id is distinct from mot then
    if not exists (select 1 from usuarios where id = p_motorista_id and 'motorista' = any(perfis)) then
      raise exception 'Motorista não encontrado.';
    end if;
  end if;
  if p_status = 'encaminhada_desconto' and coalesce(p_motorista_id, mot) is null then
    raise exception 'Informe quem era o condutor antes de encaminhar para desconto.';
  end if;

  if p_tipo = 'avaria' then
    update ocorrencias_avaria
       set status = p_status,
           valor_desconto = case when p_status = 'encaminhada_desconto' then p_valor_desconto else valor_desconto end,
           parcelas = case when p_status = 'encaminhada_desconto' then p_parcelas else parcelas end,
           empresa = case when p_status = 'encaminhada_desconto' then trim(p_empresa) else empresa end,
           centro_custo = case when p_status = 'encaminhada_desconto' then nullif(trim(p_centro_custo), '') else centro_custo end,
           projeto = case when p_status = 'encaminhada_desconto' then nullif(trim(p_projeto), '') else projeto end,
           oficina = coalesce(nullif(trim(p_oficina), ''), oficina),
           valor_orcamento = coalesce(p_valor_orcamento, valor_orcamento),
           justificativa = coalesce(nullif(trim(p_justificativa), ''), justificativa),
           decidido_por_id = op.id, decidido_em = now()
     where id = p_id;
  else
    update multas
       set status = p_status,
           motorista_id = coalesce(p_motorista_id, motorista_id),
           condutor_origem = case when p_motorista_id is not null and p_motorista_id is distinct from mot then 'manual' else condutor_origem end,
           valor_desconto = case when p_status = 'encaminhada_desconto' then p_valor_desconto else valor_desconto end,
           parcelas = case when p_status = 'encaminhada_desconto' then p_parcelas else parcelas end,
           empresa = case when p_status = 'encaminhada_desconto' then trim(p_empresa) else empresa end,
           centro_custo = case when p_status = 'encaminhada_desconto' then nullif(trim(p_centro_custo), '') else centro_custo end,
           projeto = case when p_status = 'encaminhada_desconto' then nullif(trim(p_projeto), '') else projeto end,
           justificativa = coalesce(nullif(trim(p_justificativa), ''), justificativa),
           decidido_por_id = op.id, decidido_em = now()
     where id = p_id;
  end if;

  -- guarda a empresa, centro de custo e projeto usados como padrão para os próximos
  if p_status = 'encaminhada_desconto' then
    insert into configuracoes (chave, valor)
    values ('desconto_padrao', jsonb_build_object('empresa', trim(p_empresa), 'centro_custo', coalesce(trim(p_centro_custo), ''),
                                                  'projeto', coalesce(trim(p_projeto), '')))
    on conflict (chave) do update
      set valor = configuracoes.valor || excluded.valor;
  end if;
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

-- Listas com nomes
create or replace view ocorrencias_detalhe with (security_invoker = true) as
select o.*, v.placa, v.marca || ' ' || v.modelo as veiculo, vi.numero as viagem_numero, vi.destino,
       vi.saida_em, vi.chegada_em, u.nome as motorista_nome, u.matricula as motorista_matricula,
       d.nome as decidido_por_nome
  from ocorrencias_avaria o
  join veiculos v on v.id = o.veiculo_id
  join viagens vi on vi.id = o.viagem_id
  join usuarios u on u.id = o.motorista_id
  left join usuarios d on d.id = o.decidido_por_id;

create or replace view multas_detalhe with (security_invoker = true) as
select m.*, v.placa, v.marca || ' ' || v.modelo as veiculo, vi.numero as viagem_numero, vi.destino,
       u.nome as motorista_nome, u.matricula as motorista_matricula,
       r.nome as registrado_por_nome, d.nome as decidido_por_nome
  from multas m
  join veiculos v on v.id = m.veiculo_id
  left join viagens vi on vi.id = m.viagem_id
  left join usuarios u on u.id = m.motorista_id
  left join usuarios r on r.id = m.registrado_por_id
  left join usuarios d on d.id = m.decidido_por_id;

grant select on ocorrencias_detalhe, multas_detalhe to authenticated;

-- Padrões dos formulários (editáveis pelo gestor no app)
insert into configuracoes (chave, valor) values
  ('desconto_padrao', '{"empresa": "COSAMPA_ENERGIA", "cnpj": "", "centro_custo": "", "projeto": "", "cidade": "Fortaleza"}'),
  ('mcv_cabecalho', '{"local": "", "cliente": "", "area": "Logística Corporativa"}'),
  ('formularios', '{
     "GC-F01-POP-19": {"titulo": "AUTORIZAÇÃO DE DESCONTO", "revisao": "69", "data_inicio": "2018-06-28", "data_revisao": "2025-07-07"},
     "GC-F02-POP-19": {"titulo": "TERMO DE CIÊNCIA E AUTORIZAÇÃO DE DESCONTO MULTA VEICULAR", "revisao": "33", "data_inicio": "2021-05-03", "data_revisao": "2026-09-01"},
     "GC-F01-MCV": {"titulo": "MAPA DE CONTROLE DE VEÍCULO", "revisao": "01", "data_inicio": "2023-04-17", "data_revisao": "2025-06-06"}
   }')
on conflict (chave) do nothing;

revoke all on function identificar_condutor(uuid, timestamptz) from public, anon;
revoke all on function registrar_multa(uuid, timestamptz, text, text, text, text, numeric, text, uuid) from public, anon;
revoke all on function decidir_caso(text, uuid, status_ocorrencia, numeric, int, text, text, text, text, text, numeric, uuid) from public, anon;
grant execute on function identificar_condutor(uuid, timestamptz) to authenticated;
grant execute on function registrar_multa(uuid, timestamptz, text, text, text, text, numeric, text, uuid) to authenticated;
grant execute on function decidir_caso(text, uuid, status_ocorrencia, numeric, int, text, text, text, text, text, numeric, uuid) to authenticated;
