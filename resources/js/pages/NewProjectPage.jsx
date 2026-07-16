import { useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
  FolderPlus,
  GitBranch,
  KeyRound,
  LockKeyhole,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
  Terminal,
} from 'lucide-react'
import { createProject } from '../features/projects/projectsSlice'

const draftKey = 'agent-console:new-project-draft'
const defaultProjectRoot =
  '/Volumes/SSD-Volume1/projects/development/educare_pub/agent_automation_tools/backend/agent_projects'

const defaultForm = {
  name: 'New Automation Project',
  description: 'Project workspace managed by Codex agents.',
  githubSshUrl: 'git@github.com:your-org/your-repo.git',
  baseBranch: 'main',
  agentBranch: 'codex/new-automation-project',
  gitUserName: 'Codex Agent',
  gitUserEmail: 'codex-agent@example.com',
  serverDirectory: defaultProjectRoot,
  enableAutoGit: true,
  deployKeyWriteAccess: true,
}

const steps = [
  { label: 'Project', icon: FolderPlus },
  { label: 'SSH Key', icon: KeyRound },
  { label: 'Runner', icon: Server },
  { label: 'Review', icon: CheckCircle2 },
]

function slugify(value) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return slug || 'new-project'
}

function isValidSshUrl(value) {
  const trimmed = value.trim()

  return /^git@[\w.-]+:[\w./-]+\.git$/.test(trimmed) && trimmed !== defaultForm.githubSshUrl
}

function isValidBranch(value) {
  return value.trim().length > 0 && !/\s/.test(value)
}

function loadDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey))
    const form = { ...defaultForm, ...draft }

    if (!form.serverDirectory || form.serverDirectory === '/srv/agent-projects') {
      form.serverDirectory = defaultProjectRoot
    }

    return form
  } catch {
    return defaultForm
  }
}

function NewProjectPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const codexCli = useSelector((state) => state.codexSettings.cli)
  const [step, setStep] = useState(1)
  const [copied, setCopied] = useState(null)
  const [form, setForm] = useState(loadDraft)
  const [projectUid] = useState(() => `prj-${Date.now()}`)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [sshKey, setSshKey] = useState({
    publicKey: '',
    fingerprint: '',
    privateKeyPath: '',
    loading: true,
    error: null,
  })

  const slug = useMemo(() => slugify(form.name), [form.name])
  const directoryPath = `${form.serverDirectory.replace(/\/$/, '')}/${slug}`
  const tmuxSession = `codex-${slug}`
  const commands = useMemo(
    () => [
      `mkdir -p ${directoryPath}`,
      `git clone ${form.githubSshUrl} ${directoryPath}`,
      `cd ${directoryPath}`,
      `git config user.name "${form.gitUserName}"`,
      `git config user.email "${form.gitUserEmail}"`,
      `git checkout ${form.baseBranch}`,
      `git checkout -B ${form.agentBranch}`,
      `tmux new-session -d -s ${tmuxSession}`,
      `codex --cd ${directoryPath}`,
    ],
    [
      directoryPath,
      form.agentBranch,
      form.baseBranch,
      form.gitUserEmail,
      form.gitUserName,
      form.githubSshUrl,
      tmuxSession,
    ],
  )

  const validation = useMemo(
    () => ({
      name: form.name.trim().length >= 3,
      githubSshUrl: isValidSshUrl(form.githubSshUrl),
      baseBranch: isValidBranch(form.baseBranch),
      agentBranch: isValidBranch(form.agentBranch),
      gitUserName: form.gitUserName.trim().length > 0,
      gitUserEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.gitUserEmail.trim()),
      sshKey: sshKey.publicKey.startsWith('ssh-ed25519 '),
      serverDirectory: form.serverDirectory.trim().startsWith('/'),
    }),
    [form, sshKey.publicKey],
  )

  const canContinue =
    step === 1
      ? validation.name
      : step === 2
        ? validation.githubSshUrl &&
          validation.baseBranch &&
          validation.agentBranch &&
          validation.gitUserName &&
          validation.gitUserEmail &&
          validation.sshKey
        : step === 3
          ? validation.serverDirectory
          : true

  const canOpenStep = (targetStep) => targetStep <= step

  const generateSshKey = async (force = false) => {
    setSshKey((current) => ({ ...current, loading: true, error: null }))

    try {
      const response = await axios.post('/api/projects/generate-ssh-key', {
        project_uid: projectUid,
        slug,
        force,
      })

      setSshKey({
        publicKey: response.data.publicKey,
        fingerprint: response.data.fingerprint,
        privateKeyPath: response.data.privateKeyPath,
        loading: false,
        error: null,
      })
    } catch (error) {
      setSshKey((current) => ({
        ...current,
        loading: false,
        error: error.response?.data?.message || 'Unable to generate SSH key.',
      }))
    }
  }

  useEffect(() => {
    generateSshKey()
    // The project UID is created once per wizard instance; regeneration is manual after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectUid])

  useEffect(() => {
    localStorage.setItem(draftKey, JSON.stringify(form))
  }, [form])

  const updateField = (field, value) => {
    setSubmitError('')
    setForm((current) => ({ ...current, [field]: value }))
  }

  const copyText = async (key, value) => {
    await navigator.clipboard.writeText(value)
    setCopied(key)
  }

  const nextStep = () => {
    if (canContinue) setStep((current) => Math.min(current + 1, steps.length))
  }

  const submitProject = async (event) => {
    event.preventDefault()
    if (!Object.values(validation).every(Boolean) || isSubmitting) return

    setIsSubmitting(true)
    setSubmitError('')

    try {
      const response = await axios.post('/api/projects', {
        project_uid: projectUid,
        project_slug: slug,
        name: form.name.trim(),
        description: form.description.trim(),
        github_ssh_url: form.githubSshUrl.trim(),
        base_branch: form.baseBranch.trim(),
        agent_branch: form.agentBranch.trim(),
        git_user_name: form.gitUserName.trim(),
        git_user_email: form.gitUserEmail.trim(),
      })

      dispatch(createProject(response.data.project))
      localStorage.removeItem(draftKey)
      navigate(`/projects/${response.data.project.id}`)
    } catch (error) {
      setSubmitError(
        error.response?.data?.message || 'Unable to create this project workspace.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-ink text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-panel/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-5">
          <button
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-white/20"
            onClick={() => navigate('/dashboard')}
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </button>
          <span
            className={`rounded-full border px-3 py-1 text-xs ${
              codexCli.authenticated
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
            }`}
          >
            {codexCli.authenticated ? 'Codex ready' : 'Codex setup needed'}
          </span>
        </div>
      </header>

      <form className="mx-auto max-w-6xl px-4 py-6 sm:px-5 sm:py-8" onSubmit={submitProject}>
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-sm font-medium text-agent">New Project</p>
            <h1 className="mt-2 text-2xl font-semibold leading-tight sm:text-3xl">
              Create the SSH, GitHub, and runner setup before agents start.
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-400 sm:text-base">
              Each project gets its own deploy key, project directory, tmux
              session, and initial task queue. The backend runner can execute
              these commands later from the same payload.
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {steps.map((item, index) => {
            const Icon = item.icon
            const targetStep = index + 1
            const active = step === targetStep
            const complete = step > targetStep
            const locked = !canOpenStep(targetStep)

            return (
              <button
                className={`flex min-h-14 items-center gap-3 rounded-lg border p-3 text-left text-sm transition ${
                  active
                    ? 'border-agent/50 bg-agent/10 text-white'
                    : complete
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                      : locked
                        ? 'cursor-not-allowed border-white/10 bg-panel/60 text-slate-600'
                        : 'border-white/10 bg-panel text-slate-400'
                }`}
                disabled={locked}
                key={item.label}
                onClick={() => {
                  if (canOpenStep(targetStep)) setStep(targetStep)
                }}
                type="button"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-black/20">
                  {complete ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </span>
                <span>
                  <span className="block text-xs opacity-70">Step 0{index + 1}</span>
                  <span className="block font-medium">{item.label}</span>
                </span>
              </button>
            )
          })}
        </div>

        <section className="rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
          {step === 1 && (
            <div className="grid gap-4">
              <div className="flex items-center gap-3">
                <FolderPlus className="h-5 w-5 text-agent" />
                <h2 className="font-semibold">Project identity</h2>
              </div>
              <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
                <div className="grid gap-4">
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Project name</span>
                    <input
                      className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-agent"
                      onChange={(event) => updateField('name', event.target.value)}
                      value={form.name}
                    />
                    {!validation.name && (
                      <span className="mt-2 block text-xs text-amber-300">
                        Use at least 3 characters.
                      </span>
                    )}
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Description</span>
                    <textarea
                      className="min-h-32 w-full rounded-lg border border-line bg-black/20 px-3 py-3 text-sm leading-6 outline-none focus:border-agent"
                      onChange={(event) => updateField('description', event.target.value)}
                      value={form.description}
                    />
                  </label>
                </div>
                <div className="grid gap-3">
                  <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                    <p className="text-sm text-slate-400">Project ID</p>
                    <p className="mt-2 break-all font-mono text-sm text-agent">{projectUid}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                    <p className="text-sm text-slate-400">Slug</p>
                    <p className="mt-2 break-all font-mono text-sm text-white">{slug}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4">
              <div className="flex items-center gap-3">
                <KeyRound className="h-5 w-5 text-agent" />
                <h2 className="font-semibold">GitHub SSH deploy key</h2>
              </div>
              <div className="rounded-lg border border-amber-400/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">
                <div className="flex gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  Add this public key to the target repository under GitHub
                  Deploy keys. Enable write access when agents need push, pull,
                  branch, or commit automation.
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm text-slate-300">Generated SSH public key</p>
                    {sshKey.fingerprint && (
                      <p className="mt-1 font-mono text-xs text-slate-500">
                        {sshKey.fingerprint}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-agent disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={sshKey.loading}
                      onClick={() => generateSshKey(true)}
                      type="button"
                    >
                      {sshKey.loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Regenerate
                    </button>
                    <button
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-agent disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={!sshKey.publicKey || sshKey.loading}
                      onClick={() => copyText('ssh-key', sshKey.publicKey)}
                      type="button"
                    >
                      <Clipboard className="h-3.5 w-3.5" />
                      {copied === 'ssh-key' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                {sshKey.error ? (
                  <div className="rounded-md border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">
                    {sshKey.error}
                  </div>
                ) : (
                  <pre className="min-h-20 whitespace-pre-wrap break-all rounded-md border border-white/10 bg-black p-3 font-mono text-xs leading-6 text-emerald-200">
                    {sshKey.loading ? 'Generating valid OpenSSH deploy key...' : sshKey.publicKey}
                  </pre>
                )}
                {sshKey.privateKeyPath && (
                  <p className="mt-3 break-all text-xs text-slate-500">
                    Private key saved on server: {sshKey.privateKeyPath}
                  </p>
                )}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-sm text-slate-300">GitHub SSH URL</span>
                  <input
                    className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 font-mono text-sm outline-none focus:border-agent"
                    onChange={(event) => updateField('githubSshUrl', event.target.value)}
                    value={form.githubSshUrl}
                  />
                  {!validation.githubSshUrl && (
                    <span className="mt-2 block text-xs text-amber-300">
                      Example: git@github.com:org/repository.git
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm text-slate-300">Base branch</span>
                  <input
                    className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-agent"
                    onChange={(event) => updateField('baseBranch', event.target.value)}
                    value={form.baseBranch}
                  />
                  {!validation.baseBranch && (
                    <span className="mt-2 block text-xs text-amber-300">
                      Branch name cannot be empty or contain spaces.
                    </span>
                  )}
                </label>
                <label className="block lg:col-span-2">
                  <span className="mb-2 flex items-center gap-2 text-sm text-slate-300">
                    <GitBranch className="h-4 w-4 text-agent" />
                    Agent branch
                  </span>
                  <input
                    className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 font-mono text-sm outline-none focus:border-agent"
                    onChange={(event) => updateField('agentBranch', event.target.value)}
                    value={form.agentBranch}
                  />
                  {!validation.agentBranch && (
                    <span className="mt-2 block text-xs text-amber-300">
                      Agent branch cannot be empty or contain spaces.
                    </span>
                  )}
                </label>
              </div>

              <div className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.035] p-4 lg:grid-cols-2">
                <div className="lg:col-span-2">
                  <p className="text-sm font-medium text-white">Git commit identity</p>
                  <p className="mt-1 text-sm leading-6 text-slate-400">
                    These values will be written into the cloned repository with
                    git config before agents commit or push changes.
                  </p>
                </div>
                <label className="block">
                  <span className="mb-2 block text-sm text-slate-300">Git user name</span>
                  <input
                    className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-agent"
                    onChange={(event) => updateField('gitUserName', event.target.value)}
                    value={form.gitUserName}
                  />
                  {!validation.gitUserName && (
                    <span className="mt-2 block text-xs text-amber-300">
                      Git user name is required.
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm text-slate-300">Git user email</span>
                  <input
                    className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 text-sm outline-none focus:border-agent"
                    onChange={(event) => updateField('gitUserEmail', event.target.value)}
                    type="email"
                    value={form.gitUserEmail}
                  />
                  {!validation.gitUserEmail && (
                    <span className="mt-2 block text-xs text-amber-300">
                      Use a valid Git email address.
                    </span>
                  )}
                </label>
              </div>

              <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.035] p-4 text-sm">
                <input
                  checked={form.deployKeyWriteAccess}
                  className="mt-1"
                  onChange={(event) => updateField('deployKeyWriteAccess', event.target.checked)}
                  type="checkbox"
                />
                <span>
                  <span className="block font-medium text-white">
                    I will enable GitHub deploy key write access
                  </span>
                  <span className="mt-1 block leading-6 text-slate-400">
                    Keep this checked for automatic push and pull workflows.
                  </span>
                </span>
              </label>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4">
              <div className="flex items-center gap-3">
                <Server className="h-5 w-5 text-agent" />
                <h2 className="font-semibold">Server runner directory</h2>
              </div>
              <label className="block">
                <span className="mb-2 block text-sm text-slate-300">Projects root directory</span>
                <input
                  className="h-11 w-full rounded-lg border border-line bg-black/20 px-3 font-mono text-sm outline-none focus:border-agent"
                  onChange={(event) => updateField('serverDirectory', event.target.value)}
                  value={form.serverDirectory}
                />
                {!validation.serverDirectory && (
                  <span className="mt-2 block text-xs text-amber-300">
                    Use an absolute server path.
                  </span>
                )}
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                  <p className="text-sm text-slate-400">Project directory</p>
                  <p className="mt-2 break-all font-mono text-sm text-white">{directoryPath}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                  <p className="text-sm text-slate-400">tmux session</p>
                  <p className="mt-2 break-all font-mono text-sm text-white">{tmuxSession}</p>
                </div>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.035] p-4 text-sm">
                <input
                  checked={form.enableAutoGit}
                  className="mt-1"
                  onChange={(event) => updateField('enableAutoGit', event.target.checked)}
                  type="checkbox"
                />
                <span>
                  <span className="block font-medium text-white">
                    Allow automatic Git push and pull
                  </span>
                  <span className="mt-1 block leading-6 text-slate-400">
                    Requires the GitHub deploy key to have write access.
                  </span>
                </span>
              </label>
              <div className="rounded-lg border border-white/10 bg-black/25 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-medium text-white">
                  <Terminal className="h-4 w-4 text-agent" />
                  Runner command preview
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap rounded-md bg-black p-3 text-xs leading-6 text-emerald-200">
                  {commands.map((command) => `$ ${command}`).join('\n')}
                </pre>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-agent" />
                <h2 className="font-semibold">Review and create</h2>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {[
                  ['Project', form.name],
                  ['Repository', form.githubSshUrl],
                  ['Base branch', form.baseBranch],
                  ['Agent branch', form.agentBranch],
                  ['Git user', `${form.gitUserName} <${form.gitUserEmail}>`],
                  ['Directory', directoryPath],
                  ['tmux', tmuxSession],
                  ['Git automation', form.enableAutoGit ? 'Allowed' : 'Manual only'],
                ].map(([label, value]) => (
                  <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4" key={label}>
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="mt-2 break-all text-sm font-medium text-white">{value}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-4 text-sm leading-6 text-emerald-100">
                <div className="flex gap-2">
                  <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  On submit, the backend will clone the GitHub SSH repository,
                  write Git identity, prepare the agent branch, and register the
                  project inside the Laravel agent_projects directory.
                </div>
              </div>
              {submitError && (
                <div className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-4 text-sm leading-6 text-rose-100">
                  {submitError}
                </div>
              )}
            </div>
          )}
        </section>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-between">
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm text-slate-300 transition hover:border-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={step === 1}
            onClick={() => setStep((current) => current - 1)}
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>

          {step < steps.length ? (
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white transition hover:bg-[#6575F5] disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!canContinue}
              onClick={nextStep}
              type="button"
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white transition hover:bg-[#6575F5] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Terminal className="h-4 w-4" />
              )}
              {isSubmitting ? 'Creating...' : 'Create Project'}
            </button>
          )}
        </div>
      </form>
    </main>
  )
}

export default NewProjectPage
