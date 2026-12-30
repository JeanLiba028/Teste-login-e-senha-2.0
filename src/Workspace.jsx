import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  LogOut,
  Upload,
  Menu,
  X,
  CalendarDays,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { client, local, load, message } from './backend'
import { Team, Person } from './Person'
import { Notifications } from './Notifications'
import { Brand } from './auth/Brand'
import { ChangePassword } from './auth/forms'
import { today } from './domain'
import { View, pages, SearchContext } from './views'
import { Form, Import } from './forms'
import { LeaveRequests } from './LeaveRequests'

export function Workspace({ user, onPasswordChanged }) {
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
  const [filters, setFilters] = useState(true)
  const [period, setPeriod] = useState('')
  const [assignee, setAssignee] = useState('')
  const [shiftStatus, setShiftStatus] = useState('')
  const sequence = useRef(0)

  const refresh = useCallback(async () => {
    const current = ++sequence.current

    try {
      const fresh = await load(user.id)
      if (current !== sequence.current) return
      setState(fresh)
      setError('')
    } catch (err) {
      if (current !== sequence.current) return
      if (
        ['401', '403', '42501', 'PGRST116', 'PGRST301', 'PGRST303'].includes(
          String(err.code ?? err.status),
        )
      ) {
        setState({})
      }
      setError(message(err))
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
    return <ChangePassword onDone={onPasswordChanged} />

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
                  setFilters(i === 0)
                  setPage(i)
                  setMenu(false)
                }}
              >
                <Icon size={17} />
                {name}
                {i === 4 &&
                  profile.envia_avisos &&
                  (db.solicitacoes_folga || []).some(
                    (r) => r.status === 'pendente',
                  ) && (
                    <span
                      className="leave-count"
                      aria-label="Solicitações pendentes"
                    >
                      {
                        db.solicitacoes_folga.filter(
                          (r) => r.status === 'pendente',
                        ).length
                      }
                    </span>
                  )}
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
                  'outline ' +
                  (period || assignee || shiftStatus || filters
                    ? 'selected'
                    : '')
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
        {current === 0 &&
          (filters || period || assignee || shiftStatus || reference) && (
            <div className="filters scale-filters">
              {filters ? (
                <>
                  <label>
                    Mês
                    <input
                      type="month"
                      aria-label="Mês da escala"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                    />
                  </label>
                  <label>
                    Plantonista
                    <select
                      value={assignee}
                      onChange={(e) => setAssignee(e.target.value)}
                    >
                      <option value="">Todos os plantonistas</option>
                      {db.colaboradores.map((x) => (
                        <option key={x.id} value={x.nome}>
                          {x.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Situação
                    <select
                      value={shiftStatus}
                      onChange={(e) => setShiftStatus(e.target.value)}
                    >
                      <option value="">Todas as situações</option>
                      <option value="pending">Vagas a definir</option>
                      <option value="assigned">Plantões definidos</option>
                      <option value="conflict">Conflitos com férias</option>
                    </select>
                  </label>
                </>
              ) : (
                <span>
                  {[
                    period.split('-').reverse().join('/'),
                    assignee,
                    {
                      pending: 'Vagas a definir',
                      assigned: 'Plantões definidos',
                      conflict: 'Conflitos com férias',
                    }[shiftStatus],
                    reference && 'Data personalizada',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
              <button
                onClick={() => {
                  setPeriod('')
                  setAssignee('')
                  setShiftStatus('')
                  setReference('')
                  setQuery('')
                  setFilters(true)
                }}
              >
                Limpar filtros
              </button>
            </div>
          )}
        {error && (
          <p role="alert">
            {error} <button onClick={refresh}>Tentar novamente</button>
          </p>
        )}

        {current === 4 && (
          <LeaveRequests {...{ db, profile, refresh }} notify={setToast} />
        )}
        <SearchContext.Provider value={query}>
          <View
            {...{ db, edit, profile, period, assignee, shiftStatus }}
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
