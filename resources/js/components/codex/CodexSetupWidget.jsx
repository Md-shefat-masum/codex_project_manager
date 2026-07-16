import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
  Activity,
  Bot,
  CheckCircle2,
  Clipboard,
  Code2,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  TimerReset,
  Terminal,
  X,
} from 'lucide-react'
import {
  checkCodexStatus,
  closeCodexUsage,
  closeCodexSetup,
  openCodexSetup,
  openCodexUsage,
  setCodexSetupStep,
  setCopiedCommand,
} from '../../features/codexSettings/codexSettingsSlice'
import DraggableFloatingControl from './DraggableFloatingControl'

const setupSteps = [
  {
    icon: Terminal,
    title: 'CLI availability',
    body: 'The backend server can find the Codex command.',
    keyName: 'cliInstalled',
  },
  {
    icon: KeyRound,
    title: 'Codex login',
    body: 'The local Codex profile is authenticated.',
    keyName: 'authConnected',
  },
  {
    icon: Code2,
    title: 'Workspace access',
    body: 'Project commands can use the same CLI and CODEX_HOME.',
    keyName: 'workspaceReady',
  },
  {
    icon: Activity,
    title: 'Ready for agents',
    body: 'Project terminal, tmux, and usage analytics can connect later.',
    keyName: 'apiReady',
  },
]

const wizardSteps = [
  { key: 'install', label: 'Install', icon: Download },
  { key: 'login', label: 'Login', icon: KeyRound },
  { key: 'verify', label: 'Verify', icon: ShieldCheck },
]

function getStatusMeta(status, cli) {
  if (status === 'checking') {
    return {
      label: 'Checking',
      style: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    }
  }

  if (cli.authenticated) {
    return {
      label: 'Logged in',
      style: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
    }
  }

  if (cli.installed) {
    return {
      label: 'Login required',
      style: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
    }
  }

  return {
    label: 'Install required',
    style: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  }
}

function StepCheck({ checks, step }) {
  const Icon = step.icon
  const complete = checks[step.keyName]

  return (
    <div className="flex gap-3 rounded-lg border border-white/10 bg-white/[0.035] p-3">
      <div
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
          complete
            ? 'bg-emerald-400/10 text-emerald-300'
            : 'bg-slate-500/10 text-slate-400'
        }`}
      >
        {complete ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{step.title}</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">{step.body}</p>
      </div>
    </div>
  )
}

function CommandBlock({ commandKey, description, onCopy, title, value }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/25 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white">{title}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        </div>
        <button
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-agent hover:text-white"
          onClick={() => onCopy(commandKey, value)}
          type="button"
        >
          <Clipboard className="h-4 w-4" />
        </button>
      </div>
      <code className="mt-3 block overflow-x-auto rounded-md border border-white/10 bg-black px-3 py-2 text-xs leading-6 text-emerald-200">
        {value}
      </code>
    </div>
  )
}

function CodexSetupWidget() {
  const dispatch = useDispatch()
  const {
    checks,
    cli,
    connectionStatus,
    copiedCommand,
    isSetupOpen,
    isUsageOpen,
    setupStep,
    statusError,
    statusLoading,
    tools,
    usage,
  } = useSelector((state) => state.codexSettings)

  const statusMeta = getStatusMeta(connectionStatus, cli)
  const usagePercent = usage.weeklyRemainingPercent
  const usageLabel = Number.isFinite(usagePercent) ? `${usagePercent}%` : 'CLI'
  const weeklyDisplay = Number.isFinite(usagePercent)
    ? `${usagePercent}%`
    : usage.weeklyRemainingLabel

  useEffect(() => {
    dispatch(checkCodexStatus())
  }, [dispatch])

  useEffect(() => {
    if (isSetupOpen) dispatch(checkCodexStatus())
  }, [dispatch, isSetupOpen])

  const openSetup = () => {
    dispatch(openCodexSetup())
    dispatch(checkCodexStatus())
  }

  const openUsage = () => {
    dispatch(openCodexUsage())
    dispatch(checkCodexStatus())
  }

  const copyCommand = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value)
      dispatch(setCopiedCommand(key))
    } catch {
      dispatch(setCopiedCommand(null))
    }
  }

  const installCommand = cli.commands.install
  const installToolsCommand = cli.commands.installTools
  const verifyCommand = cli.commands.verify
  const verifyToolsCommand = cli.commands.verifyTools
  const loginCommands = [
    {
      key: 'loginBrowser',
      title: 'Browser login',
      description: 'Best for this local Mac. It opens the normal Codex sign-in flow.',
      value: cli.commands.loginBrowser,
    },
    {
      key: 'loginDevice',
      title: 'Device code login',
      description: 'Use this when the server terminal cannot open a browser.',
      value: cli.commands.loginDevice,
    },
    {
      key: 'loginApiKey',
      title: 'API key login',
      description: 'Use only after setting OPENAI_API_KEY in the terminal environment.',
      value: cli.commands.loginApiKey,
    },
  ]

  return (
    <>
      <DraggableFloatingControl
        ariaLabel="Open Codex setup"
        className="fixed z-30 grid h-14 w-14 place-items-center rounded-full border border-agent/30 bg-panel/95 text-white shadow-2xl shadow-black/40 backdrop-blur transition hover:border-agent"
        fallbackPosition={{
          x: Math.max(8, window.innerWidth - 84),
          y: Math.max(8, window.innerHeight - 88),
        }}
        onClick={openSetup}
        storageKey="agent-console:floating-codex-setup"
        title="Codex setup"
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-agent/15 text-agent">
          <img
            alt=""
            className="h-5 w-5 text-agent"
            draggable="false"
            src="/openai-small.svg"
          />
        </span>
        <span
          className={`absolute right-2 top-2 h-2.5 w-2.5 rounded-full ${
            cli.authenticated ? 'bg-emerald-300' : cli.installed ? 'bg-sky-300' : 'bg-amber-300'
          }`}
        />
      </DraggableFloatingControl>

      <DraggableFloatingControl
        ariaLabel="Open Codex usage"
        className="fixed z-30 grid h-16 w-16 place-items-center rounded-full border border-emerald-400/30 bg-panel/95 text-white shadow-2xl shadow-black/40 backdrop-blur transition hover:border-emerald-300"
        fallbackPosition={{
          x: Math.max(8, window.innerWidth - 92),
          y: Math.max(8, window.innerHeight - 168),
        }}
        onClick={openUsage}
        storageKey="agent-console:floating-codex-usage"
      >
        <span className="absolute inset-1 rounded-full border border-emerald-300/25" />
        <span className="text-center">
          <span className="block text-sm font-semibold text-emerald-200">{usageLabel}</span>
          <span className="block text-[10px] text-slate-400">Usage</span>
        </span>
      </DraggableFloatingControl>

      {isUsageOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-lg border border-white/10 bg-panel p-5 shadow-2xl shadow-black/60">
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                  <TimerReset className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-white">Codex Usage</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-400">
                    Weekly usage is read from the local Codex CLI when available.
                  </p>
                </div>
              </div>
              <button
                aria-label="Close Codex usage"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-400"
                onClick={() => dispatch(closeCodexUsage())}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                <p className="text-xs text-slate-500">Weekly remaining</p>
                <p className="mt-2 text-2xl font-semibold text-emerald-200">{weeklyDisplay}</p>
                <p className="mt-1 text-xs text-slate-400">{usage.weeklyRemainingLabel}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                <p className="text-xs text-slate-500">Rate limit</p>
                <p className="mt-2 text-sm font-medium text-white">{usage.rateLimitLabel}</p>
                <p className="mt-1 text-xs text-slate-400">{usage.resetLabel}</p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-4">
              <p className="text-sm font-medium text-white">CLI command</p>
              <code className="mt-2 block rounded-md border border-white/10 bg-black px-3 py-2 text-xs leading-6 text-emerald-200">
                codex
                {'\n'}/usage
              </code>
              <pre className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-md border border-white/10 bg-black p-3 text-xs leading-6 text-slate-300">
                {usage.raw}
              </pre>
            </div>

            <button
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              disabled={statusLoading}
              onClick={() => dispatch(checkCodexStatus())}
              type="button"
            >
              {statusLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Refresh usage
            </button>
          </div>
        </div>
      )}

      {isSetupOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-black/70 px-3 py-3 backdrop-blur-sm sm:px-4 sm:py-8">
          <div className="mx-auto w-full max-w-6xl overflow-hidden rounded-lg border border-white/10 bg-panel shadow-2xl shadow-black/60">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 p-4 sm:p-5">
              <div className="flex min-w-0 gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-agent/30 bg-agent/15 text-agent">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-semibold text-white">
                      Setup your Codex
                    </h2>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs ${statusMeta.style}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">
                    Install Codex CLI when it is missing, then login from the
                    server terminal. This screen keeps the exact commands ready
                    for the backend automation runner.
                  </p>
                </div>
              </div>
              <button
                aria-label="Close Codex setup"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-400 transition hover:border-white/20 hover:text-white"
                onClick={() => dispatch(closeCodexSetup())}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-0 lg:grid-cols-[1fr_340px]">
              <div className="p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {setupSteps.map((step) => (
                    <StepCheck checks={checks} key={step.keyName} step={step} />
                  ))}
                </div>

                <div className="mt-5 flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-black/20 p-1">
                    {wizardSteps.map((step) => {
                      const Icon = step.icon
                      const active = setupStep === step.key

                      return (
                        <button
                          className={`inline-flex h-10 items-center justify-center gap-2 rounded-md px-3 text-xs font-medium transition sm:text-sm ${
                            active
                              ? 'bg-agent text-white'
                              : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                          }`}
                          key={step.key}
                          onClick={() => dispatch(setCodexSetupStep(step.key))}
                          type="button"
                        >
                          <Icon className="h-4 w-4" />
                          {step.label}
                        </button>
                      )
                    })}
                  </div>

                  <button
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition hover:border-agent hover:text-white"
                    disabled={statusLoading}
                    onClick={() => dispatch(checkCodexStatus())}
                    type="button"
                  >
                    {statusLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    Refresh status
                  </button>
                </div>

                {statusError && (
                  <div className="mt-4 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">
                    {statusError}
                  </div>
                )}

                <div className="mt-5">
                  {setupStep === 'install' && (
                    <div className="grid gap-4">
                      <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">
                              {cli.installed ? 'Codex CLI is installed' : 'Install Codex CLI'}
                            </p>
                            <p className="mt-2 text-sm leading-6 text-slate-400">
                              Run the install command on the same server where
                              Laravel will execute project automation commands.
                            </p>
                          </div>
                          <button
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold text-white transition hover:bg-[#6575F5] disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={cli.installed}
                            onClick={() => copyCommand('install', installCommand)}
                            type="button"
                          >
                            <Download className="h-4 w-4" />
                            {cli.installed ? 'Installed' : 'Copy install command'}
                          </button>
                        </div>
                      </div>

                      <CommandBlock
                        commandKey="install"
                        description="Global install command for the Codex CLI."
                        onCopy={copyCommand}
                        title="Install command"
                        value={installCommand}
                      />
                      <CommandBlock
                        commandKey="verify"
                        description="Run after install to confirm CLI version and local health."
                        onCopy={copyCommand}
                        title="Verify command"
                        value={verifyCommand}
                      />
                      <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">Agent QA tools</p>
                            <p className="mt-2 text-sm leading-6 text-slate-400">
                              Playwright lets Codex tasks run browser QA and screenshots without
                              reinstalling per project.
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-3 py-1 text-xs ${
                              tools.playwright?.installed
                                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                                : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                            }`}
                          >
                            {tools.playwright?.installed ? 'Ready' : 'Install needed'}
                          </span>
                        </div>
                        <div className="mt-4 grid gap-2 sm:grid-cols-2">
                          {[
                            ['Node', tools.node?.installed, tools.node?.binary],
                            ['npm', tools.npm?.installed, tools.npm?.binary],
                            ['Playwright', tools.playwright?.installed, tools.playwright?.version],
                            ['Browser cache', tools.playwrightBrowsers?.installed, tools.playwrightBrowsers?.status],
                          ].map(([label, ready, value]) => (
                            <div
                              className="rounded-lg border border-white/10 bg-black/20 p-3"
                              key={label}
                            >
                              <p className={ready ? 'text-emerald-300' : 'text-amber-300'}>
                                {ready ? 'Ready' : 'Missing'}
                              </p>
                              <p className="mt-1 text-xs text-slate-400">{label}</p>
                              {value && (
                                <p className="mt-1 truncate font-mono text-xs text-slate-500">
                                  {value}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                      <CommandBlock
                        commandKey="installTools"
                        description="Install shared browser QA tooling for all agent projects."
                        onCopy={copyCommand}
                        title="Install QA tools"
                        value={installToolsCommand}
                      />
                      <CommandBlock
                        commandKey="verifyTools"
                        description="Confirm Node, npm, and Playwright are available."
                        onCopy={copyCommand}
                        title="Verify QA tools"
                        value={verifyToolsCommand}
                      />
                    </div>
                  )}

                  {setupStep === 'login' && (
                    <div className="grid gap-4">
                      <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                        <p className="font-semibold text-white">
                          {cli.authenticated ? 'Codex is logged in' : 'Login to Codex'}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-slate-400">
                          First make sure the CLI is installed. Then run one of
                          these login commands in the server terminal.
                        </p>
                      </div>

                      {loginCommands.map((command) => (
                        <CommandBlock
                          commandKey={command.key}
                          description={command.description}
                          key={command.key}
                          onCopy={copyCommand}
                          title={command.title}
                          value={command.value}
                        />
                      ))}
                    </div>
                  )}

                  {setupStep === 'verify' && (
                    <div className="grid gap-4">
                      <CommandBlock
                        commandKey="loginStatus"
                        description="Check which login method is active."
                        onCopy={copyCommand}
                        title="Login status"
                        value={cli.commands.loginStatus}
                      />
                      <CommandBlock
                        commandKey="doctor"
                        description="Run health checks for install, auth, config, and runtime."
                        onCopy={copyCommand}
                        title="Codex doctor"
                        value="codex doctor --summary"
                      />

                      <div className="rounded-lg border border-white/10 bg-black/25 p-4">
                        <p className="text-sm font-medium text-white">
                          Current local status
                        </p>
                        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-md border border-white/10 bg-black p-3 text-xs leading-6 text-slate-300">
{`Installed: ${cli.installed ? 'yes' : 'no'}
Authenticated: ${cli.authenticated ? 'yes' : 'no'}
Binary: ${cli.binary || 'not found'}
Version: ${cli.version || 'not detected'}
Login: ${cli.loginStatus || 'not checked'}`}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>

                {copiedCommand && (
                  <p className="mt-4 text-sm text-emerald-300">
                    Command copied. Paste it in the backend/server terminal.
                  </p>
                )}
              </div>

              <aside className="border-t border-white/10 bg-white/[0.025] p-4 sm:p-5 lg:border-l lg:border-t-0">
                <h3 className="font-semibold text-white">Codex analytics</h3>
                <dl className="mt-4 space-y-3 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Connection</dt>
                    <dd className={cli.authenticated ? 'text-emerald-300' : 'text-amber-300'}>
                      {cli.authenticated ? 'Ready' : cli.installed ? 'Login needed' : 'Missing'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Version</dt>
                    <dd className="text-right">{cli.version || 'Unknown'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Binary</dt>
                    <dd className="max-w-44 truncate text-right">{cli.binary || 'Not found'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Weekly usage</dt>
                    <dd>{usageLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Session</dt>
                    <dd className="text-right">{usage.sessionUsage}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Mode</dt>
                    <dd className="text-right">{usage.availableMode}</dd>
                  </div>
                </dl>

                <div className="mt-6 rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-sm font-medium text-white">Next backend hook</p>
                  <p className="mt-2 text-sm leading-6 text-slate-400">
                    After login is confirmed, project pages can call backend
                    endpoints that run Codex inside each project tmux session.
                  </p>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default CodexSetupWidget
