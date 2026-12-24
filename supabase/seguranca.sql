-- Aplicar após avisos.sql. As entradas anteriores da auditoria são preservadas.
begin;

create or replace function privado_n2.registrar()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  antes jsonb := to_jsonb(old);
  depois jsonb := to_jsonb(new);
begin
  if tg_table_name = 'colaboradores' then
    if antes is not null then
      antes := (antes - 'foto') || jsonb_build_object('tem_foto', antes->>'foto' is not null);
    end if;
    if depois is not null then
      depois := (depois - 'foto') || jsonb_build_object('tem_foto', depois->>'foto' is not null);
    end if;
    if tg_op = 'UPDATE' and old.foto is distinct from new.foto then
      depois := depois || jsonb_build_object('foto_alterada', true);
    end if;
  end if;
  insert into public.auditoria(autor,email,tabela,operacao,antes,depois)
  values (
    auth.uid(),
    coalesce((select email from public.perfis where id = auth.uid()), current_setting('role')),
    tg_table_name, tg_op, antes, depois
  );
  update public.sincronizacao set versao = versao + 1 where id = 1;
  return null;
end $$;
revoke all on function privado_n2.registrar() from public, anon, authenticated;

commit;
