const USERNAME = /^[a-z0-9._-]{3,30}$/
const LOGIN_DOMAIN = '@login.gestaon2.invalid'

// Contas antigas continuam entrando pelo e-mail completo.
export function loginEmail(value) {
  const login = value.trim().toLowerCase()
  if (login.includes('@')) return login
  if (!USERNAME.test(login)) throw Error('Informe um usuário ou e-mail válido.')
  return login + LOGIN_DOMAIN
}
