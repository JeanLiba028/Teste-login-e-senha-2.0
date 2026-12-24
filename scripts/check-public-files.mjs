import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const sensitiveFile = /(?:^|\/)\.env(?:\..+)?$|\.(?:pem|key|p12|pfx|crt)$/i
const forbidden =
  /\b(?:sb_secret_[\w-]{12,}|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[\w]{25,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/
const jwt = /\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g
const issues = new Set()

for (const path of tracked) {
  if (sensitiveFile.test(path) && path !== '.env.example') issues.add(path)
  if (path.startsWith('importacao/') && path !== 'importacao/exemplo.json')
    issues.add(path)
  let content
  try {
    content = readFileSync(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') continue
    throw err
  }
  if (forbidden.test(content)) issues.add(path)
  for (const [, payload] of content.matchAll(jwt)) {
    try {
      const { role } = JSON.parse(Buffer.from(payload, 'base64url'))
      if (['service_role', 'authenticated', 'supabase_admin'].includes(role))
        issues.add(path)
    } catch {
      // Um fragmento inválido não é um JWT.
    }
  }
}

if (issues.size) {
  console.error(
    'Revise os arquivos rastreados que podem conter dados privados:',
  )
  for (const path of issues) console.error(' - ' + path)
  process.exitCode = 1
} else {
  console.log(
    'Nenhum arquivo privado ou credencial conhecida encontrado nos arquivos rastreados.',
  )
}
