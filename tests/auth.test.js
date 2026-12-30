import assert from 'node:assert/strict'
import test from 'node:test'
import { loginEmail } from '../src/auth/credentials.js'

test('login novo usa o endereço da conta criada pelo administrador', () => {
  assert.equal(loginEmail(' Colega.N2 '), 'colega.n2@login.gestaon2.invalid')
  assert.equal(loginEmail('usuario_2-0'), 'usuario_2-0@login.gestaon2.invalid')
})

test('contas antigas podem entrar pelo e-mail completo', () => {
  assert.equal(loginEmail(' Equipe@Example.test '), 'equipe@example.test')
})

test('usuários inválidos não geram uma requisição de autenticação', () => {
  for (const value of [
    '',
    'ab',
    'a'.repeat(31),
    'nome com espaço',
    '<script>',
  ]) {
    assert.throws(() => loginEmail(value), /usuário ou e-mail válido/)
  }
})
