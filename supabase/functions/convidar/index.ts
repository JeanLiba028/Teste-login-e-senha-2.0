import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { createHandler } from './handler.js'

const url = Deno.env.get('SUPABASE_URL')!
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
}
const server = createClient(
  url,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  options,
)
const createAuth = () =>
  createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, options)
const origins = [
  'https://jeanliba028.github.io',
  ...(Deno.env.get('N2_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
]

Deno.serve(createHandler({ server, createAuth, origins }))
