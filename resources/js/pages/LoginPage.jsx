import { useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Command,
  LockKeyhole,
  Mail,
  Network,
  Sparkles,
} from 'lucide-react'
import { clearAuthError, loginUser } from '../features/auth/authSlice'

const signals = [
  'Live project orchestration',
  'Agent task queue',
  'Reasoning level control',
]

function LoginPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { checking, error, isAuth, loading } = useSelector((state) => state.auth)
  const [email, setEmail] = useState('sifat@gmail.com')
  const [password, setPassword] = useState('@#12345678')

  const handleSubmit = async (event) => {
    event.preventDefault()
    const result = await dispatch(loginUser({ email, password }))

    if (loginUser.fulfilled.match(result)) {
      navigate('/dashboard')
    }
  }

  if (!checking && isAuth) {
    return <Navigate to="/dashboard" replace />
  }

  return (
    <main className="min-h-screen overflow-hidden bg-ink text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(124,140,255,0.22),transparent_30%),radial-gradient(circle_at_82%_8%,rgba(34,197,94,0.13),transparent_24%),linear-gradient(135deg,#080A0F_0%,#111827_48%,#080A0F_100%)]" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-agent/70 to-transparent" />

      <section className="relative mx-auto grid min-h-screen w-full max-w-7xl items-center gap-10 px-5 py-10 md:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <div className="max-w-2xl">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-slate-300">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.9)]" />
            Agent workspace console
          </div>

          <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-normal text-white md:text-6xl">
            Control your Codex agents from one command center.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-slate-300 md:text-lg">
            Monitor project runs, approvals, model choices, branches, and task
            state from a focused automation dashboard.
          </p>

          <div className="mt-8 grid max-w-xl gap-3 sm:grid-cols-3">
            {signals.map((signal) => (
              <div
                className="rounded-lg border border-white/10 bg-white/[0.04] p-4"
                key={signal}
              >
                <CheckCircle2 className="mb-3 h-5 w-5 text-emerald-300" />
                <p className="text-sm leading-5 text-slate-300">{signal}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="rounded-lg border border-white/10 bg-panel/85 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl">
            <div className="mb-7 flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-400">Secure access</p>
                <h2 className="mt-1 text-2xl font-semibold text-white">
                  Sign in to AgentOS
                </h2>
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-lg border border-agent/30 bg-agent/15">
                <Bot className="h-6 w-6 text-agent" />
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit}>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">
                  Email address
                </span>
                <span className="flex items-center gap-3 rounded-lg border border-line bg-black/20 px-3 focus-within:border-agent">
                  <Mail className="h-5 w-5 text-slate-500" />
                  <input
                    className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    onChange={(event) => {
                      dispatch(clearAuthError())
                      setEmail(event.target.value)
                    }}
                    placeholder="sifat@gmail.com"
                    type="email"
                    value={email}
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-300">
                  Password
                </span>
                <span className="flex items-center gap-3 rounded-lg border border-line bg-black/20 px-3 focus-within:border-agent">
                  <LockKeyhole className="h-5 w-5 text-slate-500" />
                  <input
                    className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    onChange={(event) => {
                      dispatch(clearAuthError())
                      setPassword(event.target.value)
                    }}
                    placeholder="Enter password"
                    type="password"
                    value={password}
                  />
                </span>
              </label>

              {error && (
                <div className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">
                  {error}
                </div>
              )}

              <button
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white transition hover:bg-[#6575F5] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading || checking}
                type="submit"
              >
                {loading ? 'Signing in...' : 'Enter workspace'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/10 pt-5 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Command className="h-3.5 w-3.5" />
                Queue
              </span>
              <span className="flex items-center gap-1.5">
                <Network className="h-3.5 w-3.5" />
                Runners
              </span>
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Models
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}

export default LoginPage
