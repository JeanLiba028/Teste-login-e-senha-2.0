import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { client, local, demoUser } from './backend'
import { Auth } from './auth/forms'
import { Workspace } from './Workspace'
import './styles.css'
import './controls.css'

const authLinkType = new URLSearchParams(location.hash.slice(1)).get('type')
const recovery = authLinkType === 'recovery' || authLinkType === 'invite'

function App() {
  const [user, setUser] = useState(local ? demoUser : client ? undefined : null)
  const [reset, setReset] = useState(recovery)
  const [passwordChanged, setPasswordChanged] = useState(false)

  useEffect(() => {
    if (!client) return

    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setReset(true)
      if (event === 'SIGNED_IN') setPasswordChanged(false)
      if (!session) setReset(false)
      setUser(session?.user || null)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  if (user === undefined) return <main className="login">Carregando…</main>

  const passwordSaved = () => setPasswordChanged(true)

  if (!user || reset) {
    return (
      <Auth
        key={reset ? 'recuperar' : 'login'}
        reset={reset && !!user}
        onDone={passwordSaved}
        initialNotice={
          !reset && passwordChanged
            ? 'Senha atualizada. Entre com a nova senha.'
            : ''
        }
      />
    )
  }

  return (
    <Workspace key={user.id} user={user} onPasswordChanged={passwordSaved} />
  )
}

createRoot(document.getElementById('root')).render(
  window.self === window.top ? (
    <App />
  ) : (
    <main className="login">
      Abra o Gestão N2 em uma aba própria para entrar.
    </main>
  ),
)
