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
