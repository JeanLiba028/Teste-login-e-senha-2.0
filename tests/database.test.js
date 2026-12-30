import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const admin = '00000000-0000-4000-8000-000000000001'
const viewer = '00000000-0000-4000-8000-000000000002'
const other = '00000000-0000-4000-8000-000000000003'
const session = (id) => id.replace('00000000-', '10000000-')

// PostgreSQL isolado: nenhuma conexão ou credencial do projeto real é usada.
test('migrações e permissões do banco', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to anon, authenticated;
    create table auth.users(id uuid primary key, email text, encrypted_password text);
    create table auth.sessions(id uuid primary key, user_id uuid, created_at timestamptz default clock_timestamp(), not_after timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
    $$;
    create publication supabase_realtime;
  `)
  async function migrate(name) {
    await db.exec(
      readFileSync(new URL(`../supabase/${name}.sql`, import.meta.url), 'utf8'),
    )
  }
  await migrate('schema')
  await migrate('primeiro-acesso')
  await db.query('insert into auth.users(id,email) values ($1,$2)', [
    admin,
    'admin@example.test',
  ])
  await db.query(
    "update public.perfis set ativo=true, papel='administrador', nome='Gestor de teste' where id=$1",
    [admin],
  )
  for (const name of [
    'avisos',
    'seguranca',
    'plantao-manual',
    'sessoes',
    'solicitacoes-folga',
  ])
    await migrate(name)
  for (const id of [viewer, other]) {
    await db.query('insert into auth.users(id,email) values ($1,$2)', [
      id,
      id + '@example.test',
    ])
    await db.query(
      "update public.perfis set ativo=true, nome='Pessoa de teste' where id=$1",
      [id],
    )
  }
  for (const id of [admin, viewer, other]) {
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2)', [
      session(id),
      id,
    ])
  }
  async function asUser(id) {
    await db.exec('reset role')
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)",
      [id, JSON.stringify({ session_id: session(id) })],
    )
    await db.exec('set role authenticated')
  }
  const rows = async (sql) => (await db.query(sql)).rows

  await t.test(
    'administrador grava e versiona; auditoria não copia a foto',
    async () => {
      await asUser(admin)
      await db.exec(
        "insert into public.colaboradores(nome,jornada,fim_semana,regra,foto) values ('Pessoa fictícia','09h às 18h','09h às 13h','sexta','data:image/jpeg;base64,AAAA')",
      )
      await db.exec("update public.colaboradores set jornada='10h às 19h'")
      assert.equal(
        (await rows('select versao from public.colaboradores'))[0].versao,
        2,
      )
      const log = await rows(
        "select depois from public.auditoria where tabela='colaboradores'",
      )
      assert.ok(log.length >= 2)
      assert.ok(log.every((row) => !('foto' in row.depois)))
    },
  )

  await t.test(
    'visualizador lê a escala e somente o próprio perfil',
    async () => {
      await asUser(viewer)
      assert.equal((await rows('select * from public.colaboradores')).length, 1)
      assert.deepEqual(
        (await rows('select id from public.perfis')).map((row) => row.id),
        [viewer],
      )
      assert.equal((await rows('select * from public.auditoria')).length, 0)
    },
  )

  await t.test(
    'visualizador não edita escala, promove conta ou importa dados',
    async () => {
      await assert.rejects(
        db.exec(
          "insert into public.colaboradores(nome,jornada,fim_semana,regra) values ('Indevido','','','sexta')",
        ),
        /row-level security/,
      )
      await assert.rejects(
        db.exec("update public.perfis set papel='administrador'"),
        /permission denied/,
      )
      await assert.rejects(
        db.exec("select public.importar_n2('{}'::jsonb)"),
        /Apenas o administrador/,
      )
      assert.equal(
        (await rows('update public.perfis set ativo=false returning id'))
          .length,
        0,
      )
    },
  )

  await t.test(
    'avisos ficam restritos ao remetente e destinatário',
    async () => {
      await asUser(admin)
      await db.query('select public.enviar_aviso($1,$2,$3,$4::uuid[])', [
        '20000000-0000-4000-8000-000000000001',
        'Teste',
        'Mensagem privada',
        [viewer],
      ])
      await asUser(viewer)
      assert.equal((await rows('select * from public.avisos')).length, 1)
      await assert.rejects(
        db.query('select public.enviar_aviso($1,$2,$3,$4::uuid[])', [
          '20000000-0000-4000-8000-000000000002',
          'Teste',
          'Indevido',
          [other],
        ]),
        /Envio restrito/,
      )
      await asUser(other)
      assert.equal((await rows('select * from public.avisos')).length, 0)
    },
  )

  await t.test(
    'justificativa de folga não fica visível para outro colaborador',
    async () => {
      await asUser(viewer)
      await db.exec(
        "select public.solicitar_folga((now() at time zone 'America/Sao_Paulo')::date + 1, 'Abono', 'Dia Inteiro', 'Justificativa privada')",
      )
      assert.equal(
        (await rows('select * from public.solicitacoes_folga')).length,
        1,
      )
      await asUser(other)
      assert.equal(
        (await rows('select * from public.solicitacoes_folga')).length,
        0,
      )
      await asUser(admin)
      assert.equal(
        (await rows('select * from public.solicitacoes_folga')).length,
        1,
      )
    },
  )

  await t.test(
    'conta pendente de troca de senha perde acesso aos dados',
    async () => {
      await db.exec('reset role')
      await db.query('update public.perfis set trocar_senha=true where id=$1', [
        viewer,
      ])
      await asUser(viewer)
      assert.equal((await rows('select * from public.colaboradores')).length, 0)
      assert.equal((await rows('select * from public.perfis')).length, 1)
      await db.exec('reset role')
      await db.query(
        'update public.perfis set trocar_senha=false where id=$1',
        [viewer],
      )
    },
  )

  await t.test(
    'senha alterada invalida o acesso da sessão anterior',
    async () => {
      await db.query(
        "update auth.users set encrypted_password='hash-de-teste' where id=$1",
        [viewer],
      )
      await asUser(viewer)
      assert.equal((await rows('select * from public.colaboradores')).length, 0)
      assert.equal((await rows('select * from public.perfis')).length, 0)
    },
  )

  await t.test('sessão removida do Auth não acessa o banco', async () => {
    await db.exec('reset role')
    await db.query('delete from auth.sessions where user_id=$1', [other])
    await asUser(other)
    assert.equal((await rows('select * from public.colaboradores')).length, 0)
    assert.equal((await rows('select * from public.perfis')).length, 0)
  })

  await t.test(
    'usuário anônimo não lê dados nem chama importação',
    async () => {
      await db.exec('reset role; set role anon')
      await assert.rejects(
        db.exec('select * from public.colaboradores'),
        /permission denied/,
      )
      await assert.rejects(
        db.exec("select public.importar_n2('{}'::jsonb)"),
        /permission denied/,
      )
    },
  )
})
