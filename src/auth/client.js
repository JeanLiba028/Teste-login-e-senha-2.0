import { createClient } from '@supabase/supabase-js'

export function createBrowserClient(url, key) {
  if (window.self !== window.top) return null
  const project = new URL(url).hostname.split('.')[0]
  const tabKey = 'gestao-n2-' + project + '-aba'
  let storage
  let storageKey

  try {
    // Retira a sessão persistente usada nas versões anteriores.
    const previousKey = 'sb-' + project + '-auth-token'
    for (const suffix of ['', '-user', '-code-verifier']) {
      localStorage.removeItem(previousKey + suffix)
    }
  } catch {
    // O navegador pode desabilitar o armazenamento local.
  }

  try {
    storage = sessionStorage
    const tab = storage.getItem(tabKey) || crypto.randomUUID()
    storage.setItem(tabKey, tab)
    // A biblioteca usa storageKey também como nome do canal entre abas.
    storageKey = tabKey + '-' + tab
  } catch {
    storage = undefined
  }

  return createClient(url, key, {
    auth: { storageKey, storage, persistSession: Boolean(storage) },
  })
}
