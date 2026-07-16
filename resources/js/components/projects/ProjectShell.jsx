import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import {
  ArrowLeft,
  FileText,
  FolderTree,
  LayoutDashboard,
  ListChecks,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
} from 'lucide-react'
import { deleteBackendProject, fetchProjects } from '../../features/projects/projectsSlice'

const tabs = [
  { label: 'Overview', path: '', icon: LayoutDashboard },
  { label: 'Tasks', path: 'tasks', icon: ListChecks },
  { label: 'New Task', path: 'new-task', icon: FileText },
  { label: 'Files', path: 'files', icon: FolderTree },
  { label: 'Terminal', path: 'terminal', icon: Terminal },
]

const statusStyles = {
  Idle: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
  Offline: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  Queued: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  Review: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  Running: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  'Needs Attention': 'border-amber-400/30 bg-amber-400/10 text-amber-300',
}

function ProjectShell() {
  const { projectId } = useParams()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [showDeleteWarning, setShowDeleteWarning] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const {
    error: projectsError,
    items: projects,
    loading: projectsLoading,
  } = useSelector((state) => state.projects)
  const project = projects.find((item) => item.id === projectId)

  useEffect(() => {
    dispatch(fetchProjects())
  }, [dispatch, projectId])

  if (!project && projectsLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
        <div className="max-w-md rounded-lg border border-white/10 bg-panel p-6 text-center">
          <h1 className="text-xl font-semibold">Loading project...</h1>
          <p className="mt-2 text-sm text-slate-400">
            Reading backend agent_projects directory.
          </p>
        </div>
      </main>
    )
  }

  if (!project) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
        <div className="max-w-md rounded-lg border border-white/10 bg-panel p-6 text-center">
          <h1 className="text-xl font-semibold">Project not found</h1>
          <button
            className="mt-5 h-10 rounded-lg bg-agent px-4 text-sm font-semibold"
            onClick={() => navigate('/dashboard')}
            type="button"
          >
            Back to dashboard
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-ink text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-panel/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-7xl items-center px-4 py-2 sm:px-5 lg:px-8">
          <button
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300"
            onClick={() => navigate('/dashboard')}
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 py-4 sm:px-5 sm:py-6 lg:px-8">
        <div className="overflow-hidden rounded-lg border border-white/10 bg-panel">
          <div className="flex flex-col gap-3 border-b border-white/10 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-base font-semibold sm:text-lg">{project.name}</h1>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
                    statusStyles[project.status] || statusStyles.Idle
                  }`}
                >
                  {project.status}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-xs text-slate-500">
                {project.projectUid}
              </p>
            </div>
            <button
              aria-label="Delete project permanently"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-rose-400/30 px-3 text-sm text-rose-300"
              onClick={() => {
                setDeleteConfirmation('')
                setDeleteError('')
                setShowDeleteWarning(true)
              }}
              type="button"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          </div>

          <nav className="flex max-w-full gap-2 overflow-x-auto px-3 py-3 sm:px-4">
            {tabs.map((tab) => {
              const Icon = tab.icon
              return (
                <NavLink
                  className={({ isActive }) =>
                    `inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm transition ${
                      isActive
                        ? 'border-agent/50 bg-agent/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                        : 'border-transparent text-slate-400 hover:border-white/10 hover:bg-white/[0.035] hover:text-white'
                    }`
                  }
                  end={tab.path === ''}
                  key={tab.label}
                  to={tab.path}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </NavLink>
              )
            })}
          </nav>
        </div>

        <div className="mt-4 min-w-0">
          <Outlet context={{ project }} />
        </div>
      </section>

      {showDeleteWarning && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-lg border border-rose-400/30 bg-panel p-5 shadow-2xl shadow-black/60">
            <div className="flex items-start justify-between gap-4">
              <div className="flex gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-rose-400/10 text-rose-300">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Purge this project?</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-400">
                    This is not a soft delete. Project directory, SSH key record,
                    tasks, attachments, terminal logs, and tmux metadata will be
                    permanently removed.
                  </p>
                  <div className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-100">
                    <p className="font-medium">This will purge:</p>
                    <ul className="mt-2 space-y-1 text-sm text-rose-100/80">
                      <li>SSH deploy key record</li>
                      <li>Project directory and attachments</li>
                      <li>Task history, terminal logs, and tmux metadata</li>
                    </ul>
                  </div>
                  <label className="mt-4 block">
                    <span className="mb-2 block text-sm text-slate-300">
                      Type <span className="font-semibold text-white">{project.name}</span> to confirm
                    </span>
                    <input
                      className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-rose-300"
                      onChange={(event) => {
                        setDeleteConfirmation(event.target.value)
                        setDeleteError('')
                      }}
                      value={deleteConfirmation}
                    />
                  </label>
                  {deleteError && (
                    <p className="mt-3 rounded-lg border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">
                      {deleteError}
                    </p>
                  )}
                </div>
              </div>
              <button
                aria-label="Close delete warning"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-400"
                disabled={isDeleting}
                onClick={() => setShowDeleteWarning(false)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                className="h-11 rounded-lg border border-white/10 px-4 text-sm text-slate-300"
                disabled={isDeleting}
                onClick={() => setShowDeleteWarning(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-11 rounded-lg bg-rose-500 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                disabled={deleteConfirmation !== project.name || isDeleting}
                onClick={async () => {
                  setIsDeleting(true)
                  setDeleteError('')

                  try {
                    await dispatch(
                      deleteBackendProject({
                        confirmation: deleteConfirmation,
                        project,
                      }),
                    ).unwrap()
                    navigate('/dashboard')
                  } catch (error) {
                    setDeleteError(error?.message || 'Unable to delete this project.')
                  } finally {
                    setIsDeleting(false)
                  }
                }}
                type="button"
              >
                {isDeleting ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

export default ProjectShell
