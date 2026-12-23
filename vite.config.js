import { defineConfig, loadEnv } from 'vite'

import publicConfig from './supabase.public.json'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  let url = env.VITE_SUPABASE_URL
  let key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (mode === 'pages' && !url && !key) {
    url = publicConfig.url
    key = publicConfig.publishableKey
  }
  if (mode === 'pages' && (!url || !key)) throw Error('Configure o Supabase para publicar.')
  if (Boolean(url) !== Boolean(key))
    throw Error('Preencha a URL e a chave pública juntas em .env.local.')
  if (key && !key.startsWith('sb_publishable_')) {
    let role
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role
    } catch {}
    if (role !== 'anon') throw Error('Use somente uma chave pública publishable ou anon.')
  }
  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url || ''),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key || ''),
    },
    base: mode === 'pages' ? '/Teste-login-e-senha-2.0/' : '/',
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (key && id.includes('/node_modules/@supabase/')) return 'supabase'
          },
        },
      },
    },
  }
})
