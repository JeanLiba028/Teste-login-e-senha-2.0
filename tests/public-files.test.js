import assert from 'node:assert/strict'
import test from 'node:test'
import { hasPrivateData } from '../scripts/check-public-files.mjs'

test('bloqueia arquivos privados e permite o modelo de ambiente', () => {
  for (const path of [
    '.env',
    '.env.local',
    'pasta/.env.prod',
    '.npmrc',
    'pasta/chave.pem',
    'backup.dump',
    'backup.sqlite3',
    'importacao/equipe.json',
  ]) {
    assert.equal(hasPrivateData(path, ''), true, path)
  }
  assert.equal(hasPrivateData('.env.example', 'VITE_SUPABASE_URL='), false)
  assert.equal(hasPrivateData('importacao/exemplo.json', '{}'), false)
})

test('identifica segredos e sessões sem bloquear chaves públicas do Supabase', () => {
  assert.equal(
    hasPrivateData('src/config.js', 'sb_' + 'secret_' + 'a'.repeat(30)),
    true,
  )
  assert.equal(
    hasPrivateData('README.md', 'github_' + 'pat_' + 'a'.repeat(40)),
    true,
  )
  assert.equal(
    hasPrivateData('cert.txt', '-----BEGIN ' + 'PRIVATE KEY-----'),
    true,
  )
  const jwt = (role) =>
    [
      Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
      Buffer.from(JSON.stringify({ role })).toString('base64url'),
      'assinatura_de_teste',
    ].join('.')
  assert.equal(hasPrivateData('config.js', jwt('service_role')), true)
  assert.equal(hasPrivateData('config.js', jwt('authenticated')), true)
  assert.equal(hasPrivateData('config.js', jwt('anon')), false)
  assert.equal(hasPrivateData('config.js', 'sb_publishable_exemplo'), false)
})
