import { useEffect, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import FormPage from './FormPage'
import Sidebar, { type Page } from './layouts/Sidebar'
import { supabase } from './lib/supabase'
import './App.css'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [page, setPage] = useState<Page>('home')

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setCheckingSession(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setErrorMessage('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) setErrorMessage(error.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo iniciar sesión.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLogout() {
    setErrorMessage('')

    try {
      const { error } = await supabase.auth.signOut()
      if (error) setErrorMessage(error.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo cerrar sesión.',
      )
    }
  }

  if (checkingSession) {
    return (
      <main className="auth-shell" aria-live="polite">
        <p className="session-message">Verificando tu sesión...</p>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <section className="auth-card" aria-labelledby="login-title">
          <div className="brand-mark" aria-hidden="true">
            O
          </div>
          <p className="eyebrow">Acceso seguro</p>
          <h1 id="login-title">Bienvenido</h1>
          <p className="intro">Inicia sesión para continuar.</p>

          <form className="login-form" onSubmit={handleLogin}>
            <label htmlFor="email">Correo electrónico</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nombre@ejemplo.com"
              required
            />

            <label htmlFor="password">Contraseña</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Tu contraseña"
              required
            />

            {errorMessage && (
              <p className="form-error" role="alert">
                {errorMessage}
              </p>
            )}

            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>

          <p className="auth-footnote">
            Usa una cuenta creada en Authentication en tu proyecto de Supabase.
          </p>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} onNavigate={setPage} />

      <div className="app-content">
        <header className="app-header">
          <span className="header-title">{page === 'home' ? 'Inicio' : 'Formulario'}</span>
          <div className="account-controls">
            <span className="account-email">{user.email}</span>
            <button className="secondary-button" type="button" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        </header>

        <main className="page-content">
          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}
          {page === 'home' ? (
            <section className="welcome-panel">
              <p className="eyebrow">Sesión protegida</p>
              <h1>¡Hola!</h1>
              <p className="panel-description">Has iniciado sesión correctamente.</p>
            </section>
          ) : (
            <FormPage />
          )}
        </main>
      </div>
    </div>
  )
}

export default App
