import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const sensitiveFile =
  /(?:^|\/)(?:\.env(?:\..+)?|\.npmrc|\.yarnrc\.yml)$|\.(?:pem|key|p12|pfx|crt|sqlite3?|dump)$/i
const forbidden =
  /\b(?:sb_secret_[\w-]{12,}|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[\w]{25,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/
const jwt = /\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g
export function hasPrivateData(path, content) {
  if (sensitiveFile.test(path) && path !== '.env.example') return true
  if (path.startsWith('importacao/') && path !== 'importacao/exemplo.json')
    return true
  if (forbidden.test(content)) return true
  for (const [, payload] of content.matchAll(jwt)) {
    try {
      const { role } = JSON.parse(Buffer.from(payload, 'base64url'))
      if (['service_role', 'authenticated', 'supabase_admin'].includes(role))
        return true
    } catch {
      // Um fragmento inválido não é um JWT.
    }
  }
  return false
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const files = new Set(
    execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { encoding: 'utf8' },
    )
      .split('\0')
      .filter(Boolean),
  )
  const issues = []
  for (const path of files) {
    try {
      if (hasPrivateData(path, readFileSync(path, 'utf8'))) issues.push(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (issues.length) {
    console.error('Revise os arquivos que podem conter dados privados:')
    for (const path of issues) console.error(' - ' + path)
    process.exitCode = 1
  } else {
    console.log(
      'Nenhum arquivo privado ou credencial conhecida encontrado nos arquivos verificados.',
    )
  }
}
