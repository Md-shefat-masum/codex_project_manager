import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Folder,
  GitBranch,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Save,
  Terminal,
  TimerReset,
  X,
} from 'lucide-react'
import {
  fetchProjectResync,
  fetchProjects,
  runProjectResync,
  toggleProjectResync,
  updateProjectConnection,
} from '../features/projects/projectsSlice'

const statusStyles = {
  Idle: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
  Offline: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  Queued: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  Review: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  Running: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  'Needs Attention': 'border-amber-400/30 bg-amber-400/10 text-amber-300',
}

function isValidSshUrl(value) {
  return /^git@[\w.-]+:[\w./-]+\.git$/.test(value.trim())
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function formatCountdown(seconds) {
  if (seconds === null || seconds === undefined) return '--:--'

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
}

function ProjectOverviewPage() {
  const { project } = useOutletContext()
  const dispatch = useDispatch()
  const [isEditingConnection, setIsEditingConnection] = useState(false)
  const [savingConnection, setSavingConnection] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [resyncRunning, setResyncRunning] = useState(false)
  const [resyncToggling, setResyncToggling] = useState(false)
  const [clock, setClock] = useState(() => Date.now())
  const [lastAutoCheckAt, setLastAutoCheckAt] = useState(null)
  const [connectionForm, setConnectionForm] = useState({
    githubSshUrl: project.githubSshUrl || '',
    gitUserName: project.gitUserName || '',
    gitUserEmail: project.gitUserEmail || '',
  })

  const resync = project.resync
  const nextCheckSeconds = useMemo(() => {
    if (!resync?.enabled || !resync?.next_check_at) return null

    return Math.max(0, Math.ceil((new Date(resync.next_check_at).getTime() - clock) / 1000))
  }, [clock, resync?.enabled, resync?.next_check_at])

  const taskCounts = useMemo(() => {
    const queued = project.tasks.filter((task) => task.status === 'Queued').length
    const running = project.tasks.filter((task) => task.status === 'Running').length
    const completed = project.tasks.filter((task) => task.status === 'Completed').length
    const failed = project.tasks.filter((task) => task.status === 'Failed').length
    const total = project.tasks.length
    const progress = total > 0 ? Math.round((completed / total) * 100) : 0

    return { completed, failed, progress, queued, running, total }
  }, [project.tasks])

  const currentTask = useMemo(
    () =>
      project.tasks.find((task) => task.status === 'Running') ||
      project.tasks.find((task) => task.status === 'Queued') ||
      project.tasks[0],
    [project.tasks],
  )

  const latestTasks = project.tasks.slice(0, 5)
  const connectionValid =
    isValidSshUrl(connectionForm.githubSshUrl) &&
    connectionForm.gitUserName.trim().length > 0 &&
    isValidEmail(connectionForm.gitUserEmail)

  useEffect(() => {
    dispatch(fetchProjectResync({ project }))
  }, [dispatch, project.id])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)

    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (
      !resync?.enabled ||
      !resync?.next_check_at ||
      nextCheckSeconds !== 0 ||
      lastAutoCheckAt === resync.next_check_at
    ) {
      return
    }

    setLastAutoCheckAt(resync.next_check_at)
    dispatch(runProjectResync({ project })).then(() => dispatch(fetchProjects()))
  }, [dispatch, lastAutoCheckAt, nextCheckSeconds, project, resync?.enabled, resync?.next_check_at])

  const openConnectionEditor = () => {
    setConnectionForm({
      githubSshUrl: project.githubSshUrl || '',
      gitUserName: project.gitUserName || '',
      gitUserEmail: project.gitUserEmail || '',
    })
    setConnectionError('')
    setIsEditingConnection(true)
  }

  const handleRunResync = async () => {
    setResyncRunning(true)
    try {
      await dispatch(runProjectResync({ project })).unwrap()
      await dispatch(fetchProjects()).unwrap()
    } finally {
      setResyncRunning(false)
    }
  }

  const handleToggleResync = async () => {
    setResyncToggling(true)
    try {
      await dispatch(
        toggleProjectResync({
          project,
          enabled: !resync?.enabled,
        }),
      ).unwrap()
    } finally {
      setResyncToggling(false)
    }
  }

  const saveConnection = async (event) => {
    event.preventDefault()
    if (!connectionValid || savingConnection) return

    setSavingConnection(true)
    setConnectionError('')

    try {
      await dispatch(
        updateProjectConnection({
          project,
          form: {
            githubSshUrl: connectionForm.githubSshUrl.trim(),
            gitUserName: connectionForm.gitUserName.trim(),
            gitUserEmail: connectionForm.gitUserEmail.trim(),
          },
        }),
      ).unwrap()
      setIsEditingConnection(false)
    } catch (error) {
      setConnectionError(error?.message || 'Unable to update project connection.')
    } finally {
      setSavingConnection(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-agent">{project.projectUid}</span>
              <span
                className={`rounded-full border px-2.5 py-1 text-xs ${
                  statusStyles[project.status] || statusStyles.Idle
                }`}
              >
                {project.status}
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-semibold leading-tight sm:text-3xl">
              {project.name}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
              {project.description}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-[520px]">
            {[
              ['Tasks', taskCounts.total],
              ['Queued', taskCounts.queued],
              ['Running', taskCounts.running],
              ['Done', taskCounts.completed],
            ].map(([label, value]) => (
              <div className="rounded-lg border border-white/10 bg-white/[0.035] p-3" key={label}>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-2 text-lg font-semibold">{String(value).padStart(2, '0')}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-agent transition-all"
            style={{ width: `${taskCounts.progress}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-500">
          <span>{currentTask?.title || 'No active task'}</span>
          <span>{taskCounts.progress}%</span>
        </div>
      </section>

      <section className="rounded-lg border border-white/10 bg-panel p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-agent/30 bg-agent/10 text-agent">
              <TimerReset className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">Resync</h3>
                <span
                  className={`rounded-full border px-2.5 py-1 text-xs ${
                    resync?.enabled
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                      : 'border-slate-400/20 bg-slate-400/10 text-slate-300'
                  }`}
                >
                  {resync?.enabled ? 'Active' : 'Paused'}
                </span>
                {resync?.pending_tasks > 0 && (
                  <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-200">
                    {resync.pending_tasks} queued
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-sm text-slate-400">
                {resync?.message || 'Project checks are ready.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 font-mono text-xs text-slate-300">
              <Clock3 className="h-4 w-4 text-slate-500" />
              {resync?.enabled ? formatCountdown(nextCheckSeconds) : 'paused'}
            </span>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={resyncRunning}
              onClick={handleRunResync}
              type="button"
            >
              {resyncRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Check now
            </button>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              disabled={resyncToggling}
              onClick={handleToggleResync}
              type="button"
            >
              {resyncToggling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
              {resync?.enabled ? 'Pause' : 'Resume'}
            </button>
          </div>
        </div>
      </section>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="font-semibold">Project Connection</h3>
              {!isEditingConnection && (
                <button
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-agent/40 hover:text-white"
                  onClick={openConnectionEditor}
                  type="button"
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </button>
              )}
            </div>

            {isEditingConnection && (
              <form className="mt-4 rounded-lg border border-agent/30 bg-agent/10 p-4" onSubmit={saveConnection}>
                <div className="grid gap-4 lg:grid-cols-2">
                  <label className="block lg:col-span-2">
                    <span className="mb-2 block text-sm text-slate-300">GitHub SSH URL</span>
                    <input
                      className="h-11 w-full rounded-lg border border-line bg-black/25 px-3 font-mono text-sm outline-none focus:border-agent"
                      onChange={(event) => {
                        setConnectionForm((current) => ({ ...current, githubSshUrl: event.target.value }))
                        setConnectionError('')
                      }}
                      value={connectionForm.githubSshUrl}
                    />
                    {!isValidSshUrl(connectionForm.githubSshUrl) && (
                      <span className="mt-2 block text-xs text-amber-300">
                        Use SSH format: git@github.com:owner/repository.git
                      </span>
                    )}
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Git user name</span>
                    <input
                      className="h-11 w-full rounded-lg border border-line bg-black/25 px-3 text-sm outline-none focus:border-agent"
                      onChange={(event) => {
                        setConnectionForm((current) => ({ ...current, gitUserName: event.target.value }))
                        setConnectionError('')
                      }}
                      value={connectionForm.gitUserName}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Git user email</span>
                    <input
                      className="h-11 w-full rounded-lg border border-line bg-black/25 px-3 text-sm outline-none focus:border-agent"
                      onChange={(event) => {
                        setConnectionForm((current) => ({ ...current, gitUserEmail: event.target.value }))
                        setConnectionError('')
                      }}
                      type="email"
                      value={connectionForm.gitUserEmail}
                    />
                    {!isValidEmail(connectionForm.gitUserEmail) && (
                      <span className="mt-2 block text-xs text-amber-300">
                        Use a valid Git email address.
                      </span>
                    )}
                  </label>
                </div>

                {connectionError && (
                  <div className="mt-4 flex gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm leading-6 text-rose-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    {connectionError}
                  </div>
                )}

                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <button
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={savingConnection}
                    onClick={() => {
                      setIsEditingConnection(false)
                      setConnectionError('')
                    }}
                    type="button"
                  >
                    <X className="h-4 w-4" />
                    Cancel
                  </button>
                  <button
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!connectionValid || savingConnection}
                    type="submit"
                  >
                    {savingConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {savingConnection ? 'Saving' : 'Save Connection'}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
              {[
                ['GitHub SSH URL', project.githubSshUrl, 'repo'],
                ['Project directory', project.directoryPath, 'directory'],
                ['Base branch', project.branch, 'branch'],
                ['Agent branch', project.agentBranch || project.branch || 'Not set', 'branch'],
                ['Git identity', `${project.gitUserName || 'Not configured'} <${project.gitUserEmail || 'no-email'}>`, 'identity'],
                ['tmux session', project.tmuxSession, 'tmux'],
              ].map(([label, value, type]) => (
                <div className="rounded-lg border border-white/10 bg-white/[0.035] p-3" key={label}>
                  <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
                    {type === 'repo' && <GitBranch className="h-3.5 w-3.5" />}
                    {type === 'directory' && <Folder className="h-3.5 w-3.5" />}
                    {type === 'branch' && <GitBranch className="h-3.5 w-3.5" />}
                    {type === 'identity' && <Radio className="h-3.5 w-3.5" />}
                    {type === 'tmux' && <Terminal className="h-3.5 w-3.5" />}
                    {label}
                  </div>
                  <p className="break-all font-mono text-xs leading-5 text-slate-200">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="font-semibold">Latest Tasks</h3>
              <div className="flex gap-2">
                <Link
                  className="inline-flex h-9 items-center justify-center rounded-lg border border-white/10 px-3 text-sm text-slate-300"
                  to="tasks"
                >
                  All tasks
                </Link>
                <Link
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold text-white"
                  to="new-task"
                >
                  <Plus className="h-4 w-4" />
                  New Task
                </Link>
              </div>
            </div>
            <div className="grid min-w-0 gap-2">
              {latestTasks.map((task) => (
                <article
                  className="flex w-full min-w-0 max-w-full flex-col gap-2 rounded-lg border border-white/10 bg-white/[0.035] p-3 sm:flex-row sm:items-center sm:justify-between"
                  key={task.id}
                >
                  <div className="min-w-0">
                    <h4 className="truncate font-medium">
                      {task.sequence ? `${task.sequence}. ` : ''}
                      {task.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-500">{task.createdAt}</p>
                  </div>
                  <span className="w-fit shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-300">
                    {task.status}
                  </span>
                </article>
              ))}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <section className="rounded-lg border border-white/10 bg-panel p-4">
            <div className="mb-3 flex items-center gap-2">
              <Terminal className="h-5 w-5 text-agent" />
              <h3 className="font-semibold">Terminal</h3>
            </div>
            <div className="max-h-44 overflow-auto rounded-lg bg-black p-3 font-mono text-xs leading-6 text-emerald-200">
              {project.terminalLines.slice(-5).map((line, index) => (
                <div key={`${line}-${index}`}>{line}</div>
              ))}
            </div>
            <Link
              className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-lg border border-white/10 text-sm text-slate-300"
              to="terminal"
            >
              Open terminal
            </Link>
          </section>

          <section className="rounded-lg border border-white/10 bg-panel p-4">
            <div className="mb-3 flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-agent" />
              <h3 className="font-semibold">SSH deploy key</h3>
            </div>
            <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/30 p-3 font-mono text-xs leading-6 text-emerald-200">
              {project.sshPublicKey}
            </pre>
          </section>

          <section className="rounded-lg border border-white/10 bg-panel p-4">
            <div className="mb-3 flex items-center gap-2">
              <Activity className="h-5 w-5 text-agent" />
              <h3 className="font-semibold">Recent Activity</h3>
            </div>
            <div className="space-y-3">
              {project.activityLogs.slice(0, 4).map((log, index) => (
                <div className="flex gap-3 text-sm leading-6" key={`${log}-${index}`}>
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-agent" />
                  <span className="min-w-0 break-words text-slate-300">{log}</span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

export default ProjectOverviewPage
