-- ==============================================================================
-- MIGRAÇÃO: PERFIL VISITANTE (SOMENTE LEITURA COM VISÃO DE GERENTE)
-- Permite visualizar tudo o que o perfil GERENTE enxerga na unidade,
-- bloqueando 100% qualquer escrita, cadastro, edição, importação ou exclusão.
-- ==============================================================================
begin;

-- 1. Escopo de pacientes: VISITANTE tem o mesmo escopo de leitura da unidade que GERENTE
create or replace function public.patient_scope(p jsonb) returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  actor jsonb := public.current_profile();
  actor_role text := actor->>'perfil';
  actor_unit text;
  pat_unit text;
begin
  if actor is null then return false; end if;
  if actor_role = 'ADMIN' then return true; end if;
  actor_unit := public.normalize_unit_id(actor->>'unidadeId');
  pat_unit := public.normalize_unit_id(p->>'unidadeId');
  if pat_unit <> actor_unit then return false; end if;
  if actor_role in ('GERENTE', 'VISITANTE') then return true; end if;
  if actor_role = 'ACS' then
    return exists (
      select 1 from public.app_documents m where m.collection = 'microareas'
      and public.normalize_unit_id(m.data->>'unidadeId') = pat_unit
      and (
        m.data->>'acsId' = auth.uid()::text
        or m.data->>'acsId' = actor->>'uid'
      )
      and coalesce(m.data->>'ativo', 'true') <> 'false'
      and (
        m.data->>'codigo' = coalesce(p->>'microareaCodigo', regexp_replace(p->>'microarea', '\D', '', 'g'))
        or lpad(regexp_replace(coalesce(m.data->>'codigo', ''), '\D', '', 'g'), 2, '0') =
           lpad(coalesce(nullif(regexp_replace(coalesce(p->>'microareaCodigo', ''), '\D', '', 'g'), ''), regexp_replace(coalesce(p->>'microarea', ''), '\D', '', 'g')), 2, '0')
      )
    );
  end if;
  return false;
end $$;

-- 2. Acesso a documentos: VISITANTE nunca pode escrever (writing = true -> false)
--    e em leitura (writing = false) enxerga o mesmo escopo que GERENTE.
create or replace function public.document_access(p_path text, p_data jsonb, writing boolean) returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  actor jsonb := public.current_profile();
  actor_role text := coalesce(actor->>'perfil', '');
  kind text := split_part(p_path, '/', 1);
  patient jsonb;
begin
  if actor is null then return false; end if;
  if actor_role = 'ADMIN' then return true; end if;
  if actor_role = 'VISITANTE' and writing then return false; end if;

  if kind = 'usuarios' then
    return (
      not writing and (
        p_path = 'usuarios/' || auth.uid()::text
        or p_data->>'uid' = auth.uid()::text
        or p_data->>'authUid' = auth.uid()::text
        or (actor_role in ('GERENTE', 'VISITANTE') and public.normalize_unit_id(p_data->>'unidadeId') = public.normalize_unit_id(actor->>'unidadeId'))
      )
    ) or (
      actor_role = 'GERENTE'
      and p_data->>'perfil' = 'ACS'
      and public.normalize_unit_id(p_data->>'unidadeId') = public.normalize_unit_id(actor->>'unidadeId')
    );
  elsif kind = 'unidades' then
    return not writing and (
      p_path = 'unidades/' || (actor->>'unidadeId')
      or public.normalize_unit_id(coalesce(p_data->>'codigo', split_part(p_path, '/', 2))) = public.normalize_unit_id(actor->>'unidadeId')
    );
  elsif kind = 'microareas' then
    return public.normalize_unit_id(p_data->>'unidadeId') = public.normalize_unit_id(actor->>'unidadeId') and
      (actor_role = 'GERENTE' or not writing);
  elsif kind = 'pacientes' then
    if array_length(string_to_array(p_path, '/'), 1) = 2 then
      return public.patient_scope(p_data) and (not writing or actor_role <> 'VISITANTE');
    end if;
    select data into patient from public.app_documents where path = 'pacientes/' || split_part(p_path, '/', 2);
    return public.patient_scope(coalesce(patient, p_data)) and (not writing or actor_role = 'GERENTE' or (actor_role = 'ACS' and split_part(p_path, '/', 3) = 'acoes'));
  elsif kind in ('imports', 'auditLogs') then
    return public.normalize_unit_id(p_data->>'unidadeId') = public.normalize_unit_id(actor->>'unidadeId') and (
      (not writing and actor_role in ('GERENTE', 'VISITANTE'))
      or (writing and actor_role = 'GERENTE')
      or (kind = 'auditLogs' and actor_role <> 'VISITANTE')
    );
  elsif kind = 'diagnostico' then
    return (not writing and actor_role in ('GERENTE', 'VISITANTE')) or actor_role = 'GERENTE';
  elsif kind = 'parametros' then
    return not writing or actor_role = 'GERENTE';
  end if;
  return false;
end $$;

-- 3. Bloqueio explícito de escrita na RPC write_documents para VISITANTE
create or replace function public.write_documents(operations jsonb) returns void
language plpgsql security definer set search_path = public
as $$
declare
  op jsonb;
  previous jsonb;
  merged jsonb;
  actor jsonb := public.current_profile();
  v_path text;
  v_kind text;
begin
  if actor is null then raise exception 'Write denied: unauthenticated'; end if;
  if coalesce(actor->>'perfil', '') = 'VISITANTE' then
    raise exception 'Acesso somente leitura: perfil Visitante não pode modificar ou adicionar dados.';
  end if;
  if jsonb_typeof(operations) <> 'array' or jsonb_array_length(operations) > 500 then raise exception 'Invalid batch'; end if;
  for op in select * from jsonb_array_elements(operations) loop
    v_path := op->>'path';
    v_kind := split_part(v_path, '/', 1);
    if v_kind = 'pacientes' and actor->>'perfil' = 'ACS' then
      if array_length(string_to_array(v_path, '/'), 1) = 2 and ((op->'data') ? 'observacoesGerente' or (op->'data') ? 'observacaoGerenteAtual' or (op->'data') ? 'historicoObservacoesGerente') then
        raise exception 'Only GERENTE or ADMIN can modify manager observations';
      end if;
    end if;
    previous := null;
    select data into previous from public.app_documents where path = v_path for update;
    if previous is not null then
      merged := case when coalesce((op->>'merge')::boolean, false) then previous || (op->'data') else op->'data' end;
      if not public.document_access(v_path, merged, true) then
        raise exception 'Write denied';
      end if;
      if actor->>'perfil' = 'ACS' and not public.document_access(v_path, previous, true) then
        raise exception 'Write denied';
      end if;
      update public.app_documents set data = merged, updated_at = now() where path = v_path;
    else
      if coalesce((op->>'must_exist')::boolean, false) then raise exception 'Document not found'; end if;
      if v_kind = 'pacientes' and array_length(string_to_array(v_path, '/'), 1) = 2 and actor->>'perfil' = 'ACS' then
        raise exception 'ACS cannot insert patients';
      end if;
      if not public.document_access(v_path, op->'data', true) then
        raise exception 'Write denied';
      end if;
      insert into public.app_documents(path, data) values (v_path, op->'data');
    end if;
  end loop;
end $$;

-- 4. Permitir que VISITANTE consulte a lista de ACS da unidade (leitura) em Configurações > Equipe de ACS
create or replace function public.list_managed_users() returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor jsonb := public.current_profile();
  v_result jsonb := '[]'::jsonb;
  r record;
  v_auth_uid uuid;
  v_doc_id text;
  v_status text;
begin
  if v_actor is null or coalesce(v_actor->>'perfil', '') not in ('ADMIN', 'GERENTE', 'VISITANTE') then
    raise exception 'Acesso restrito à gestão.';
  end if;

  for r in
    select path, data
    from public.app_documents
    where collection = 'usuarios'
      and (
        v_actor->>'perfil' = 'ADMIN'
        or (
          data->>'perfil' = 'ACS'
          and public.normalize_unit_id(data->>'unidadeId') = public.normalize_unit_id(v_actor->>'unidadeId')
        )
      )
    order by path
  loop
    v_doc_id := substring(r.path from 10);
    v_auth_uid := null;
    if to_regclass('auth.users') is not null and coalesce(r.data->>'email', '') <> '' then
      execute 'select id from auth.users where lower(email) = lower($1) limit 1'
        into v_auth_uid
        using r.data->>'email';
    end if;

    if v_auth_uid is not null then
      v_status := case when r.path = 'usuarios/' || v_auth_uid::text then 'AUTH_OK' else 'AUTH_UID_DIVERGENTE' end;
    elsif coalesce((r.data->>'authAtiva')::boolean, false) then
      v_status := 'AUTH_OK';
    else
      v_status := 'AUTH_INEXISTENTE';
    end if;

    v_result := v_result || jsonb_build_array(
      r.data || jsonb_build_object(
        'docId', v_doc_id,
        'uid', coalesce(v_auth_uid::text, r.data->>'uid', v_doc_id),
        'authUid', coalesce(v_auth_uid::text, r.data->>'authUid'),
        'authStatus', v_status
      )
    );
  end loop;

  return v_result;
end $$;

-- 5. Provisionar conta demonstrativa VISITANTE no Supabase Auth + app_documents
do $$
declare
  v_uid uuid;
  v_encrypted_pw text;
  v_email text := 'visitante@dcntsaude.gov.br';
  v_nome text := 'Visitante (Somente Leitura)';
begin
  if to_regclass('auth.users') is not null and to_regclass('auth.identities') is not null then
    create extension if not exists pgcrypto with schema extensions;
    v_encrypted_pw := extensions.crypt('Admin@123456', extensions.gen_salt('bf'));

    select id into v_uid from auth.users where lower(email) = lower(v_email) limit 1;
    if v_uid is null then
      v_uid := '44444444-4444-4444-4444-444444444444'::uuid;
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, email_change,
        email_change_token_new, recovery_token
      ) values (
        '00000000-0000-0000-0000-000000000000',
        v_uid,
        'authenticated',
        'authenticated',
        v_email,
        v_encrypted_pw,
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('nome', v_nome),
        now(),
        now(),
        '', '', '', ''
      );
    else
      update auth.users
         set encrypted_password = v_encrypted_pw,
             email_confirmed_at = coalesce(email_confirmed_at, now()),
             raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"provider":"email","providers":["email"]}'::jsonb,
             raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nome', v_nome),
             updated_at = now()
       where id = v_uid;
    end if;

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(),
      v_uid,
      v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
      'email',
      now(),
      now(),
      now()
    )
    on conflict (provider_id, provider) do update
      set user_id = excluded.user_id,
          identity_data = excluded.identity_data,
          updated_at = now();

    insert into public.app_documents (path, data, updated_at)
    values (
      'usuarios/' || v_uid::text,
      jsonb_build_object(
        'uid', v_uid::text,
        'authUid', v_uid::text,
        'authAtiva', true,
        'nome', v_nome,
        'email', v_email,
        'perfil', 'VISITANTE',
        'unidadeId', 'USF-003',
        'ativo', true,
        'updatedAt', now()
      ),
      now()
    )
    on conflict (path) do update
      set data = public.app_documents.data || excluded.data,
          updated_at = now();
  end if;
end $$;

commit;
