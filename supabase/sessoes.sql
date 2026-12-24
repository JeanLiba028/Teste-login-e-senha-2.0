-- Executar após plantao-manual.sql.
begin;

alter table public.perfis add column if not exists sessoes_desde timestamptz;

-- Só aceita a sessão do próprio usuário, enquanto ela está registrada no Auth.
create or replace function privado_n2.sessao_ativa()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1
    from auth.sessions s
    join public.perfis p on p.id = s.user_id
    where s.id = case
      when auth.jwt()->>'session_id' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      then (auth.jwt()->>'session_id')::uuid
    end
    and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > now())
    and (p.sessoes_desde is null or s.created_at >= p.sessoes_desde)
  )
$$;
revoke all on function privado_n2.sessao_ativa() from public, anon;
grant execute on function privado_n2.sessao_ativa() to authenticated;

create or replace function privado_n2.papel()
returns text language sql stable security definer set search_path='' as $$
  select papel from public.perfis
  where id=auth.uid() and ativo and not trocar_senha
    and privado_n2.sessao_ativa()
$$;

alter policy ler_perfis on public.perfis using (
  (id = (select auth.uid()) and (select privado_n2.sessao_ativa()))
  or (select privado_n2.papel()) = 'administrador'
);

alter policy receber_sinal on public.sincronizacao using (
  (select privado_n2.papel()) is not null
);

-- A troca de senha fecha o acesso ao painel de todas as sessões anteriores,
-- inclusive a sessão que recebeu a senha temporária.
create or replace function privado_n2.confirmar_senha()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.perfis
  set trocar_senha=false, sessoes_desde=clock_timestamp()
  where id=new.id;
  return new;
end $$;

-- Uma reativação também exige uma nova sessão.
create or replace function privado_n2.invalidar_sessoes_perfil()
returns trigger language plpgsql set search_path='' as $$
begin
  new.sessoes_desde := clock_timestamp();
  return new;
end $$;
revoke all on function privado_n2.invalidar_sessoes_perfil() from public, anon, authenticated;
create or replace trigger invalidar_sessoes_perfil before update of ativo on public.perfis
  for each row when (old.ativo is distinct from new.ativo)
  execute function privado_n2.invalidar_sessoes_perfil();

commit;
