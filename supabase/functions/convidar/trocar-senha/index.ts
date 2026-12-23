
import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

const reply = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), { status, headers })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, 'Método inválido.')

  const authorization = req.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return reply(401, 'Entre novamente.')
  }

  const url = Deno.env.get('SUPABASE_URL')!
  const server = createClient(
    url,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )

  const token = authorization.slice(7)
  const { data: { user }, error } = await server.auth.getUser(token)

  if (error || !user) return reply(401, 'Sessão expirada.')

  const { data: profile } = await server
    .from('perfis')
    .select('ativo,trocar_senha')
    .eq('id', user.id)
    .single()

  if (!profile?.ativo) return reply(403, 'Conta desativada.')

  if (!profile.trocar_senha) {
    return reply(400, 'Não há troca de senha pendente.')
  }

  const body = await req.json().catch(() => ({}))
  const senha = typeof body.senha === 'string' ? body.senha : ''

  if (senha.length < 8) {
    return reply(400, 'A senha deve ter pelo menos 8 caracteres.')
  }

  const { error: passwordError } =
    await server.auth.admin.updateUserById(user.id, { password: senha })

  if (passwordError) return reply(400, 'Não foi possível atualizar a senha.')

  const { error: profileError } = await server
    .from('perfis')
    .update({ trocar_senha: false })
    .eq('id', user.id)

  if (profileError) {
    return reply(500, 'Senha alterada, mas a confirmação ficou pendente. Tente novamente.')
  }

  return reply(200, 'Senha alterada com sucesso.')
})
