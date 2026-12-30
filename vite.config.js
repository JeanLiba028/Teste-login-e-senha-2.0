import { defineConfig, loadEnv } from 'vite'
import publicConfig from './supabase.public.json' with { type: 'json' }

function isPublicKey(key) {
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return true
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false
  try {
    return (
      JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'
    )
  } catch {
    return false
  }
}

function supabaseEndpoint(value, command) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw Error('Informe uma URL válida para o Supabase.')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const allowed =
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && loopback && command === 'serve')
  if (
    !allowed ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw Error('Use a URL HTTPS do Supabase sem credenciais ou parâmetros.')
  }
  return url
}

function contentSecurityPolicy(endpoint) {
  const realtimeOrigin = endpoint.origin.replace(/^http/, 'ws')
  return {
    name: 'gestao-n2-content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      const content = [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "connect-src 'self' " + endpoint.origin + ' ' + realtimeOrigin,
      ].join('; ')
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  let url = env.VITE_SUPABASE_URL
  let key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (mode === 'pages' && !url && !key) {
    url = publicConfig.url
    key = publicConfig.publishableKey
  }
  if (Boolean(url) !== Boolean(key)) {
    throw Error('Preencha a URL e a chave pública juntas em .env.local.')
  }
  if (command === 'build' && !url) {
    throw Error('Configure o Supabase para publicar.')
  }
  if (key && !isPublicKey(key)) {
    throw Error('Use somente uma chave pública publishable ou anon.')
  }
  const endpoint = url ? supabaseEndpoint(url, command) : null
  return {
    envPrefix: [],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(endpoint?.href || ''),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
        key || '',
      ),
    },
    plugins: endpoint ? [contentSecurityPolicy(endpoint)] : [],
    server: {
      host: '127.0.0.1',
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key,p12,pfx,cer,der,sql}',
          '**/.npmrc',
          '**/.yarnrc.yml',
          '**/.git/**',
          '**/supabase/**',
          '**/importacao/!(exemplo.json)',
          '**/importacao/*/**',
        ],
      },
    },
    preview: { host: '127.0.0.1' },
    base: mode === 'pages' ? '/Teste-login-e-senha-2.0/' : '/',
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (key && id.includes('/node_modules/@supabase/'))
              return 'supabase'
          },
        },
      },
    },
  }
})
