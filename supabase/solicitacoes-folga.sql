-- Aplicar depois de sessoes.sql, antes da publicação da interface.
begin;

create table if not exists public.solicitacoes_folga (
  id uuid primary key default gen_random_uuid(),
  solicitante uuid not null references public.perfis(id),
  nome_solicitante text not null,
  destinatario uuid not null references public.perfis(id),
  data date not null,
  tipo text not null check (tipo in ('Banco de Horas','Compensação','Abono')),
  periodo text not null check (periodo in ('Dia Inteiro','Manhã','Tarde')),
  motivo text not null default '' check (length(motivo)<=800),
  status text not null default 'pendente' check (status in ('pendente','aprovada','recusada','cancelada')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  resposta text check (length(resposta)<=800),
  folga_id bigint references public.folgas(id) on delete set null,
  check ((status = 'pendente' and decidido_em is null) or (status <> 'pendente' and decidido_em is not null))
);
create index if not exists solicitacoes_por_solicitante on public.solicitacoes_folga (solicitante, criado_em desc);
create index if not exists solicitacoes_por_destinatario on public.solicitacoes_folga (destinatario, status);
create unique index if not exists solicitacoes_folga_pendente on public.solicitacoes_folga(solicitante, data, periodo) where status='pendente';

alter table public.solicitacoes_folga enable row level security;
revoke all on public.solicitacoes_folga from public, anon, authenticated;
grant select on public.solicitacoes_folga to authenticated;

-- O motivo e a resposta ficam somente entre solicitante e Jean.
drop policy if exists ler_solicitacoes on public.solicitacoes_folga;
create policy ler_solicitacoes on public.solicitacoes_folga for select to authenticated
using ((select privado_n2.papel()) is not null and
  (solicitante=(select auth.uid()) or
    (destinatario=(select auth.uid()) and
      (select privado_n2.papel())='administrador' and
      exists (select 1 from public.perfis where id=(select auth.uid()) and envia_avisos))));

-- Use o sinal existente, sem copiar justificativas para a auditoria geral.
create or replace function privado_n2.sinal_solicitacao_folga()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.sincronizacao set versao=versao+1 where id=1;
  return null;
end $$;
revoke all on function privado_n2.sinal_solicitacao_folga() from public, anon, authenticated;
create or replace trigger sinal_solicitacao after insert or update or delete on public.solicitacoes_folga
for each row execute function privado_n2.sinal_solicitacao_folga();

create or replace function public.solicitar_folga(dia date, modalidade text, turno text, justificativa text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  gestor uuid;
  nome text;
  novo uuid;
begin
  if privado_n2.papel() is distinct from 'visualizador' then
    raise exception 'Apenas colaboradores com sessão ativa podem solicitar folgas.' using errcode='42501';
  end if;
  if dia is null or dia < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Escolha uma data de hoje em diante.';
  end if;
  select id into gestor from public.perfis where papel='administrador' and ativo and envia_avisos and not trocar_senha;
  if gestor is null then raise exception 'O responsável pelas folgas não está disponível.'; end if;
  select coalesce(nullif(btrim(p.nome),''), p.usuario, 'Colaborador') into nome from public.perfis p where p.id=auth.uid();
  -- Serialize os pedidos do próprio colaborador, inclusive Dia Inteiro vs meio período.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || dia::text, 0));
  if exists (select 1 from public.solicitacoes_folga s where s.solicitante=auth.uid() and s.data=dia
    and s.status in ('pendente', 'aprovada') and (s.periodo=turno or s.periodo='Dia Inteiro' or turno='Dia Inteiro')) then
    raise exception 'Já existe uma solicitação pendente ou aprovada nesse período.';
  end if;
  insert into public.solicitacoes_folga(solicitante,nome_solicitante,destinatario,data,tipo,periodo,motivo)
    values(auth.uid(),nome,gestor,dia,modalidade,turno,btrim(coalesce(justificativa,''))) returning id into novo;
  return novo;
end $$;

create or replace function public.decidir_folga(pedido uuid, decisao text, colaborador bigint, comentario text)
returns void language plpgsql security definer set search_path='' as $$
declare
  s public.solicitacoes_folga%rowtype;
  pessoa_nome text;
  registro bigint;
begin
  if privado_n2.papel() is distinct from 'administrador' or
     not exists (select 1 from public.perfis where id=auth.uid() and envia_avisos) then
    raise exception 'Decisão restrita a Jean.' using errcode='42501';
  end if;
  if decisao is null or decisao not in ('aprovada','recusada') then raise exception 'Decisão inválida.'; end if;
  if decisao='recusada' and length(btrim(coalesce(comentario,'')))=0 then raise exception 'Informe o motivo da recusa.'; end if;
  select * into s from public.solicitacoes_folga where id=pedido and destinatario=auth.uid() for update;
  if not found or s.status<>'pendente' then raise exception 'Solicitação não encontrada ou já respondida.'; end if;
  if decisao='aprovada' then
    if s.data < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da solicitação já passou.'; end if;
    select nome into pessoa_nome from public.colaboradores where id=colaborador;
    if pessoa_nome is null then raise exception 'Vincule o solicitante ao colaborador da escala.'; end if;
    lock table public.folgas in share row exclusive mode;
    if exists (select 1 from public.folgas f where f.data=s.data and f.pessoa=pessoa_nome
      and (f.periodo=s.periodo or f.periodo='Dia Inteiro' or s.periodo='Dia Inteiro')) then
      raise exception 'Já há uma folga cadastrada para esse colaborador no período.';
    end if;
    if exists (select 1 from public.plantoes p where p.data=s.data and pessoa_nome in (p.p1,p.p2))
      or exists (select 1 from public.feriados f where f.data=s.data and f.pessoa=pessoa_nome)
      or exists (select 1 from public.csc c where c.data=s.data and c.nome=pessoa_nome)
      or exists (select 1 from public.ferias f where f.pessoa=pessoa_nome and s.data between f.inicio and f.fim) then
        raise exception 'Há um plantão ou férias nesse dia. Revise a escala antes de aprovar.';
    end if;
    -- Não publica a justificativa privada no registro de folgas.
    insert into public.folgas(data,pessoa,tipo,periodo,observacoes)
    values(s.data,pessoa_nome,s.tipo,s.periodo,'Solicitação aprovada')
    returning id into registro;
  end if;
  update public.solicitacoes_folga set status=decisao, resposta=nullif(btrim(coalesce(comentario,'')),''),
    decidido_em=now(), folga_id=registro where id=s.id;
end $$;

create or replace function public.cancelar_solicitacao_folga(pedido uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if privado_n2.papel() is null then raise exception 'Sessão inválida.' using errcode='42501'; end if;
  update public.solicitacoes_folga set status='cancelada', decidido_em=now()
    where id=pedido and solicitante=auth.uid() and status='pendente';
  if not found then raise exception 'Solicitação não encontrada ou já respondida.'; end if;
end $$;

revoke all on function public.solicitar_folga(date,text,text,text), public.decidir_folga(uuid,text,bigint,text), public.cancelar_solicitacao_folga(uuid) from public, anon;
grant execute on function public.solicitar_folga(date,text,text,text), public.decidir_folga(uuid,text,bigint,text), public.cancelar_solicitacao_folga(uuid) to authenticated;
commit;
