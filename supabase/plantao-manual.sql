-- Executar após seguranca.sql. Preserva o cálculo automático das folgas existentes.
begin;
alter table public.plantoes
  add column if not exists folga_manual date
  constraint plantoes_folga_manual_check check (
    folga_manual is null or (
      extract(dow from data) = 0 and p1 is not null and folga_manual <> data
    )
  );
notify pgrst, 'reload schema';
commit;
