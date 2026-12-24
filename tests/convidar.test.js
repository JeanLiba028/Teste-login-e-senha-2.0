import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../supabase/functions/convidar/handler.js'

const origin = 'https://painel.example.test'

function setup(profile = {}, active = true, visible = true) {
  const created = []
  const loggedIn = []
  const users = []
  const server = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { email: 'equipe@example.test', ativo: active },
          }),
        }),
      }),
      upsert: async (data) => {
        users.push(data)
        return {}
      },
    }),
    auth: {
      admin: {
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
      signInWithPassword: async (data) => {
        loggedIn.push(data)
        return {
          data: {
            session: {
              access_token: 'fake-access',
              refresh_token: 'fake-refresh',
            },
          },
        }
      },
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
  return { handle, post, created, loggedIn, users }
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

test('login por usuário exige perfil ativo e não armazena a resposta em cache', async () => {
  const request = { ...cadastro, acao: 'entrar' }
  const disabled = setup({}, false)
  assert.equal((await disabled.post(request)).status, 400)
  assert.equal(disabled.loggedIn.length, 0)
  const enabled = setup()
  const result = await enabled.post(request)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('Access-Control-Allow-Origin'), origin)
  assert.equal(result.headers.get('Cache-Control'), 'no-store')
  assert.equal(enabled.loggedIn[0].email, 'equipe@example.test')
  assert.deepEqual(await result.json(), {
    access_token: 'fake-access',
    refresh_token: 'fake-refresh',
  })
})

test('cadastro requer acesso ao perfil pela sessão do solicitante', async () => {
  const { post, created } = setup(
    { ativo: true, papel: 'administrador' },
    true,
    false,
  )
  assert.equal((await post(cadastro, 'test-session')).status, 403)
  assert.equal(created.length, 0)
})
