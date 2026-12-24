import React, { useState } from 'react'
import { client, check, message } from '../backend'
import { Brand } from './Brand'

async function endPasswordChange(onDone) {
  onDone()
  const result = await client.auth.signOut({ scope: 'global' })
  if (result.error) await client.auth.signOut({ scope: 'local' })
}

export function Auth({ reset, onDone, initialNotice }) {
  const [forgot, setForgot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(initialNotice || '')
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get('email') || '').trim()
    const password = String(data.get('password') || '')

    setError('')
    setNotice('')
    setBusy(true)

    try {
      if (reset) {
        check(await client.auth.updateUser({ password }))
        await endPasswordChange(onDone)
      } else if (forgot) {
        if (!email.includes('@')) {
          throw Error(
            'Para recuperar pelo login de usuário, solicite uma nova senha ao administrador.',
          )
        }

        check(
          await client.auth.resetPasswordForEmail(email, {
            redirectTo: location.origin + location.pathname,
          }),
        )

        setNotice(
          'Se o endereço estiver cadastrado, você receberá um link por e-mail.',
        )
      } else {
        if (email.includes('@')) {
          check(await client.auth.signInWithPassword({ email, password }))
        } else {
          const { data: session, error } = await client.functions.invoke(
            'convidar',
            {
              body: {
                acao: 'entrar',
                usuario: email.toLowerCase(),
                senha: password,
              },
            },
          )
          if (error) {
            const details = await error.context?.json?.().catch(() => null)
            throw Error(
              details?.message ||
                'Falha ao acessar o login. Tente o e-mail completo.',
            )
          }
          check(await client.auth.setSession(session))
        }
      }
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <article>
        <Brand />
        <h1>
          {reset
            ? 'Definir senha'
            : forgot
              ? 'Recuperar senha'
              : 'Entrar na sua conta'}
        </h1>

        {!client ? (
          <p>
            Configure a URL e a chave pública do Supabase conforme o README e
            gere o site novamente.
          </p>
        ) : (
          <form onSubmit={submit}>
            {!reset && (
              <label>
                Usuário ou e-mail
                <input
                  type="text"
                  name="email"
                  autoComplete="username"
                  required
                />
              </label>
            )}

            {!forgot && (
              <label>
                {reset ? 'Nova senha' : 'Senha'}
                <input
                  name="password"
                  type="password"
                  autoComplete={reset ? 'new-password' : 'current-password'}
                  minLength={reset ? 8 : undefined}
                  required
                />
              </label>
            )}

            {error && <p role="alert">{error}</p>}
            {notice && <p>{notice}</p>}

            <button disabled={busy} className="primary">
              {busy
                ? 'Aguarde…'
                : reset
                  ? 'Salvar senha'
                  : forgot
                    ? 'Enviar link'
                    : 'Entrar'}
            </button>

            {!reset && (
              <button
                type="button"
                onClick={() => {
                  setForgot(!forgot)
                  setNotice('')
                  setError('')
                }}
              >
                {forgot ? 'Voltar ao login' : 'Esqueci minha senha'}
              </button>
            )}
          </form>
        )}
      </article>
    </main>
  )
}

export function ChangePassword({ onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const senha = String(data.get('senha') || '')
    const confirmar = String(data.get('confirmar') || '')

    setError('')
    setNotice('')

    if (senha.length < 8) {
      setError('A senha deve ter pelo menos 8 caracteres.')
      return
    }

    if (senha !== confirmar) {
      setError('As senhas não coincidem.')
      return
    }

    setBusy(true)

    try {
      check(await client.auth.updateUser({ password: senha }))
      setNotice('Senha alterada com sucesso.')
      await endPasswordChange(onDone)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <article>
        <Brand />
        <h1>Crie sua nova senha</h1>
        <p>
          Por segurança, você precisa trocar a senha inicial antes de acessar o
          sistema.
        </p>

        <form onSubmit={submit}>
          <label>
            Nova senha
            <input
              name="senha"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>

          <label>
            Confirmar nova senha
            <input
              name="confirmar"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>

          {error && <p role="alert">{error}</p>}
          {notice && <p>{notice}</p>}

          <button className="primary" disabled={busy}>
            {busy ? 'Salvando…' : 'Alterar senha'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => client.auth.signOut({ scope: 'local' })}
          >
            Sair
          </button>
        </form>
      </article>
    </main>
  )
}
