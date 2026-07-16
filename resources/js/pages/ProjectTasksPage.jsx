import { useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import {
  AlertTriangle,
  ChevronDown,
  CheckCircle2,
  Clock3,
  FileText,
  FolderOpen,
  Hash,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  SearchCheck,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  deleteProjectTask,
  fetchProjectTaskDetail,
  fetchProjects,
  runProjectTask,
} from '../features/projects/projectsSlice'

const taskTone = {
  Completed: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  Failed: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  'Needs Approval': 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  Queued: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  Running: 'border-agent/30 bg-agent/10 text-agent',
}

function renderTaskMarkdown(markdown) {
  if (!markdown?.trim()) return null

  return markdown.split('\n').map((line, index) => {
    if (line.startsWith('# ')) {
      return (
        <h3 className="mb-3 mt-1 text-lg font-semibold text-white" key={index}>
          {line.replace(/^# /, '')}
        </h3>
      )
    }

    if (line.startsWith('## ')) {
      return (
        <h4 className="mb-2 mt-4 text-sm font-semibold text-agent" key={index}>
          {line.replace(/^## /, '')}
        </h4>
      )
    }

    if (line.startsWith('### ')) {
      return (
        <h5 className="mb-1 mt-3 text-sm font-semibold text-slate-100" key={index}>
          {line.replace(/^### /, '')}
        </h5>
      )
    }

    if (line.startsWith('- ')) {
      return (
        <div className="ml-1 flex gap-2 py-1 text-slate-300" key={index}>
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-agent" />
          <span>{line.replace(/^- /, '')}</span>
        </div>
      )
    }

    if (line.trim() === '---') {
      return <div className="my-4 border-t border-white/10" key={index} />
    }

    if (!line.trim()) {
      return <div className="h-2" key={index} />
    }

    if (line.trim().startsWith('```')) {
      return (
        <div className="py-1 font-mono text-xs text-slate-500" key={index}>
          {line}
        </div>
      )
    }

    return (
      <p className="py-1 text-slate-300" key={index}>
        {line}
      </p>
    )
  })
}

function ProjectTasksPage() {
  const { project } = useOutletContext()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [refreshing, setRefreshing] = useState(false)
  const [expandedTaskId, setExpandedTaskId] = useState(null)
  const [loadingTaskId, setLoadingTaskId] = useState(null)
  const [deletingTaskId, setDeletingTaskId] = useState(null)
  const [pendingDeleteTask, setPendingDeleteTask] = useState(null)
  const [detailError, setDetailError] = useState('')
  const runningTask = project.tasks.find((task) => task.status === 'Running')

  const canRunTask = (task) =>
    task.hasMarkdownPlan !== false &&
    !runningTask &&
    !['Running', 'Completed'].includes(task.status)

  const runButtonLabel = (task) => {
    if (task.status === 'Running') return 'Running'
    if (task.status === 'Completed') return 'Done'
    if (runningTask) return 'Locked'

    return 'Run'
  }

  const refreshStatus = async () => {
    setRefreshing(true)
    try {
      await dispatch(fetchProjects()).unwrap()
    } finally {
      setRefreshing(false)
    }
  }

  const loadTaskDetail = async (task) => {
    if (task.detailLoaded) return task

    setLoadingTaskId(task.id)
    setDetailError('')
    try {
      const result = await dispatch(fetchProjectTaskDetail({ project, task })).unwrap()
      return result.task
    } catch (error) {
      setDetailError(error?.message || 'Unable to load task details.')
      return null
    } finally {
      setLoadingTaskId(null)
    }
  }

  const toggleTask = async (task) => {
    if (expandedTaskId === task.id) {
      setExpandedTaskId(null)
      return
    }

    setExpandedTaskId(task.id)
    await loadTaskDetail(task)
  }

  const retaskTask = async (task) => {
    const loadedTask = await loadTaskDetail(task)
    if (!loadedTask && !task.markdownPlan) return

    navigate(`../new-task?retask=${encodeURIComponent(task.id)}`)
  }

  const reviewTask = async (task) => {
    const loadedTask = await loadTaskDetail(task)
    if (!loadedTask && !task.markdownPlan) return

    navigate(`../new-task?review=${encodeURIComponent(task.id)}`)
  }

  const runTask = (task) => {
    dispatch(runProjectTask({ project, task }))
  }

  const deleteTask = async (task) => {
    setDeletingTaskId(task.id)
    try {
      await dispatch(deleteProjectTask({ project, task })).unwrap()
      if (expandedTaskId === task.id) setExpandedTaskId(null)
      setPendingDeleteTask(null)
    } finally {
      setDeletingTaskId(null)
    }
  }

  return (
    <div className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-agent">Task log</p>
          <h2 className="mt-1 text-xl font-semibold">All Project Tasks</h2>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={refreshing}
            onClick={refreshStatus}
            type="button"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Refresh Status
          </button>
          <Link
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white"
            to="../new-task"
          >
            <Plus className="h-4 w-4" />
            New Detailed Task
          </Link>
        </div>
      </div>

      {runningTask && (
        <div className="mb-4 rounded-lg border border-agent/30 bg-agent/10 p-3 text-sm leading-6 text-agent">
          Running now: <span className="font-semibold text-white">{runningTask.title}</span>.
          Other tasks are locked until this run finishes.
        </div>
      )}

      <div className="grid gap-3">
        {project.tasks.map((task) => {
          const isExpanded = expandedTaskId === task.id
          const isLoadingDetail = loadingTaskId === task.id

          return (
            <article
              className="rounded-lg border border-white/10 bg-white/[0.035] p-3 transition hover:border-agent/30 sm:p-4"
              key={task.id}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => toggleTask(task)}
                  type="button"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/20 font-mono text-sm text-agent">
                    {task.sequence || project.tasks.length}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-white">{task.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Hash className="h-3.5 w-3.5" />
                        Task {task.sequence || 'N/A'}
                      </span>
                      <span>{task.createdAt}</span>
                      {task.model && <span>{task.model}</span>}
                    </span>
                  </span>
                  <ChevronDown
                    className={`ml-auto h-4 w-4 shrink-0 text-slate-500 transition ${
                      isExpanded ? 'rotate-180 text-agent' : ''
                    }`}
                  />
                </button>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  {isLoadingDetail && <Loader2 className="h-4 w-4 animate-spin text-agent" />}
                  {deletingTaskId === task.id && <Loader2 className="h-4 w-4 animate-spin text-rose-300" />}
                  <span
                    className={`w-fit rounded-full border px-2.5 py-1 text-xs ${
                      taskTone[task.status] || taskTone.Queued
                    }`}
                  >
                    {task.status}
                  </span>
                  {task.status !== 'Completed' && (
                    <button
                      className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold text-white transition hover:bg-[#6575F5] disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={!canRunTask(task)}
                      onClick={() => runTask(task)}
                      type="button"
                    >
                      <Play className="h-4 w-4" />
                      {runButtonLabel(task)}
                    </button>
                  )}
                  {task.hasMarkdownPlan !== false && (
                    <>
                      <button
                        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-semibold text-slate-300 transition hover:border-agent/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={isLoadingDetail}
                        onClick={() => retaskTask(task)}
                        type="button"
                      >
                        <Repeat2 className="h-4 w-4" />
                        Retask
                      </button>
                      <button
                        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-emerald-300/20 px-3 text-sm font-semibold text-emerald-100 transition hover:border-emerald-300/50 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={isLoadingDetail}
                        onClick={() => reviewTask(task)}
                        type="button"
                      >
                        <SearchCheck className="h-4 w-4" />
                        Code Review
                      </button>
                    </>
                  )}
                  <button
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-rose-400/25 px-3 text-sm font-semibold text-rose-200 transition hover:border-rose-300/60 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={deletingTaskId === task.id || task.status === 'Running'}
                    onClick={() => setPendingDeleteTask(task)}
                    type="button"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="mt-4 border-t border-white/10 pt-4">
                  {isLoadingDetail && !task.detailLoaded ? (
                    <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-slate-300">
                      <Loader2 className="h-4 w-4 animate-spin text-agent" />
                      Loading task details...
                    </div>
                  ) : (
                    <>
                      {task.summary && (
                        <p className="text-sm leading-6 text-slate-400">{task.summary}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                        <span>{task.priority}</span>
                        <span>{task.agent}</span>
                        {task.model && <span>Model: {task.model}</span>}
                        {task.reasoning && <span>Reasoning: {task.reasoning}</span>}
                        <span className="flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5" />
                          {task.createdAt}
                        </span>
                        {task.hasMarkdownPlan && (
                          <span className="flex items-center gap-1 text-agent">
                            <FileText className="h-3.5 w-3.5" />
                            Markdown plan attached
                          </span>
                        )}
                      </div>
                      {task.taskPath && (
                        <div className="mt-3 flex gap-2 rounded-lg border border-white/10 bg-black/20 p-3 text-xs leading-5 text-slate-400">
                          <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-agent" />
                          <span className="break-all font-mono">{task.taskPath}</span>
                        </div>
                      )}
                      {task.logPath && (
                        <div className="mt-3 flex gap-2 rounded-lg border border-white/10 bg-black/20 p-3 text-xs leading-5 text-slate-400">
                          <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-agent" />
                          <span className="break-all font-mono">{task.logPath}</span>
                        </div>
                      )}
                      {task.markdownPlan && (
                        <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-white">
                            <FileText className="h-4 w-4 text-agent" />
                            Task markdown preview
                          </div>
                          <div className="max-h-72 overflow-auto rounded-lg border border-white/10 bg-black/20 px-3 py-3 text-sm leading-6">
                            {renderTaskMarkdown(task.markdownPlan)}
                          </div>
                        </div>
                      )}
                      {task.logExcerpt && (
                        <div
                          className={`mt-3 rounded-lg border p-3 ${
                            task.status === 'Completed'
                              ? 'border-emerald-400/20 bg-emerald-400/10'
                              : task.status === 'Failed'
                                ? 'border-rose-400/30 bg-rose-400/10'
                                : 'border-white/10 bg-black/20'
                          }`}
                        >
                          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-white">
                            {task.status === 'Completed' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                            ) : task.status === 'Failed' ? (
                              <AlertTriangle className="h-4 w-4 text-rose-300" />
                            ) : (
                              <Terminal className="h-4 w-4 text-agent" />
                            )}
                            Runner output {task.exitCode !== null && task.exitCode !== undefined ? `(exit ${task.exitCode})` : ''}
                          </div>
                          <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-200">
                            {task.logExcerpt}
                          </pre>
                        </div>
                      )}
                    </>
                  )}

                  {(task.runError || task.detailError || detailError) && (
                    <div className="mt-3 flex gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm leading-6 text-rose-100">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      {task.runError || task.detailError || detailError}
                    </div>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>

      {pendingDeleteTask && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-lg border border-rose-400/30 bg-panel p-5 shadow-2xl shadow-black/60">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-rose-400/30 bg-rose-400/10 text-rose-200">
              <Trash2 className="h-5 w-5" />
            </div>
            <div className="mt-4 text-center">
              <h3 className="text-lg font-semibold text-white">Delete this task?</h3>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                This will remove the markdown plan, conversation JSON, run metadata,
                shell script, and log file for this task only.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">
                Task {pendingDeleteTask.sequence || 'N/A'}
              </p>
              <p className="mt-1 break-words text-sm font-medium text-white">
                {pendingDeleteTask.title}
              </p>
            </div>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                className="inline-flex h-11 items-center justify-center rounded-lg border border-white/10 px-4 text-sm font-semibold text-slate-300 transition hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                disabled={deletingTaskId === pendingDeleteTask.id}
                onClick={() => setPendingDeleteTask(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-rose-500 px-4 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={deletingTaskId === pendingDeleteTask.id}
                onClick={() => deleteTask(pendingDeleteTask)}
                type="button"
              >
                {deletingTaskId === pendingDeleteTask.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                {deletingTaskId === pendingDeleteTask.id ? 'Deleting...' : 'Delete task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default ProjectTasksPage
