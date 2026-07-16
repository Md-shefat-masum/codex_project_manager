import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import axios from 'axios'

export const checkCodexStatus = createAsyncThunk(
  'codexSettings/checkCodexStatus',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axios.get('/api/codex/status')

      return response.data
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || 'Unable to check Codex CLI status.',
      )
    }
  },
)

const initialState = {
  isSetupOpen: false,
  isUsageOpen: false,
  autoPromptPending: true,
  connectionStatus: 'not_configured',
  statusLoading: false,
  statusError: null,
  copiedCommand: null,
  setupStep: 'install',
  checks: {
    cliInstalled: false,
    authConnected: false,
    workspaceReady: false,
    apiReady: false,
  },
  cli: {
    installed: false,
    authenticated: false,
    binary: null,
    version: null,
    loginStatus: 'Not checked yet.',
    commands: {
      install: 'npm install -g @openai/codex',
      installTools: 'npm install -g playwright && playwright install chromium',
      verify: 'codex --version && codex doctor --summary',
      verifyTools: 'node --version && npm --version && npx playwright --version',
      loginBrowser: 'codex login',
      loginDevice: 'codex login --device-auth',
      loginApiKey: 'printenv OPENAI_API_KEY | codex login --with-api-key',
      loginStatus: 'codex login status',
    },
  },
  tools: {
    node: { installed: false, binary: null },
    npm: { installed: false, binary: null },
    playwright: { installed: false, version: null },
    playwrightBrowsers: { installed: false, status: 'Not checked yet.' },
  },
  form: {
    cliCommand: 'codex',
    codexHome: '~/.codex',
    authMethod: 'chatgpt',
    profile: 'default',
    apiKeyLabel: '',
  },
  usage: {
    currentModel: 'Not selected',
    reasoning: 'Auto',
    sessionUsage: '0 tokens',
    availableMode: 'Setup required',
    weeklyRemainingPercent: null,
    weeklyRemainingLabel: 'Open /usage in Codex CLI',
    rateLimitLabel: 'Run codex, then /status',
    resetLabel: 'Not checked',
    raw: 'Usage details are not loaded yet.',
    lastCheckedAt: null,
  },
}

const codexSettingsSlice = createSlice({
  name: 'codexSettings',
  initialState,
  reducers: {
    openCodexSetup: (state) => {
      state.isSetupOpen = true
      state.autoPromptPending = false
    },
    closeCodexSetup: (state) => {
      state.isSetupOpen = false
      state.autoPromptPending = false
    },
    openCodexUsage: (state) => {
      state.isUsageOpen = true
    },
    closeCodexUsage: (state) => {
      state.isUsageOpen = false
    },
    setCodexSetupStep: (state, action) => {
      state.setupStep = action.payload
    },
    setCopiedCommand: (state, action) => {
      state.copiedCommand = action.payload
    },
    updateCodexSetupField: (state, action) => {
      const { field, value } = action.payload
      state.form[field] = value
    },
    runMockConnectionCheck: (state) => {
      state.connectionStatus = 'checking'
      state.checks.cliInstalled = true
      state.checks.workspaceReady = true
    },
    completeMockCodexSetup: (state) => {
      state.connectionStatus = 'connected'
      state.checks.cliInstalled = true
      state.checks.authConnected = true
      state.checks.workspaceReady = true
      state.checks.apiReady = true
      state.usage.currentModel = 'GPT-5.6'
      state.usage.reasoning = 'Auto'
      state.usage.sessionUsage = '12.4k tokens'
      state.usage.availableMode = 'CLI + API connected'
      state.isSetupOpen = false
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(checkCodexStatus.pending, (state) => {
        state.statusLoading = true
        state.statusError = null
        state.connectionStatus = 'checking'
      })
      .addCase(checkCodexStatus.fulfilled, (state, action) => {
        const data = action.payload

        state.statusLoading = false
        state.cli = {
          ...state.cli,
          ...data,
          commands: {
            ...state.cli.commands,
            ...data.commands,
          },
        }
        state.tools = {
          ...state.tools,
          ...data.tools,
        }
        state.checks.cliInstalled = data.installed
        state.checks.authConnected = data.authenticated
        state.checks.workspaceReady = data.installed
        state.checks.apiReady = data.authenticated
        state.connectionStatus = data.authenticated
          ? 'connected'
          : data.installed
            ? 'not_configured'
            : 'not_configured'
        state.setupStep = data.installed ? 'login' : 'install'
        state.usage.currentModel = data.installed ? 'Codex CLI ready' : 'Not selected'
        state.usage.reasoning = 'Auto'
        state.usage.sessionUsage = data.authenticated ? 'Session available' : 'No active session'
        state.usage.availableMode = data.authenticated
          ? 'CLI authenticated'
          : data.installed
            ? 'CLI installed, login required'
            : 'Install required'
        state.usage.weeklyRemainingPercent = data.usage?.weeklyRemainingPercent ?? null
        state.usage.weeklyRemainingLabel =
          data.usage?.weeklyRemainingLabel || 'Open /usage in Codex CLI'
        state.usage.rateLimitLabel = data.usage?.rateLimitLabel || 'Run codex, then /status'
        state.usage.resetLabel = data.usage?.resetLabel || 'Not available'
        state.usage.raw = data.usage?.raw || 'No usage output captured.'
        state.usage.lastCheckedAt = data.usage?.lastCheckedAt || null

        if (state.autoPromptPending) {
          state.isSetupOpen = !data.authenticated
          state.autoPromptPending = false
        }
      })
      .addCase(checkCodexStatus.rejected, (state, action) => {
        state.statusLoading = false
        state.statusError = action.payload
        state.connectionStatus = 'not_configured'
      })
  },
})

export const {
  closeCodexUsage,
  closeCodexSetup,
  completeMockCodexSetup,
  openCodexSetup,
  openCodexUsage,
  runMockConnectionCheck,
  setCodexSetupStep,
  setCopiedCommand,
  updateCodexSetupField,
} = codexSettingsSlice.actions

export default codexSettingsSlice.reducer
