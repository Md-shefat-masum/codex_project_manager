import { useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Bot,
  Boxes,
  Clock3,
  Folder,
  FolderKanban,
  GitBranch,
  LogOut,
  Plus,
  Radio,
  Search,
  Server,
  SlidersHorizontal,
  Terminal,
  Users,
} from 'lucide-react'
import { logoutUser } from '../features/auth/authSlice'
import { fetchProjects } from '../features/projects/projectsSlice'

const statusStyles = {
  amber: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  emerald: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  rose: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  sky: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  slate: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
}

const progressStyles = {
  amber: 'bg-amber-300',
  emerald: 'bg-emerald-300',
  rose: 'bg-rose-300',
  sky: 'bg-sky-300',
  slate: 'bg-slate-300',
}

function DashboardPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { error: projectsError, items: projects, loading: projectsLoading } = useSelector(
    (state) => state.projects,
  )
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    dispatch(fetchProjects())
  }, [dispatch])

  const filteredProjects = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase()
    if (!needle) return projects

    return projects.filter((project) =>
      [
        project.name,
        project.description,
        project.githubSshUrl,
        project.branch,
        project.agentBranch,
        project.directoryPath,
        project.tmuxSession,
        project.gitUserName,
        project.gitUserEmail,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    )
  }, [projects, searchTerm])

  const projectStats = useMemo(() => {
    const runningProjects = projects.filter((project) => project.status === 'Running').length
    const queuedTasks = projects.reduce((total, project) => total + (project.queuedTasks || 0), 0)
    const attention = projects.filter((project) =>
      ['Needs Attention', 'Offline'].includes(project.status),
    ).length

    return [
      {
        label: 'Total Projects',
        value: String(projects.length).padStart(2, '0'),
        change: 'Managed workspaces',
        tone: 'text-sky-300',
      },
      {
        label: 'Running Projects',
        value: String(runningProjects).padStart(2, '0'),
        change: 'Agents active now',
        tone: 'text-emerald-300',
      },
      {
        label: 'Queued Tasks',
        value: String(queuedTasks).padStart(2, '0'),
        change: 'Across all projects',
        tone: 'text-amber-300',
      },
      {
        label: 'Needs Attention',
        value: String(attention).padStart(2, '0'),
        change: 'Approval or offline',
        tone: 'text-rose-300',
      },
    ]
  }, [projects])

  const projectSummary = useMemo(() => {
    const mostActive =
      projects.find((project) => project.status === 'Running') ||
      projects.find((project) => project.tasks?.length > 0) ||
      projects[0]
    const agentsAssigned = projects.reduce(
      (total, project) => total + (project.activeAgents || 0),
      0,
    )
    const pendingApprovals = projects.reduce(
      (total, project) =>
        total +
        (project.tasks?.filter((task) => task.status === 'Needs Approval').length || 0),
      0,
    )
    const offlineProjects = projects.filter((project) => project.status === 'Offline').length
    const completedTasks = projects.reduce(
      (total, project) =>
        total + (project.tasks?.filter((task) => task.status === 'Completed').length || 0),
      0,
    )
    const runningTasks = projects.reduce(
      (total, project) =>
        total + (project.tasks?.filter((task) => task.status === 'Running').length || 0),
      0,
    )

    return {
      mostActive: mostActive?.name || 'No project loaded',
      agentsAssigned,
      pendingApprovals,
      offlineProjects,
      completedTasks,
      runningTasks,
    }
  }, [projects])

  return (
    <main className="min-h-screen bg-ink text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-panel/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-agent/30 bg-agent/15">
              <Bot className="h-5 w-5 text-agent" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-slate-400">Automation Workspace</p>
              <h1 className="truncate text-base font-semibold">
                Agent Project Console
              </h1>
            </div>
          </div>

          <button
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-white/20 hover:bg-white/[0.04]"
            onClick={() => dispatch(logoutUser())}
            type="button"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-5 sm:py-8 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-agent">Projects</p>
            <h2 className="mt-2 text-2xl font-semibold leading-tight sm:text-3xl">
              Manage every agent-powered project from one place.
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">
              See which workspaces are running, where agents are assigned, and
              which projects need approval before the next automation step.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
            <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-panel px-3 text-sm text-slate-400 sm:w-64">
              <Search className="h-4 w-4 shrink-0" />
              <input
                className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-slate-500"
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search projects"
                type="search"
                value={searchTerm}
              />
            </label>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 bg-panel px-3 text-sm font-medium text-slate-300 transition hover:border-white/20"
              type="button"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filter
            </button>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white transition hover:bg-[#6575F5]"
              onClick={() => navigate('/projects/new')}
              type="button"
            >
              <Plus className="h-4 w-4" />
              New Project
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {projectStats.map((stat) => (
            <div
              className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5"
              key={stat.label}
            >
              <p className="text-xs text-slate-400 sm:text-sm">{stat.label}</p>
              <p className="mt-3 text-2xl font-semibold sm:text-3xl">
                {stat.value}
              </p>
              <p className={`mt-2 text-xs ${stat.tone}`}>{stat.change}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <FolderKanban className="h-5 w-5 shrink-0 text-agent" />
                <h3 className="truncate font-semibold">Project Workspaces</h3>
              </div>
              <span className="shrink-0 text-xs text-slate-500">
                {filteredProjects.length} projects
              </span>
            </div>

            {projectsError && (
              <div className="mb-4 rounded-lg border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-100">
                {projectsError}
              </div>
            )}

            {projectsLoading && (
              <div className="rounded-lg border border-white/10 bg-panel p-5 text-sm text-slate-400">
                Loading projects from backend agent_projects directory...
              </div>
            )}

            {!projectsLoading && filteredProjects.length === 0 && (
              <div className="rounded-lg border border-white/10 bg-panel p-6 text-center">
                <h4 className="text-lg font-semibold">No backend projects found</h4>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  Create or clone a project inside backend/agent_projects to load it here.
                </p>
                <button
                  className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white"
                  onClick={() => navigate('/projects/new')}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  New Project
                </button>
              </div>
            )}

            {!projectsLoading && filteredProjects.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredProjects.map((project) => {
                const pendingTasks =
                  project.queuedTasks ??
                  project.tasks?.filter((task) =>
                    ['Queued', 'Running', 'Needs Approval'].includes(task.status),
                  ).length ??
                  0
                const completedTasks =
                  project.completedTasks ??
                  project.tasks?.filter((task) => task.status === 'Completed').length ??
                  0
                const totalTasks = project.totalTasks ?? project.tasks?.length ?? 0
                const progress = Math.max(0, Math.min(100, project.progress ?? 0))
                const latestTask = project.tasks?.[0]

                return (
                <article
                  className="rounded-lg border border-white/10 bg-panel p-4 transition hover:border-agent/40 sm:p-5"
                  key={project.id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="truncate text-lg font-semibold">
                        {project.name}
                      </h4>
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-400">
                        {project.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs ${
                        statusStyles[project.statusTone]
                      }`}
                    >
                      {project.status}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-2 rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-agent" />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">Git repository</p>
                        <p className="mt-1 truncate font-mono text-xs text-emerald-200">
                          {project.githubSshUrl || 'No repository connected'}
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="min-w-0 rounded-md bg-white/[0.035] p-2">
                        <p className="text-xs text-slate-500">Base branch</p>
                        <p className="mt-1 truncate font-mono text-xs text-slate-200">
                          {project.branch || 'main'}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-md bg-white/[0.035] p-2">
                        <p className="text-xs text-slate-500">Agent branch</p>
                        <p className="mt-1 truncate font-mono text-xs text-slate-200">
                          {project.agentBranch || 'Not set'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-lg bg-white/[0.035] p-3">
                      <p className="text-xs text-slate-500">Pending</p>
                      <p className="mt-1 flex items-center gap-2 font-semibold">
                        <Users className="h-4 w-4 text-agent" />
                        {String(pendingTasks || 0).padStart(2, '0')}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white/[0.035] p-3">
                      <p className="text-xs text-slate-500">Completed</p>
                      <p className="mt-1 font-semibold">
                        {String(completedTasks || 0).padStart(2, '0')}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-2 text-xs">
                    <div className="flex min-w-0 items-start gap-2 rounded-lg bg-white/[0.035] p-2 text-slate-400">
                      <Folder className="h-3.5 w-3.5 shrink-0 text-agent" />
                      <span className="min-w-0">
                        <span className="block text-[11px] text-slate-500">Directory</span>
                        <span className="block truncate font-mono">
                          {project.directoryPath || 'Directory not mapped'}
                        </span>
                      </span>
                    </div>
                    <div className="flex min-w-0 items-start gap-2 rounded-lg bg-white/[0.035] p-2 text-slate-400">
                      <Terminal className="h-3.5 w-3.5 shrink-0 text-agent" />
                      <span className="min-w-0">
                        <span className="block text-[11px] text-slate-500">tmux session</span>
                        <span className="block truncate font-mono">
                          {project.tmuxSession || 'tmux not prepared'}
                        </span>
                      </span>
                    </div>
                    {(project.gitUserName || project.gitUserEmail) && (
                      <div className="flex min-w-0 items-center gap-2 rounded-lg bg-white/[0.035] p-2 text-slate-400">
                        <Server className="h-3.5 w-3.5 shrink-0 text-agent" />
                        <span className="truncate">
                          {project.gitUserName || 'Git user'}{' '}
                          {project.gitUserEmail ? `<${project.gitUserEmail}>` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Radio className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {latestTask
                            ? `${latestTask.status}: ${latestTask.title}`
                            : `${project.status}: ${totalTasks} tasks`}
                        </span>
                      </span>
                      <span className="shrink-0">{progress}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={`h-full rounded-full ${
                          progressStyles[project.statusTone]
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex items-center gap-2 text-xs text-slate-500">
                      <Clock3 className="h-3.5 w-3.5" />
                      {project.lastActivity}
                    </span>
                    <div className="flex gap-2">
                      <button
                        className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-medium text-white"
                        onClick={() => navigate(`/projects/${project.id}`)}
                        type="button"
                      >
                        Open
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
                )
              })}
            </div>
            )}
          </div>

          <aside className="rounded-lg border border-white/10 bg-panel p-5 lg:sticky lg:top-24 lg:self-start">
            <div className="mb-5 flex items-center gap-2">
              <Boxes className="h-5 w-5 text-agent" />
              <h3 className="font-semibold">Project Summary</h3>
            </div>
            <dl className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Most active</dt>
                <dd className="text-right font-medium">{projectSummary.mostActive}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Running tasks</dt>
                <dd className="font-medium text-emerald-300">
                  {String(projectSummary.runningTasks).padStart(2, '0')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Pending approvals</dt>
                <dd className="font-medium text-amber-300">
                  {String(projectSummary.pendingApprovals).padStart(2, '0')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Completed tasks</dt>
                <dd className="font-medium text-rose-300">
                  {String(projectSummary.completedTasks).padStart(2, '0')}
                </dd>
              </div>
            </dl>

            <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.035] p-4">
              <p className="text-sm font-medium">Backend source</p>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Projects are loaded from the Laravel backend agent_projects
                directory, not from static design data.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  )
}

export default DashboardPage
