-- Executar após primeiro-acesso.sql, com Jean como único administrador ativo.
begin;
alter table public.colaboradores add column if not exists foto text
  check (length(foto) <= 50000 and foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$');
alter table public.perfis add column if not exists envia_avisos boolean not null default false;
create unique index if not exists remetente_n2 on public.perfis(envia_avisos) where envia_avisos;
revoke update on public.perfis from authenticated;
revoke update(envia_avisos,papel,trocar_senha) on public.perfis from authenticated;
grant update(nome,ativo) on public.perfis to authenticated;
do $$
begin
  if not exists(select from public.perfis where envia_avisos) then
    if (select count(*) from public.perfis where ativo and papel='administrador') <> 1 then
      raise exception 'Confira a conta de Jean antes de habilitar o envio.';
    end if;
    update public.perfis set envia_avisos=true where ativo and papel='administrador';
  end if;
end $$;

-- Cada destinatário lê apenas sua própria cópia. O envio agrupa os recibos.
create table if not exists public.avisos (
  id bigint generated always as identity primary key,
  envio uuid not null,
  autor uuid not null references public.perfis(id),
  destinatario uuid not null references public.perfis(id),
  titulo text not null check(length(btrim(titulo)) between 1 and 120),
  mensagem text not null check(length(btrim(mensagem)) between 1 and 3000),
  criado_em timestamptz not null default now(),
  lido_em timestamptz,
  unique(envio,destinatario)
);
create index if not exists avisos_caixa on public.avisos(destinatario,id desc);
alter table public.avisos enable row level security;
revoke all on public.avisos from public,anon,authenticated;
grant select on public.avisos to authenticated;
drop policy if exists caixa on public.avisos;
create policy caixa on public.avisos for select to authenticated using (
  (select privado_n2.papel()) is not null and
  (destinatario=(select auth.uid()) or (autor=(select auth.uid()) and (select privado_n2.papel())='administrador'))
);
create or replace trigger registrar after insert or update on public.avisos
  for each row execute function privado_n2.registrar();

create or replace function public.enviar_aviso(lote uuid, assunto text, corpo text, pessoas uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare quantidade integer;
begin
  if privado_n2.papel() is distinct from 'administrador' or
     not exists(select from public.perfis where id=auth.uid() and envia_avisos) then
    raise exception 'Envio restrito a Jean.';
  end if;
  if coalesce(cardinality(pessoas),0)=0 then raise exception 'Selecione os destinatários.'; end if;
  insert into public.avisos(envio,autor,destinatario,titulo,mensagem)
    select lote,auth.uid(),id,btrim(assunto),btrim(corpo) from public.perfis
    where ativo and papel='visualizador' and id=any(pessoas)
    on conflict(envio,destinatario) do nothing;
  select count(*) into quantidade from public.avisos where envio=lote and autor=auth.uid()
    and destinatario=any(pessoas) and titulo=btrim(assunto) and mensagem=btrim(corpo);
  if quantidade<>cardinality(pessoas) then
    raise exception 'Confira os destinatários ativos e tente novamente.';
  end if;
  return quantidade;
end $$;

create or replace function public.ler_aviso(aviso_id bigint)
returns void language sql security definer set search_path='' as $$
  update public.avisos set lido_em=now() where id=aviso_id and destinatario=auth.uid()
    and lido_em is null and privado_n2.papel() is not null
$$;
revoke all on function public.enviar_aviso(uuid,text,text,uuid[]), public.ler_aviso(bigint) from public,anon;
grant execute on function public.enviar_aviso(uuid,text,text,uuid[]), public.ler_aviso(bigint) to authenticated;
commit;
