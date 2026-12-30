import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../supabase/functions/convidar/handler.js'

const origin = 'https://painel.example.test'

function setup(profile = {}, visible = true, profileError = null) {
  const created = []
  const deleted = []
  const users = []
  const server = {
    from: () => ({
      upsert: async (data) => {
        users.push(data)
        return { error: profileError }
      },
    }),
    auth: {
      admin: {
        deleteUser: async (id) => {
          deleted.push(id)
          return {}
        },
        createUser: async (data) => {
          created.push(data)
          return { data: { user: { id: 'novo' } } }
        },
      },
    },
  }
  const createAuth = (providedToken) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: providedToken === 'test-session' && visible ? profile : null,
          }),
        }),
      }),
    }),
    auth: {
      getUser: async (token) => ({
        data: { user: token === 'test-session' ? { id: 'solicitante' } : null },
      }),
    },
  })
  const handle = createHandler({ server, createAuth, origins: [origin] })
  const post = (data, token) =>
    handle(
      new Request(origin, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(data),
      }),
    )
  return { handle, post, created, deleted, users }
}

const cadastro = {
  acao: 'criar',
  usuario: 'colega',
  senha: 'Exemplo-para-teste',
  nome: 'Colega',
  papel: 'administrador',
}

test('bloqueia origem não autorizada e corpo fora do limite', async () => {
  const { handle, post } = setup()
  const denied = await handle(
    new Request(origin, {
      method: 'OPTIONS',
      headers: { origin: 'https://outro.example.test' },
    }),
  )
  assert.equal(denied.status, 403)
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null)
  const response = await post({ extra: 'x'.repeat(9000) })
  assert.equal(response.status, 413)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
})

test('cadastro exige sessão e perfil administrativo ativo', async () => {
  const { post, created } = setup({ ativo: true, papel: 'visualizador' })
  assert.equal((await post(cadastro)).status, 401)
  assert.equal((await post(cadastro, 'fake-session')).status, 401)
  assert.equal((await post(cadastro, 'test-session')).status, 403)
  const pendingPassword = setup({
    ativo: true,
    papel: 'administrador',
    trocar_senha: true,
  })
  assert.equal(
    (await pendingPassword.post(cadastro, 'test-session')).status,
    403,
  )
  assert.equal(created.length, 0)
})

test('admin cadastra somente visualizador com troca de senha obrigatória', async () => {
  const { post, users } = setup({ ativo: true, papel: 'administrador' })
  assert.equal((await post(cadastro, 'test-session')).status, 200)
  assert.equal(users[0].papel, 'visualizador')
  assert.equal(users[0].trocar_senha, true)
})

test('função de convite não aceita login nem retorna tokens', async () => {
  const { post, created } = setup()
  const response = await post({ ...cadastro, acao: 'entrar' })
  assert.equal(response.status, 400)
  assert.equal(created.length, 0)
  assert.deepEqual(await response.json(), { message: 'Ação inválida.' })
})

test('localhost precisa ser autorizado explicitamente', async () => {
  const { handle } = setup()
  const response = await handle(
    new Request(origin, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    }),
  )
  assert.equal(response.status, 403)
})

test('cadastro requer acesso ao perfil pela sessão do solicitante', async () => {
  const { post, created } = setup(
    { ativo: true, papel: 'administrador' },
    false,
  )
  assert.equal((await post(cadastro, 'test-session')).status, 403)
  assert.equal(created.length, 0)
})

test('senha curta não cria conta e espaços da senha são preservados', async () => {
  const { post, created } = setup({ ativo: true, papel: 'administrador' })
  assert.equal(
    (await post({ ...cadastro, senha: 'curta' }, 'test-session')).status,
    400,
  )
  assert.equal(created.length, 0)
  const senha = '  senha longa de teste  '
  assert.equal((await post({ ...cadastro, senha }, 'test-session')).status, 200)
  assert.equal(created[0].password, senha)
})

test('falha ao configurar perfil desfaz a conta criada no Auth', async () => {
  const { post, created, deleted } = setup(
    { ativo: true, papel: 'administrador' },
    true,
    { message: 'Falha de teste' },
  )
  const response = await post(cadastro, 'test-session')
  assert.equal(response.status, 500)
  assert.equal(created.length, 1)
  assert.deepEqual(deleted, ['novo'])
  assert.equal(
    (await response.json()).message,
    'A conta não pôde ser configurada. Tente novamente.',
  )
})
