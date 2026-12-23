begin;
alter table public.perfis add column if not exists usuario text;
alter table public.perfis add column if not exists trocar_senha boolean not null default false;
create unique index if not exists perfis_usuario_unico on public.perfis(lower(usuario));

create or replace function privado_n2.papel() returns text language sql stable security definer
 set search_path='' as $$
 select papel from public.perfis where id=auth.uid() and ativo and not trocar_senha
$$;

-- A confirmação ocorre na mesma transação em que o Auth salva a nova senha.
create or replace function privado_n2.confirmar_senha() returns trigger language plpgsql
 security definer set search_path='' as $$
begin
 update public.perfis set trocar_senha=false where id=new.id and trocar_senha;
 return new;
end $$;
revoke all on function privado_n2.confirmar_senha() from public;
drop trigger if exists senha_n2 on auth.users;
create trigger senha_n2 after update of encrypted_password on auth.users
 for each row when (old.encrypted_password is distinct from new.encrypted_password
 and new.encrypted_password is not null and new.encrypted_password <> '')
 execute function privado_n2.confirmar_senha();
commit;
