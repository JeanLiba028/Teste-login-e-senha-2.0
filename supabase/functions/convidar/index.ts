
import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
}

const reply = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), { status, headers })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, 'Método inválido.')

  const body = await req.json().catch(()=>null)
  const usuario = String(body?.usuario || '').trim().toLowerCase()
  const senha = typeof body?.senha === 'string' ? body.senha : ''
  const nome = String(body?.nome || '').trim()
  const url = Deno.env.get('SUPABASE_URL')!
  const options = {auth:{persistSession:false,autoRefreshToken:false}}
  const server = createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options)
  const auth = createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,options)
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return reply(400,'Informe um usuário válido de 3 a 30 caracteres.')
  const email = usuario+'@login.gestaon2.invalid'
  if (body.acao === 'entrar') {
    const {data:account} = await server.from('perfis').select('email').eq('usuario',usuario).maybeSingle()
    const {data,error} = await auth.auth.signInWithPassword({email:account?.email || email,password:senha})
    if (error || !data.session) return reply(400,'Usuário ou senha incorretos.')
    const {access_token,refresh_token} = data.session
    return Response.json({access_token,refresh_token},{headers})
  }
  const token = req.headers.get('Authorization')?.replace(/^Bearer /,'')
  if (!token) return reply(401,'Entre novamente.')
  const {data:{user}} = await server.auth.getUser(token)
  if (!user) return reply(401,'Sessão expirada.')
  const {data:profile} = await server.from('perfis').select('ativo,papel,trocar_senha').eq('id',user.id).single()
  if (!profile?.ativo || profile.trocar_senha || profile.papel !== 'administrador') return reply(403,'Acesso restrito.')
  if (!nome || senha.length < 8) return reply(400,'Informe nome e senha com pelo menos 8 caracteres.')
  const { data, error } = await server.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  })

  if (error || !data.user) {
    return reply(400, 'Não foi possível criar a conta. Verifique se o usuário já existe.')
  }

  const { error: profileError } = await server
    .from('perfis')
    .upsert({
      id: data.user.id,
      email,
      usuario,
      nome,
      papel: 'visualizador',
      ativo: true,
      trocar_senha: true,
    }, { onConflict: 'id' })

  if (profileError) {
    await server.auth.admin.deleteUser(data.user.id)
    return reply(500, 'A conta não pôde ser configurada. Tente novamente.')
  }

  return reply(200, 'Colaborador cadastrado com sucesso.')
})
