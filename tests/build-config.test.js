import assert from 'node:assert/strict'
import test from 'node:test'
import config from '../vite.config.js'

function configured(url, key, mode = 'production', command = 'build') {
  const names = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']
  const previous = names.map((name) => process.env[name])
  try {
    process.env[names[0]] = url
    process.env[names[1]] = key
    return config({ command, mode })
  } finally {
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name]
      else process.env[name] = previous[i]
    })
  }
}
const url = 'https://projeto.example.test'
const key = 'sb_publishable_build_example'

test('publicação exige configuração explícita e chave pública', () => {
  assert.throws(() => configured('', ''), /Configure o Supabase/)
  assert.throws(() => configured(url, ''), /juntas/)
  assert.throws(
    () => configured(url, 'sb_' + 'secret_' + 'a'.repeat(20)),
    /somente uma chave pública/,
  )
  const jwt = [
    Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
    Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url'),
    'assinatura_de_teste',
  ].join('.')
  assert.throws(() => configured(url, jwt), /somente uma chave pública/)
})

test('URL de produção exige HTTPS e origem sem credenciais ou parâmetros', () => {
  for (const invalid of [
    'http://projeto.example.test',
    url + '/caminho',
    url + '?token=exemplo',
    url + '#fragmento',
    'https://usuario:senha@projeto.example.test',
  ]) {
    assert.throws(() => configured(invalid, key), /URL HTTPS/)
  }
  assert.throws(
    () => configured('http://localhost:54321', key, 'pages'),
    /URL HTTPS/,
  )
  assert.throws(() => configured('http://localhost:54321', key), /URL HTTPS/)
  assert.ok(configured('http://localhost:54321', key, 'development', 'serve'))
})

test('build restringe conexões à origem configurada e não injeta outras variáveis', () => {
  const result = configured(url, key)
  assert.deepEqual(result.envPrefix, [])
  assert.equal(result.server.host, '127.0.0.1')
  assert.ok(result.server.fs.deny.includes('**/.npmrc'))
  const [tag] = result.plugins[0].transformIndexHtml()
  assert.match(tag.attrs.content, /default-src 'none'/)
  assert.match(tag.attrs.content, /script-src 'self'/)
  assert.match(
    tag.attrs.content,
    /connect-src 'self' https:\/\/projeto.example.test wss:\/\/projeto.example.test/,
  )
  assert.ok(!tag.attrs.content.includes('unsafe-eval'))
})

test('Pages compila com a configuração pública do projeto quando não há variáveis', () => {
  const result = configured('', '', 'pages')
  assert.ok(
    JSON.parse(result.define['import.meta.env.VITE_SUPABASE_URL']).startsWith(
      'https://',
    ),
  )
  assert.ok(
    JSON.parse(
      result.define['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY'],
    ).startsWith('sb_publishable_'),
  )
  assert.throws(() => configured(url, '', 'pages'), /juntas/)
})
