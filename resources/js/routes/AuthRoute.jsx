import { Navigate, Outlet } from 'react-router-dom'
import { useSelector } from 'react-redux'
import CodexSetupWidget from '../components/codex/CodexSetupWidget'

function AuthRoute() {
  const isAuth = useSelector((state) => state.auth.isAuth)
  const checking = useSelector((state) => state.auth.checking)

  if (checking) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink text-white">
        <div className="rounded-lg border border-white/10 bg-panel p-5 text-sm text-slate-300">
          Checking session...
        </div>
      </main>
    )
  }

  if (!isAuth) {
    return <Navigate to="/login" replace />
  }

  return (
    <>
      <Outlet />
      <CodexSetupWidget />
    </>
  )
}

export default AuthRoute
