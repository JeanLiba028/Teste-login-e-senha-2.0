import { createBrowserClient } from './auth/client'
import { tables } from './domain'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const local = import.meta.env.DEV && !url && !key
export const client = url && key ? createBrowserClient(url, key) : null
export const demoUser = {
  id: 'demo',
  nome: 'Demonstração',
  papel: 'administrador',
  ativo: true,
}
export function check(result) {
  if (result.error) throw result.error
  return result.data
}
export function message(error) {
  if (error?.status === 429)
    return 'Muitas tentativas. Aguarde e tente novamente.'
  const reasons = {
    'New password should be different from the old password.':
      'Escolha uma senha diferente da inicial.',
    23503:
      'Há referências entre registros. Confira os colaboradores e os vínculos.',
    23505: 'Este registro já existe.',
    23514: 'Confira os valores e as datas informadas.',
    '23P01': 'Já há férias no intervalo indicado.',
    42501: 'Você não tem permissão para essa ação.',
    PGRST116:
      'O registro mudou ou a sessão perdeu acesso. Confira a lista ou entre novamente.',
    'Invalid login credentials':
      'Usuário, e-mail ou senha incorretos. Use o e-mail completo para contas criadas pelo painel.',
    'Email not confirmed': 'Confirme o seu e-mail para entrar.',
    'Failed to fetch': 'Falha de conexão. Tente novamente.',
  }
  return (
    reasons[error.code] ||
    reasons[error.message] ||
    error.message ||
    'Não foi possível concluir a operação.'
  )
}
async function readTable(table) {
  const rows = []
  const pageSize = table === 'auditoria' ? 100 : 500
  for (let start = 0; ; start += pageSize) {
    let query = client
      .from(table)
      .select('*')
      .order('id', { ascending: !['auditoria', 'avisos'].includes(table) })
    const page = check(await query.range(start, start + pageSize - 1))
    rows.push(...page)
    if (table === 'auditoria' || page.length < pageSize) return rows
  }
}
function withIds(seed) {
  return Object.fromEntries(
    tables.map((t) => [t, seed[t].map((r, i) => ({ ...r, id: t + i }))]),
  )
}

export async function load(userId) {
  if (import.meta.env.DEV && local) {
    const { default: seed } = await import('../importacao/exemplo.json')
    const data =
      JSON.parse(localStorage.getItem('n2-preview') || 'null') || withIds(seed)
    return {
      profile: { ...demoUser, envia_avisos: true },
      data: { ...data, solicitacoes_folga: data.solicitacoes_folga || [] },
    }
  }
  const profile = check(
    await client.from('perfis').select('*').eq('id', userId).single(),
  )
  if (!profile.ativo || profile.trocar_senha) return { profile, data: null }
  const names =
    profile.papel === 'administrador'
      ? [...tables, 'perfis', 'auditoria']
      : tables
  const data = Object.fromEntries(
    await Promise.all(
      [...names, 'avisos'].map(async (t) => [t, await readTable(t)]),
    ),
  )
  try {
    data.solicitacoes_folga = await readTable('solicitacoes_folga')
  } catch (error) {
    // Uma publicação anterior à migração não deve derrubar o painel inteiro.
    if (!['PGRST205', '42P01'].includes(String(error.code))) throw error
    data.solicitacoes_folga = null
  }
  return { profile, data }
}
export async function save(table, row, data, remove, version) {
  const { id, ...fields } = row
  if (local) {
    const copy = structuredClone(data)
    if (!id) copy[table].push({ ...fields, id: crypto.randomUUID() })
    else if (remove) copy[table] = copy[table].filter((x) => x.id !== id)
    else
      copy[table] = copy[table].map((x) =>
        x.id === id ? { ...x, ...fields } : x,
      )
    if (table === 'colaboradores' && id) {
      const old = data.colaboradores.find((x) => x.id === id).nome
      for (const t of [
        'plantoes',
        'feriados',
        'rodizios',
        'ferias',
        'folgas',
      ]) {
        for (const r of copy[t])
          for (const k of [
            'p1',
            'p2',
            'pessoa',
            'telegram1',
            'telegram2',
            'portabilidade',
            'redmine',
          ]) {
            if (r[k] !== old) continue
            if (remove) throw Error('Colaborador com registros vinculados.')
            r[k] = fields.nome
          }
      }
    }
    localStorage.setItem('n2-preview', JSON.stringify(copy))
    return
  }
  if (table === 'perfis' && !id) {
    const { error } = await client.functions.invoke('convidar', {
      body: { ...fields, acao: 'criar' },
    })
    if (error)
      throw Error(
        (await error.context?.json?.().catch(() => null))?.message ||
          'Confira a publicação da função de convite.',
      )
    return
  }
  const q = client.from(table)
  const mutation = remove
    ? q.delete().eq('id', id)
    : id
      ? q.update(fields).eq('id', id)
      : q.insert(fields)
  if (id) mutation.eq('versao', version)
  check(await mutation.select('id').single())
}
