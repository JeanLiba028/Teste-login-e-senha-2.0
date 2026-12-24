const MAX_BODY_BYTES = 8192
const LOGIN = /^[a-z0-9._-]{3,30}$/
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

function permitsOrigin(origin, allowedOrigins) {
  if (!origin || allowedOrigins.has(origin)) return true
  try {
    const url = new URL(origin)
    return (
      url.protocol === 'http:' &&
      LOOPBACK.has(url.hostname) &&
      url.origin === origin
    )
  } catch {
    return false
  }
}

async function readBody(request) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get('content-type') || '',
    )
  ) {
    return { status: 415, message: 'Envie os dados em JSON.' }
  }
  const reader = request.body?.getReader()
  if (!reader) return { status: 400, message: 'Dados ausentes.' }
  const bytes = new Uint8Array(MAX_BODY_BYTES)
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.length > bytes.length - length) {
        await reader.cancel()
        return { status: 413, message: 'Dados acima do tamanho permitido.' }
      }
      bytes.set(value, length)
      length += value.length
    }
    const data = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        bytes.subarray(0, length),
      ),
    )
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error()
    return { data }
  } catch {
    return { status: 400, message: 'Dados inválidos.' }
  } finally {
    reader.releaseLock()
  }
}

export function createHandler({ server, createAuth, origins }) {
  const allowedOrigins = new Set(origins)
  return async (request) => {
    const origin = request.headers.get('origin')
    const headers = new Headers({
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    const reply = (status, message) =>
      Response.json({ message }, { status, headers })

    if (!permitsOrigin(origin, allowedOrigins))
      return reply(403, 'Origem não autorizada.')
    if (origin) headers.set('Access-Control-Allow-Origin', origin)
    headers.set(
      'Access-Control-Allow-Headers',
      'authorization, x-client-info, apikey, content-type',
    )
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')

    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') return reply(405, 'Método inválido.')

    const body = await readBody(request)
    if (!body.data) return reply(body.status, body.message)
    const { acao = 'criar' } = body.data
    if (acao !== 'criar' && acao !== 'entrar')
      return reply(400, 'Ação inválida.')

    const usuario =
      typeof body.data.usuario === 'string'
        ? body.data.usuario.trim().toLowerCase()
        : ''
    const senha = typeof body.data.senha === 'string' ? body.data.senha : ''
    if (!LOGIN.test(usuario) || !senha)
      return reply(400, 'Confira o usuário e a senha.')

    try {
      if (acao === 'entrar') {
        const auth = createAuth()
        const { data: account, error: lookupError } = await server
          .from('perfis')
          .select('email,ativo')
          .eq('usuario', usuario)
          .maybeSingle()
        if (lookupError)
          return reply(
            503,
            'Login temporariamente indisponível. Tente novamente.',
          )
        if (!account?.ativo) return reply(400, 'Usuário ou senha incorretos.')

        const { data, error } = await auth.auth.signInWithPassword({
          email: account.email,
          password: senha,
        })
        if (error?.status === 429)
          return reply(429, 'Muitas tentativas. Aguarde e tente novamente.')
        if (error || !data.session)
          return reply(400, 'Usuário ou senha incorretos.')
        const { access_token, refresh_token } = data.session
        return Response.json({ access_token, refresh_token }, { headers })
      }

      const authorization = request.headers.get('Authorization') || ''
      const token = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1]
      if (!token) return reply(401, 'Entre novamente.')
      const caller = createAuth(token)
      const {
        data: { user },
        error: userError,
      } = await caller.auth.getUser(token)
      if (userError || !user) return reply(401, 'Sessão expirada.')

      const { data: profile } = await caller
        .from('perfis')
        .select('ativo,papel,trocar_senha')
        .eq('id', user.id)
        .single()
      if (
        !profile?.ativo ||
        profile.trocar_senha ||
        profile.papel !== 'administrador'
      ) {
        return reply(403, 'Acesso restrito ao administrador.')
      }
      const nome =
        typeof body.data.nome === 'string' ? body.data.nome.trim() : ''
      if (!nome || nome.length > 120 || senha.length < 8) {
        return reply(
          400,
          'Informe um nome válido e uma senha com pelo menos 8 caracteres.',
        )
      }
      const email = usuario + '@login.gestaon2.invalid'
      const { data, error } = await server.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true,
      })
      if (error || !data.user)
        return reply(
          400,
          'Não foi possível criar a conta. Confira o usuário e a senha.',
        )

      const { error: profileError } = await server.from('perfis').upsert(
        {
          id: data.user.id,
          email,
          usuario,
          nome,
          papel: 'visualizador',
          ativo: true,
          trocar_senha: true,
        },
        { onConflict: 'id' },
      )

      if (profileError) {
        await server.auth.admin.deleteUser(data.user.id)
        return reply(500, 'A conta não pôde ser configurada. Tente novamente.')
      }
      return reply(200, 'Colaborador cadastrado com sucesso.')
    } catch {
      return reply(
        503,
        'Serviço temporariamente indisponível. Tente novamente.',
      )
    }
  }
}
