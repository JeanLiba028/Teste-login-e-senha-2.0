import { Team, Person } from './Person'
import { Notifications } from './Notifications'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarRange,
  LogOut,
  Upload,
  Menu,
  X,
  CalendarDays,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { client, local, load, check, message, demoUser } from './backend'
import { today } from './domain'
import { View, pages, SearchContext } from './views'
import { Form, Import } from './forms'
import './styles.css'
import './controls.css'

function Brand() {
  return (
    <div className="brand">
      <CalendarRange size={24} />
      Gestão <b>N2</b>
    </div>
  )
}

const recovery = /type=(recovery|invite)(&|$)/.test(location.hash)

function Auth({ reset, onDone }) {
  const [forgot, setForgot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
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
        onDone()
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

function ChangePassword({ onDone }) {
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
      await onDone()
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

function Workspace({ user }) {
  const [state, setState] = useState({})
  const [page, setPage] = useState(0)
  const [now, setNow] = useState(today)
  const [modal, setModal] = useState(null)
  const [menu, setMenu] = useState(false)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
  const [query, setQuery] = useState('')
  const [reference, setReference] = useState('')
  const [filters, setFilters] = useState(false)
  const [period, setPeriod] = useState('')
  const [pending, setPending] = useState(false)
  const sequence = useRef(0)

  const refresh = useCallback(async () => {
    const current = ++sequence.current

    try {
      const fresh = await load(user.id)
      if (current !== sequence.current) return
      setState(fresh)
      setError('')
    } catch (err) {
      if (current === sequence.current) setError(message(err))
    }
  }, [user.id])

  useEffect(() => {
    refresh()

    const sync = () => {
      if (!document.hidden) refresh()
    }

    const clock = setInterval(() => setNow(today()), 30000)
    const fallback = setInterval(sync, 60000)

    document.addEventListener('visibilitychange', sync)
    window.addEventListener('online', refresh)

    let timer

    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 180)
    }

    if (local) window.addEventListener('storage', changed)

    const channel = client
      ?.channel('n2-' + user.id)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sincronizacao',
        },
        changed,
      )
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') refresh()
      })

    return () => {
      clearTimeout(timer)
      clearInterval(clock)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('online', refresh)
      window.removeEventListener('storage', changed)
      if (channel) client.removeChannel(channel)
    }
  }, [refresh, user.id])

  useEffect(() => {
    const timer = setTimeout(() => setToast(''), 3600)
    return () => clearTimeout(timer)
  }, [toast])

  const { profile, data: db } = state
  const admin = profile?.papel === 'administrador'
  const canWrite = admin
  const manage = admin && !local

  useEffect(() => {
    setModal(null)
    setPage(0)
  }, [profile?.papel, profile?.ativo])

  const logout = () => client.auth.signOut({ scope: 'local' })

  if (profile?.ativo && profile.trocar_senha)
    return <ChangePassword onDone={refresh} />

  if (!db) {
    return (
      <main className="login">
        <article>
          <Brand />
          <p>
            {error ||
              (profile
                ? 'Seu acesso está desativado. Solicite a ativação ao administrador.'
                : 'Carregando…')}
          </p>
          {error && <button onClick={refresh}>Tentar novamente</button>}
          {client && <button onClick={logout}>Sair</button>}
        </article>
      </main>
    )
  }

  const edit = canWrite ? (table, row) => setModal({ table, row }) : null
  const close = () => setModal(null)

  const done = (text) => {
    close()
    setToast(text)
    refresh()
  }

  const current = !manage && page >= 6 ? 0 : page
  const years = [
    ...new Set([...db.plantoes, ...db.feriados].map((x) => x.data.slice(0, 4))),
  ].sort()
  if (!years.length) years.push('2026', '2027')
  const date = reference || now
  const displayName =
    profile.nome || profile.usuario || profile.email?.split('@')[0]

  return (
    <Team.Provider value={db.colaboradores}>
      <header className="top">
        <div className="wrap">
          <Brand />

          <button
            className="menu"
            aria-label="Menu"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>

          <nav className={menu ? 'open' : ''}>
            {pages.slice(0, manage ? 8 : 6).map(([name, Icon], i) => (
              <button
                aria-current={i === current ? 'page' : undefined}
                key={name}
                onClick={() => {
                  setQuery('')
                  setFilters(false)
                  setPage(i)
                  setMenu(false)
                }}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>

          <div className="account">
            <span className={'status ' + (live ? 'live' : '')}>
              {local ? 'Modo local' : live ? 'Ao vivo' : 'Reconectando'}
            </span>

            <label className="search">
              <Search size={15} />
              <input
                aria-label="Buscar nesta tela"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar…"
              />
            </label>
            {client && (
              <>
                <div
                  className="identity"
                  title={displayName + ' · ' + profile.papel}
                >
                  <Person name={displayName} />
                </div>
                <Notifications
                  db={db}
                  profile={profile}
                  refresh={refresh}
                  notify={setToast}
                />
                <button title="Sair" aria-label="Sair" onClick={logout}>
                  <LogOut size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="wrap">
        <div className="heading">
          <h1>
            {current === 0 ? 'Painel de plantão' : pages[current][0]}
            {current === 0 && years.length > 0 && (
              <span>
                Escala {years[0]}
                {years.length > 1 ? ' / ' + years.at(-1) : ''}
              </span>
            )}
          </h1>

          {current === 0 && (
            <>
              <label
                className="today"
                title="Data de referência para os próximos eventos"
              >
                <CalendarDays size={16} />
                {new Date(date + 'T12:00:00')
                  .toLocaleDateString('pt-BR', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                  .replaceAll(' de ', ' ')
                  .replace('.', '')}
                <input
                  type="date"
                  aria-label="Data de referência"
                  value={date}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
              <button
                aria-label="Filtros"
                title="Filtros"
                aria-expanded={filters}
                className={
                  'outline ' + (period || pending || filters ? 'selected' : '')
                }
                onClick={() => setFilters(!filters)}
              >
                <SlidersHorizontal size={16} />
              </button>
              {manage && (
                <button
                  className="primary"
                  onClick={() => setModal({ import: true })}
                >
                  <Upload size={16} />
                  Importar escala
                </button>
              )}
              {edit && (
                <button className="outline" onClick={() => edit('plantoes')}>
                  <Plus size={16} />
                  Novo Plantão
                </button>
              )}
            </>
          )}
        </div>
        {current === 0 && (filters || period || pending || reference) && (
          <div className="filters">
            {filters && (
              <>
                <label>
                  Mês da escala e dos feriados
                  <input
                    type="month"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={pending}
                    onChange={(e) => setPending(e.target.checked)}
                  />
                  Só vagas a definir
                </label>
              </>
            )}
            {!filters && (
              <span>
                {[
                  period.split('-').reverse().join('/'),
                  pending && 'Só vagas a definir',
                  reference && 'Data personalizada',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            <button
              onClick={() => {
                setPeriod('')
                setPending(false)
                setReference('')
                setFilters(false)
              }}
            >
              Limpar e voltar para hoje
            </button>
          </div>
        )}
        {error && (
          <p role="alert">
            {error} <button onClick={refresh}>Tentar novamente</button>
          </p>
        )}

        <SearchContext.Provider value={query}>
          <View
            {...{ db, edit, profile, period, pending }}
            now={current === 0 ? date : now}
            page={current}
          />
        </SearchContext.Provider>
      </main>

      {modal &&
        canWrite &&
        (modal.import
          ? manage && <Import {...{ done, close }} />
          : (modal.table !== 'perfis' || manage) && (
              <Form {...{ ...modal, db, admin, done, close }} />
            ))}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </Team.Provider>
  )
}

function App() {
  const [user, setUser] = useState(local ? demoUser : client ? undefined : null)
  const [reset, setReset] = useState(recovery)

  useEffect(() => {
    if (!client) return

    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setReset(true)
      if (!session) setReset(false)
      setUser(session?.user || null)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  if (user === undefined) return <main className="login">Carregando…</main>

  if (!user || reset) {
    return <Auth reset={reset && !!user} onDone={() => setReset(false)} />
  }

  return <Workspace key={user.id} user={user} />
}

createRoot(document.getElementById('root')).render(<App />)
