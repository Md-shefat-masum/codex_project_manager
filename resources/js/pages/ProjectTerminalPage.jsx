import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useOutletContext } from 'react-router-dom'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Copy,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  commitProjectGitChanges,
  clearProjectTerminal,
  clearProjectTmuxLogs,
  fetchProjectGitStatus,
  fetchProjectTmuxLogs,
  refreshProjectTerminal,
  runProjectCommand,
} from '../features/projects/projectsSlice'

function ProjectTerminalPage() {
  const { project } = useOutletContext()
  const dispatch = useDispatch()
  const [command, setCommand] = useState('npm run build')
  const [copied, setCopied] = useState(false)
  const [running, setRunning] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [commitMessage, setCommitMessage] = useState('')
  const [committing, setCommitting] = useState(false)
  const [refreshingGit, setRefreshingGit] = useState(false)
  const [tmuxExpanded, setTmuxExpanded] = useState(false)
  const [tmuxLoaded, setTmuxLoaded] = useState(false)
  const [refreshingLogs, setRefreshingLogs] = useState(false)
  const [clearingTmuxLogs, setClearingTmuxLogs] = useState(false)
  const commandExamples = ['git status --short', 'npm run build', 'php artisan test']
  const gitStatus = project.gitStatus || {}
  const dirtyFiles = gitStatus.dirtyFiles || 0

  useEffect(() => {
    dispatch(refreshProjectTerminal({ project }))
    dispatch(fetchProjectGitStatus({ project }))
  }, [dispatch, project.id])

  const submitCommand = async (event) => {
    event.preventDefault()
    if (!command.trim()) return

    setRunning(true)
    try {
      await dispatch(runProjectCommand({ command, project })).unwrap()
      dispatch(fetchProjectGitStatus({ project }))
      setCommand('')
    } finally {
      setRunning(false)
    }
  }

  const copyOutput = async () => {
    await navigator.clipboard.writeText(project.terminalLines.join('\n'))
    setCopied(true)
  }

  const clearOutput = async () => {
    setClearing(true)
    try {
      await dispatch(clearProjectTerminal({ project })).unwrap()
      setCopied(false)
    } finally {
      setClearing(false)
    }
  }

  const refreshLogs = async () => {
    setRefreshingLogs(true)
    try {
      await dispatch(fetchProjectTmuxLogs({ project })).unwrap()
      setTmuxLoaded(true)
    } finally {
      setRefreshingLogs(false)
    }
  }

  const refreshGitStatus = async () => {
    setRefreshingGit(true)
    try {
      await dispatch(fetchProjectGitStatus({ project })).unwrap()
    } finally {
      setRefreshingGit(false)
    }
  }

  const submitCommit = async (event) => {
    event.preventDefault()
    if (!commitMessage.trim() || dirtyFiles < 1) return

    setCommitting(true)
    try {
      await dispatch(commitProjectGitChanges({ message: commitMessage.trim(), project })).unwrap()
      setCommitMessage('')
    } finally {
      setCommitting(false)
    }
  }

  const toggleTmuxLogs = async () => {
    const nextExpanded = !tmuxExpanded
    setTmuxExpanded(nextExpanded)
    if (nextExpanded && !tmuxLoaded) {
      await refreshLogs()
    }
  }

  const clearTmuxLogs = async () => {
    setClearingTmuxLogs(true)
    try {
      await dispatch(clearProjectTmuxLogs({ project })).unwrap()
      setTmuxLoaded(true)
    } finally {
      setClearingTmuxLogs(false)
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="min-w-0 rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-agent" />
            <div>
              <h2 className="font-semibold">Project Terminal</h2>
              <p className="text-xs text-slate-500">
                Commands run inside this backend project directory
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300"
              onClick={copyOutput}
              type="button"
            >
              <Copy className="h-4 w-4" />
              {copied ? 'Copied' : 'Copy output'}
            </button>
            <button
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-rose-400/30 px-3 text-sm text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={clearing}
              onClick={clearOutput}
              type="button"
            >
              {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {clearing ? 'Clearing' : 'Clear output'}
            </button>
          </div>
        </div>
        <div className="max-h-[520px] max-w-full overflow-auto rounded-lg border border-white/10 bg-black p-4 font-mono text-xs leading-6 text-emerald-200 shadow-inner shadow-black/40">
          {project.terminalLines.map((line, index) => (
            <div className="w-max min-w-full whitespace-pre" key={`${line}-${index}`}>
              {line}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {commandExamples.map((example) => (
            <button
              className="rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-xs text-slate-400 transition hover:border-agent/40 hover:text-white"
              key={example}
              onClick={() => setCommand(example)}
              type="button"
            >
              {example}
            </button>
          ))}
        </div>
        <div className="mt-3 max-w-full overflow-hidden rounded-lg border border-amber-400/20 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
          <div className="grid min-w-0 gap-2 sm:grid-cols-[auto_1fr]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p>Manual commands execute in this project directory.</p>
              <div className="mt-1 max-w-full overflow-x-auto rounded-md bg-black/20 px-2 py-1 font-mono text-xs text-amber-50">
                <span className="whitespace-nowrap">{project.directoryPath}</span>
              </div>
              <p className="mt-1 text-xs text-amber-100/80">
                Be careful with destructive commands.
              </p>
            </div>
          </div>
        </div>
        <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={submitCommand}>
          <input
            className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-black/20 px-3 font-mono text-sm outline-none focus:border-agent"
            onChange={(event) => setCommand(event.target.value)}
            placeholder="Run command manually"
            value={command}
          />
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            disabled={running || !command.trim()}
            type="submit"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? 'Running' : 'Run'}
          </button>
        </form>
      </div>

      <div className="grid min-w-0 gap-4">
        <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <GitBranch className="h-5 w-5 shrink-0 text-agent" />
              <div className="min-w-0">
                <h2 className="font-semibold">Git Status</h2>
                <p className="truncate text-xs text-slate-500">
                  {gitStatus.remote || project.githubSshUrl || 'Repository status'}
                </p>
              </div>
            </div>
            <button
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-agent/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-70"
              disabled={refreshingGit}
              onClick={refreshGitStatus}
              type="button"
            >
              <RefreshCw className={`h-4 w-4 ${refreshingGit ? 'animate-spin text-agent' : ''}`} />
              <span className="hidden sm:inline">{refreshingGit ? 'Refreshing' : 'Refresh'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-sm">
            {[
              ['Branch', gitStatus.branch || project.baseBranch || 'Not checked'],
              ['Dirty files', String(dirtyFiles).padStart(2, '0')],
              ['Ahead / Behind', `${gitStatus.ahead || 0} / ${gitStatus.behind || 0}`],
              ['Commits', String(gitStatus.commitCount ?? 0).padStart(2, '0')],
            ].map(([label, value]) => (
              <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.035] p-3" key={label}>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 truncate font-mono text-slate-100">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.035] p-3">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <CheckCircle2 className={`h-4 w-4 ${dirtyFiles > 0 ? 'text-amber-300' : 'text-emerald-300'}`} />
              {dirtyFiles > 0 ? `${dirtyFiles} file changes waiting` : 'Working tree clean'}
            </p>
            <p className="mt-1 truncate text-xs text-slate-500">
              Last commit: {gitStatus.lastCommit || 'No commit found yet'}
            </p>
            {gitStatus.lastCheckedAt && (
              <p className="mt-1 text-xs text-slate-600">Checked: {gitStatus.lastCheckedAt}</p>
            )}
          </div>

          {project.gitStatusError && (
            <div className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 p-3 text-xs leading-5 text-rose-100">
              {project.gitStatusError}
            </div>
          )}

          <form className="mt-3 grid gap-2" onSubmit={submitCommit}>
            <input
              className="h-10 min-w-0 rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-agent"
              onChange={(event) => setCommitMessage(event.target.value)}
              placeholder="Commit message"
              value={commitMessage}
            />
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              disabled={committing || dirtyFiles < 1 || !commitMessage.trim()}
              type="submit"
            >
              {committing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GitCommitHorizontal className="h-4 w-4" />
              )}
              {committing ? 'Committing' : 'Commit changes'}
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <button
              className="inline-flex min-w-0 items-center gap-2 text-left"
              onClick={toggleTmuxLogs}
              type="button"
            >
              {tmuxExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-agent" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-agent" />
              )}
              <div className="min-w-0">
                <h2 className="font-semibold">tmux Logs</h2>
                <p className="text-xs text-slate-500">
                  {tmuxExpanded ? 'Latest task runner activity' : 'Collapsed. Expand to load logs.'}
                </p>
              </div>
            </button>
            {tmuxExpanded && (
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-agent/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={refreshingLogs}
                  onClick={refreshLogs}
                  type="button"
                >
                  <RefreshCw className={`h-4 w-4 ${refreshingLogs ? 'animate-spin text-agent' : ''}`} />
                  <span className="hidden sm:inline">{refreshingLogs ? 'Refreshing' : 'Refresh'}</span>
                </button>
                <button
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-400/30 px-3 text-sm text-rose-200 transition hover:border-rose-300/60 hover:text-rose-100 disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={clearingTmuxLogs}
                  onClick={clearTmuxLogs}
                  type="button"
                >
                  {clearingTmuxLogs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  <span className="hidden sm:inline">{clearingTmuxLogs ? 'Clearing' : 'Clear'}</span>
                </button>
              </div>
            )}
          </div>

          {tmuxExpanded && (
            <>
              <div className="mt-4">
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  {refreshingLogs ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-agent" />
                  ) : (
                    <Clock3 className="h-3.5 w-3.5" />
                  )}
                  {refreshingLogs ? 'Refreshing latest tmux activity...' : `Last refresh: ${project.lastLogRefresh}`}
                </p>
                {refreshingLogs && (
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-1/2 animate-pulse rounded-full bg-agent" />
                  </div>
                )}
              </div>
              <div className={`mt-3 space-y-3 transition ${refreshingLogs ? 'opacity-60' : 'opacity-100'}`}>
                {project.activityLogs.length > 0 ? (
                  project.activityLogs.map((log, index) => (
                    <div
                      className="rounded-lg border border-white/10 bg-white/[0.035] p-3 text-sm leading-6 text-slate-300"
                      key={`${log}-${index}`}
                    >
                      {log}
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-white/10 p-4 text-sm text-slate-500">
                    No tmux activity loaded yet.
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default ProjectTerminalPage
