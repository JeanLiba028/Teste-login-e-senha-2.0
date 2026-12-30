import { Person, normalize } from './Person'
import React, { useState } from 'react'
import {
  ArrowLeftRight,
  CalendarDays,
  CalendarCheck,
  CalendarClock,
  Clock3,
  Sun,
  Flag,
  Hourglass,
  ChartNoAxesColumn,
  Plus,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Coffee,
  BookOpen,
  History,
  Users,
  TreePalm,
  ClipboardList,
  AlertTriangle,
} from 'lucide-react'
import {
  add,
  day,
  schedule,
  dateBR,
  scores,
  events,
  types,
  matchesScaleFilter,
} from './domain'

export const pages = [
  ['Escala', CalendarCheck],
  ['Calendário', CalendarDays],
  ['Funções e rodízio', ArrowLeftRight],
  ['Férias', TreePalm],
  ['Registro de folgas', Coffee],
  ['Histórico', BookOpen],
  ['Usuários', Users],
  ['Auditoria', History],
]
const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
export const SearchContext = React.createContext('')
function matches(row, query) {
  return (
    !query ||
    Object.entries(row).some(([key, value]) => {
      if (
        ['id', 'foto', 'versao'].includes(key) ||
        value == null ||
        typeof value === 'object'
      )
        return false
      const text = /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateBR(value) : value
      return normalize(text).includes(query)
    })
  )
}
function Panel({ title, icon: Icon, children, create, tools, styleName = '' }) {
  return (
    <section className={'panel ' + styleName}>
      <header>
        <Icon size={18} />
        <h2>{title}</h2>
        {tools}
        {create && (
          <button
            className="add"
            title={'Adicionar · ' + title}
            aria-label={'Adicionar · ' + title}
            onClick={create}
          >
            <Plus size={18} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}
function Table({ cols, rows, render, edit, identify = (x) => x.id }) {
  const query = normalize(React.useContext(SearchContext))
  rows = rows.filter((row) => matches(row, query))
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr
              key={identify(x, i)}
              tabIndex={edit ? 0 : undefined}
              title={edit ? 'Editar registro' : undefined}
              onClick={edit ? () => edit(x) : undefined}
              onKeyDown={(e) => {
                if (edit && e.currentTarget === e.target && e.key === 'Enter')
                  edit(x)
              }}
            >
              {render(x).map((cell, j) => (
                <td key={j}>{cell ?? '—'}</td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={cols.length} className="empty">
                Nenhum registro
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
function Metrics({ items }) {
  return (
    <div className="metrics">
      {items.map(([title, value, subtitle, Icon], i) => (
        <div key={title}>
          {Icon && (
            <span className={'icon i' + i}>
              <Icon size={21} />
            </span>
          )}
          <div>
            <small>{title}</small>
            <strong>{value}</strong>
            {subtitle && <span>{subtitle}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
const byDate = (a, b) => a.data.localeCompare(b.data)
function WorkHours({ text }) {
  return text.split(' - ').map((part, index) => (
    <React.Fragment key={index}>
      {index > 0 && <br />}
      {part.replace(' as ', ' às ')}
    </React.Fragment>
  ))
}
function Dashboard({ db, edit, now, period, assignee, shiftStatus }) {
  const [tab, setTab] = useState(0)
  const query = normalize(React.useContext(SearchContext))
  const shifts = schedule(db)
  const next = shifts.find((x) => !x.saturday && x.data >= now)
  const off = shifts
    .filter((x) => x.off && x.off >= now)
    .sort((a, b) => a.off.localeCompare(b.off))[0]
  const holidays = [...db.feriados].sort(byDate)
  const holiday = holidays.find((x) => x.data >= now)
  const board = scores(db)
  const max = Math.max(1, ...board.map((x) => x.total))
  const table = tab === 2 ? 'csc' : 'plantoes'
  const rows =
    tab === 2
      ? [...db.csc].sort(byDate)
      : shifts.filter((x) => x.saturday === !!tab)
  const filters = { period, assignee, shiftStatus }
  const category = tab === 2 ? 'csc' : tab === 1 ? 'saturday' : 'sunday'
  const visible = rows.filter(
    (x) =>
      matchesScaleFilter(x, category, filters, db.ferias) && matches(x, query),
  )
  const visibleHolidays = holidays.filter((x) =>
    matchesScaleFilter(x, 'holiday', filters, db.ferias),
  )
  const missing = holidays.filter((x) => !x.pessoa).length
  const percent = holidays.length
    ? Math.round((100 * missing) / holidays.length)
    : 0
  const conflict = visible.some((x) =>
    matchesScaleFilter(x, category, { shiftStatus: 'conflict' }, db.ferias),
  )
  const person = (name) => <Person name={name} compact />
  return (
    <>
      <Metrics
        items={[
          [
            'Próximo plantão',
            next ? next.p1 || 'Definir' : 'Sem escala',
            next ? 'Domingo, ' + dateBR(next.data) : '—',
            CalendarClock,
          ],
          ['Próxima folga', off?.p1 || 'Sem folga', dateBR(off?.off), Sun],
          [
            'Próximo feriado',
            holiday?.nome || 'Sem próximos',
            holiday
              ? dateBR(holiday.data) + ' · ' + (holiday.pessoa || 'Definir')
              : '—',
            Flag,
          ],
          [
            'Feriados a definir',
            missing,
            <>
              <span className="ratio">
                de {holidays.length} feriados <b>{percent}%</b>
              </span>
              <span className="progress">
                <span style={{ width: percent + '%' }} />
              </span>
            </>,
            Hourglass,
          ],
        ]}
      />
      <div className="dashboard">
        <Panel
          title="Escala"
          icon={CalendarDays}
          styleName="scale"
          create={edit && (() => edit(table))}
        >
          <div className="tabs">
            {['Domingos', 'Sábados', 'CSC'].map((label, i) => (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => {
                  setTab(i)
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="scale-result" role="status">
            {visible.length} registro{visible.length !== 1 ? 's' : ''} na escala
            selecionada
          </p>
          {conflict && (
            <p role="alert">⚠ Conflito com férias nas linhas marcadas</p>
          )}
          <Table
            rows={visible}
            edit={edit && ((x) => edit(table, x))}
            cols={
              tab === 2
                ? ['Data', 'Plantonista']
                : tab
                  ? ['Sábado', 'Plantonista 1', 'Plantonista 2']
                  : ['Folga', 'Plantonista', 'Domingo']
            }
            render={(x) => {
              const assignment = (name) =>
                name || !edit ? (
                  person(name)
                ) : (
                  <button
                    className="assign"
                    onClick={(e) => {
                      e.stopPropagation()
                      edit('plantoes', x)
                    }}
                  >
                    <Plus size={12} />
                    Definir
                  </button>
                )
              const mark = (
                <>
                  {x.conflict && <AlertTriangle size={14} color="#ff9783" />}
                  {assignment(x.p1)}
                </>
              )
              return tab === 2
                ? [
                    dateBR(x.data),
                    <>
                      {matchesScaleFilter(
                        x,
                        'csc',
                        { shiftStatus: 'conflict' },
                        db.ferias,
                      ) && <AlertTriangle size={14} color="#ff9783" />}
                      {person(x.nome)}
                    </>,
                  ]
                : tab
                  ? [dateBR(x.data), mark, assignment(x.p2)]
                  : [
                      x.folga_manual ? (
                        <>
                          {dateBR(x.off)}
                          <small className="off-manual">Manual</small>
                        </>
                      ) : (
                        x.note || dateBR(x.off)
                      ),
                      mark,
                      dateBR(x.data),
                    ]
            }}
          />
        </Panel>
        <Panel
          title="Horário de Trabalho"
          icon={Clock3}
          styleName="hours"
          create={edit && (() => edit('colaboradores'))}
        >
          <Table
            cols={['Colaborador', 'Dias e jornada', 'Sáb. / Dom.']}
            rows={db.colaboradores}
            edit={edit && ((x) => edit('colaboradores', x))}
            render={(x) => [
              <Person name={x.nome} />,
              <WorkHours text={x.jornada} />,
              <WorkHours text={x.fim_semana} />,
            ]}
          />
        </Panel>
        <Panel
          title="Feriados do Ano"
          icon={Flag}
          styleName="holidays"
          create={edit && (() => edit('feriados'))}
        >
          <Table
            cols={['Data', 'Plantonista', 'Feriado']}
            rows={visibleHolidays}
            edit={edit && ((x) => edit('feriados', x))}
            render={(x) => [
              dateBR(x.data),
              !x.pessoa && edit ? (
                <button
                  className="assign"
                  onClick={(e) => {
                    e.stopPropagation()
                    edit('feriados', x)
                  }}
                >
                  <Plus size={12} />
                  Atribuir
                </button>
              ) : (
                <>
                  {matchesScaleFilter(
                    x,
                    'holiday',
                    { shiftStatus: 'conflict' },
                    db.ferias,
                  ) && <AlertTriangle size={14} color="#ff9783" />}
                  {person(x.pessoa)}
                </>
              ),
              x.nome,
            ]}
          />
        </Panel>
        <Panel
          title="Placar de justiça"
          icon={ChartNoAxesColumn}
          styleName="board"
        >
          <Table
            cols={[
              'Colaborador',
              'Domingos',
              'Sábados',
              'Feriados',
              'Total',
              'Distribuição',
            ]}
            rows={board}
            identify={(x) => x.nome}
            render={(x) => [
              <Person name={x.nome} />,
              x.sun,
              x.sat,
              x.hol,
              <b>{x.total}</b>,
              <div className="bar">
                <div style={{ width: (100 * x.total) / max + '%' }} />
              </div>,
            ]}
          />
        </Panel>
      </div>
    </>
  )
}
function Calendar({ db, now }) {
  const [month, setMonth] = useState(now.slice(0, 7))
  const [year, number] = month.split('-').map(Number)
  const first = month + '-01'
  const start = add(first, -day(first))
  const query = normalize(React.useContext(SearchContext))
  const entries = events(db).filter((e) => matches(e, query))
  const years = Array.from(
    new Set([
      2026,
      2027,
      year,
      year - 1,
      year + 1,
      ...entries.map((e) => Number(e[0].slice(0, 4))),
    ]),
  ).sort()
  const pick = (y, m) => setMonth(y + '-' + String(m).padStart(2, '0'))
  return (
    <Panel title="Calendário visual de plantões" icon={CalendarDays}>
      <div className="controls">
        <button
          aria-label="Mês anterior"
          onClick={() => setMonth(add(first, -1).slice(0, 7))}
        >
          <ChevronLeft size={18} />
        </button>
        <select
          aria-label="Mês"
          value={number}
          onChange={(e) => pick(year, e.target.value)}
        >
          {months.map((m, i) => (
            <option value={i + 1} key={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label="Ano"
          value={year}
          onChange={(e) => pick(e.target.value, number)}
        >
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <button
          aria-label="Próximo mês"
          onClick={() => setMonth(add(first, 32).slice(0, 7))}
        >
          <ChevronRight size={18} />
        </button>
        <button onClick={() => setMonth(now.slice(0, 7))}>Hoje</button>
        <div className="legend">
          {['Plantão', 'Folga', 'Sábado', 'Feriado'].map((v, i) => (
            <span key={v} className={'event e' + i}>
              {v}
            </span>
          ))}
        </div>
      </div>
      <div className="calendar">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((v) => (
          <b key={v}>{v}</b>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const date = add(start, i)
          return (
            <div
              className={
                date === now
                  ? 'current'
                  : date.startsWith(month)
                    ? ''
                    : 'outside'
              }
              key={date}
            >
              <strong>{Number(date.slice(-2))}</strong>
              {entries
                .filter((e) => e[0] === date)
                .map(([, type, text], j) => (
                  <span key={j} className={'event e' + type}>
                    {text}
                  </span>
                ))}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
export function View({
  page,
  db,
  now,
  edit,
  profile,
  period,
  assignee,
  shiftStatus,
}) {
  function list(table, title, icon, columns, keys, styleName = '') {
    const rows = [...db[table]]
    if (['ferias', 'folgas'].includes(table))
      rows.sort((a, b) =>
        (a.data || a.inicio).localeCompare(b.data || b.inicio),
      )
    return (
      <Panel
        title={title}
        icon={icon}
        styleName={styleName}
        create={edit && (() => edit(table))}
      >
        <Table
          cols={columns}
          rows={rows}
          edit={edit && ((x) => edit(table, x))}
          render={(x) =>
            keys.map((k) =>
              ['data', 'inicio', 'fim', 'vencimento'].includes(k)
                ? dateBR(x[k])
                : x[k],
            )
          }
        />
      </Panel>
    )
  }
  switch (page) {
    case 0:
      return <Dashboard {...{ db, edit, now, period, assignee, shiftStatus }} />
    case 1:
      return <Calendar {...{ db, now }} />
    case 2:
      return (
        <>
          {list(
            'rodizios',
            'Rodízio semanal',
            ArrowLeftRight,
            [
              'Semana',
              'Telegram',
              'Cargo / Portabilidade',
              'Telegram',
              'Cargo / Redmine',
            ],
            ['semana', 'telegram1', 'portabilidade', 'telegram2', 'redmine'],
            'rotation',
          )}
          {list(
            'funcoes',
            'Funções',
            ClipboardList,
            ['Função', 'Descrição'],
            ['nome', 'descricao'],
            'functions',
          )}
        </>
      )
    case 3:
      return (
        <>
          {list(
            'ferias',
            'Férias da equipe',
            TreePalm,
            [
              'Colaborador',
              'Período',
              'Data de início',
              'Data de fim',
              'Vencimento',
              'Tarefa',
            ],
            ['pessoa', 'periodo', 'inicio', 'fim', 'vencimento', 'tarefa'],
            'vacation',
          )}
          <section className="rules">
            <h2>Regras para solicitar as férias</h2>
            <ol>
              <li>Inicie as férias de segunda a quinta-feira.</li>
              <li>O início deve ocorrer até a data de vencimento.</li>
              <li>
                Escolha um período sem sobreposição com férias já cadastradas.
              </li>
            </ol>
          </section>
        </>
      )
    case 4:
      return (
        <>
          <Metrics
            items={['Total de folgas', ...types, 'Dia Inteiro'].map(
              (label, i) => [
                label,
                db.folgas.filter(
                  (x) => !i || x.tipo === label || x.periodo === label,
                ).length,
              ],
            )}
          />
          {list(
            'folgas',
            'Registro de folgas',
            Coffee,
            ['Data', 'Colaborador', 'Tipo de folga', 'Período', 'Observações'],
            ['data', 'pessoa', 'tipo', 'periodo', 'observacoes'],
          )}
        </>
      )
    case 5:
      return (
        <Panel title="Escala anterior · 2024 / 2025" icon={History}>
          <Table
            rows={db.historico}
            cols={[
              'Sábado',
              'P1',
              'P2',
              'Domingo',
              'Plantonista',
              'Folga',
              'Feriado',
              'Responsável',
              'Nome',
            ]}
            render={(x) => [
              dateBR(x.sabado),
              x.p1,
              x.p2,
              dateBR(x.domingo),
              x.pessoa,
              x.folga,
              x.feriado,
              x.responsavel,
              x.nome,
            ]}
          />
        </Panel>
      )
    case 6:
      return (
        <Panel title="Usuários" icon={UserRound} create={() => edit('perfis')}>
          <Table
            rows={db.perfis}
            cols={['Nome', 'Usuário ou e-mail', 'Perfil', 'Situação', '']}
            render={(x) => [
              x.nome,
              x.usuario || x.email,
              x.papel,
              x.ativo ? 'Ativo' : 'Desativado',
              x.id === profile.id ? (
                'Você'
              ) : (
                <button onClick={() => edit('perfis', x)}>Editar</button>
              ),
            ]}
          />
        </Panel>
      )
    case 7:
      return (
        <Panel title="Últimas 100 alterações" icon={History}>
          <Table
            rows={db.auditoria}
            cols={['Quando', 'Autor', 'Tabela', 'Ação', 'Alterações']}
            render={(x) => [
              new Date(x.instante).toLocaleString('pt-BR'),
              x.email,
              x.tabela,
              { INSERT: 'Inclusão', UPDATE: 'Edição', DELETE: 'Exclusão' }[
                x.operacao
              ],
              <details>
                <summary>Ver detalhes</summary>
                <pre>
                  {JSON.stringify(
                    { antes: x.antes, depois: x.depois },
                    (k, v) => (k === 'foto' && v ? 'Foto cadastrada' : v),
                    2,
                  )}
                </pre>
              </details>,
            ]}
          />
        </Panel>
      )
  }
}
