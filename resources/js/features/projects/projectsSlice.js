import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import axios from 'axios'

export const fetchProjects = createAsyncThunk(
  'projects/fetchProjects',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axios.get('/api/projects')

      return response.data.projects
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || 'Unable to load projects from backend.',
      )
    }
  },
)

function slugify(value) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return slug || 'new-project'
}

function projectSlug(project) {
  return project.slug || slugify(project.name)
}

export const runProjectTask = createAsyncThunk(
  'projects/runProjectTask',
  async ({ project, task }, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/projects/run-task', {
        project_uid: project.projectUid,
        project_slug: projectSlug(project),
        task_id: task.id,
        title: task.title,
        model: task.model,
        reasoning: task.reasoning,
      })

      return {
        projectId: project.id,
        taskId: task.id,
        run: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        taskId: task.id,
        message: error.response?.data?.message || 'Unable to start task runner.',
      })
    }
  },
)

export const fetchProjectTaskDetail = createAsyncThunk(
  'projects/fetchProjectTaskDetail',
  async ({ project, task }, { rejectWithValue }) => {
    try {
      const response = await axios.get(
        `/api/projects/${project.projectUid}/tasks/${task.id}`,
        {
          params: {
            project_slug: projectSlug(project),
          },
        },
      )

      return {
        projectId: project.id,
        taskId: task.id,
        task: response.data.task,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        taskId: task.id,
        message: error.response?.data?.message || 'Unable to load task details.',
      })
    }
  },
)

export const deleteProjectTask = createAsyncThunk(
  'projects/deleteProjectTask',
  async ({ project, task }, { rejectWithValue }) => {
    try {
      const response = await axios.delete(
        `/api/projects/${project.projectUid}/tasks/${task.id}`,
        {
          data: {
            project_slug: projectSlug(project),
          },
        },
      )

      return {
        projectId: project.id,
        taskId: task.id,
        result: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        taskId: task.id,
        message: error.response?.data?.message || 'Unable to delete task.',
      })
    }
  },
)

export const deleteBackendProject = createAsyncThunk(
  'projects/deleteBackendProject',
  async ({ confirmation, project }, { rejectWithValue }) => {
    try {
      const response = await axios.delete(`/api/projects/${project.projectUid}`, {
        data: {
          project_slug: projectSlug(project),
          project_name: project.name,
          confirmation,
        },
      })

      return {
        projectId: project.id,
        result: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to delete project.',
      })
    }
  },
)

export const updateProjectConnection = createAsyncThunk(
  'projects/updateProjectConnection',
  async ({ form, project }, { rejectWithValue }) => {
    try {
      const response = await axios.patch(`/api/projects/${project.projectUid}/connection`, {
        project_slug: projectSlug(project),
        github_ssh_url: form.githubSshUrl,
        git_user_name: form.gitUserName,
        git_user_email: form.gitUserEmail,
      })

      return {
        projectId: project.id,
        project: response.data.project,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to update project connection.',
      })
    }
  },
)

export const fetchProjectResync = createAsyncThunk(
  'projects/fetchProjectResync',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.get(`/api/projects/${project.projectUid}/resync`, {
        params: {
          project_slug: projectSlug(project),
        },
      })

      return {
        projectId: project.id,
        resync: response.data.resync,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to load resync status.',
      })
    }
  },
)

export const toggleProjectResync = createAsyncThunk(
  'projects/toggleProjectResync',
  async ({ enabled, project }, { rejectWithValue }) => {
    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/resync/toggle`, {
        project_slug: projectSlug(project),
        enabled,
        interval_seconds: project.resync?.interval_seconds || 120,
      })

      return {
        projectId: project.id,
        resync: response.data.resync,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to update resync scheduler.',
      })
    }
  },
)

export const runProjectResync = createAsyncThunk(
  'projects/runProjectResync',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/resync/check`, {
        project_slug: projectSlug(project),
      })

      return {
        projectId: project.id,
        resync: response.data.resync,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to run project resync.',
      })
    }
  },
)

export const runProjectCommand = createAsyncThunk(
  'projects/runProjectCommand',
  async ({ command, project }, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/projects/terminal-command', {
        project_slug: projectSlug(project),
        command,
      })

      return {
        projectId: project.id,
        command,
        result: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        command,
        message: error.response?.data?.message || 'Unable to run terminal command.',
      })
    }
  },
)

export const refreshProjectTerminal = createAsyncThunk(
  'projects/refreshProjectTerminal',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.get('/api/projects/terminal-log', {
        params: {
          project_slug: projectSlug(project),
        },
      })

      return {
        projectId: project.id,
        data: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to refresh terminal logs.',
      })
    }
  },
)

export const fetchProjectTmuxLogs = createAsyncThunk(
  'projects/fetchProjectTmuxLogs',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.get('/api/projects/terminal-log', {
        params: {
          project_slug: projectSlug(project),
          include_activity: 1,
        },
      })

      return {
        projectId: project.id,
        data: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to refresh tmux logs.',
      })
    }
  },
)

export const clearProjectTerminal = createAsyncThunk(
  'projects/clearProjectTerminal',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/projects/terminal-clear', {
        project_slug: projectSlug(project),
      })

      return {
        projectId: project.id,
        data: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to clear terminal output.',
      })
    }
  },
)

export const fetchProjectGitStatus = createAsyncThunk(
  'projects/fetchProjectGitStatus',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.get(`/api/projects/${project.projectUid}/git-status`, {
        params: {
          project_slug: projectSlug(project),
        },
      })

      return {
        projectId: project.id,
        gitStatus: response.data.gitStatus,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to load git status.',
      })
    }
  },
)

export const commitProjectGitChanges = createAsyncThunk(
  'projects/commitProjectGitChanges',
  async ({ message, project }, { rejectWithValue }) => {
    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/git-commit`, {
        project_slug: projectSlug(project),
        message,
      })

      return {
        projectId: project.id,
        data: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to commit git changes.',
        details: error.response?.data?.details,
      })
    }
  },
)

export const clearProjectTmuxLogs = createAsyncThunk(
  'projects/clearProjectTmuxLogs',
  async ({ project }, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/projects/tmux-logs-clear', {
        project_slug: projectSlug(project),
      })

      return {
        projectId: project.id,
        data: response.data,
      }
    } catch (error) {
      return rejectWithValue({
        projectId: project.id,
        message: error.response?.data?.message || 'Unable to clear tmux logs.',
      })
    }
  },
)

const projectsSlice = createSlice({
  name: 'projects',
  initialState: {
    items: [],
    loading: false,
    error: null,
  },
  reducers: {
    createProject: (state, action) => {
      state.items.unshift(action.payload)
    },
    deleteProject: (state, action) => {
      state.items = state.items.filter((project) => project.id !== action.payload)
    },
    addTaskToProject: (state, action) => {
      const project = state.items.find((item) => item.id === action.payload.projectId)
      if (!project) return

      const maxSequence = project.tasks.reduce(
        (highest, task) => Math.max(highest, task.sequence || 0),
        0,
      )
      action.payload.task.sequence = action.payload.task.sequence || maxSequence + 1
      project.tasks.unshift(action.payload.task)
      project.queuedTasks = (project.queuedTasks || 0) + 1
      project.lastActivity = 'Just now'
      project.activityLogs.unshift(`Task queued: ${action.payload.task.title}`)

      if (action.payload.task.runnerCommand) {
        project.terminalLines.push(`$ ${action.payload.task.runnerCommand}`)
        project.terminalLines.push('task queued for Codex runner')
      }
    },
    appendTerminalCommand: (state, action) => {
      const project = state.items.find((item) => item.id === action.payload.projectId)
      if (!project) return

      project.terminalLines.push(`$ ${action.payload.command}`)
      project.terminalLines.push('command queued for backend runner')
    },
    refreshProjectLogs: (state, action) => {
      const project = state.items.find((item) => item.id === action.payload)
      if (!project) return

      project.lastLogRefresh = 'Just now'
      project.activityLogs.unshift(
        `tmux:${project.tmuxSession} refreshed latest activity output`,
      )
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProjects.pending, (state) => {
        state.loading = true
        state.error = null
      })
      .addCase(fetchProjects.fulfilled, (state, action) => {
        state.loading = false
        state.items = action.payload
      })
      .addCase(fetchProjects.rejected, (state, action) => {
        state.loading = false
        state.error = action.payload
      })
      .addCase(deleteBackendProject.fulfilled, (state, action) => {
        state.items = state.items.filter((project) => project.id !== action.payload.projectId)
      })
      .addCase(fetchProjectTaskDetail.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        const task = project?.tasks.find((item) => item.id === action.payload.taskId)
        if (!project || !task) return

        Object.assign(task, action.payload.task, {
          detailLoaded: true,
          detailError: null,
        })
      })
      .addCase(fetchProjectTaskDetail.rejected, (state, action) => {
        const { projectId, taskId, message } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        const task = project?.tasks.find((item) => item.id === taskId)
        if (!project || !task) return

        task.detailError = message
      })
      .addCase(deleteProjectTask.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        const task = project.tasks.find((item) => item.id === action.payload.taskId)
        project.tasks = project.tasks.filter((item) => item.id !== action.payload.taskId)
        project.queuedTasks = project.tasks.filter((item) => item.status === 'Queued').length
        project.completedTasks = project.tasks.filter((item) => item.status === 'Completed').length
        project.activityLogs.unshift(`Task deleted: ${task?.title || action.payload.taskId}`)
      })
      .addCase(deleteProjectTask.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`Task delete failed: ${message}`)
      })
      .addCase(deleteBackendProject.rejected, (state, action) => {
        state.error = action.payload?.message || 'Unable to delete project.'
      })
      .addCase(updateProjectConnection.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        Object.assign(project, action.payload.project)
        project.activityLogs.unshift('Project Git connection updated')
        project.terminalLines.push(`$ git remote set-url origin ${action.payload.project.githubSshUrl}`)
        project.terminalLines.push(`$ git config user.name "${action.payload.project.gitUserName}"`)
        project.terminalLines.push(`$ git config user.email "${action.payload.project.gitUserEmail}"`)
      })
      .addCase(updateProjectConnection.rejected, (state, action) => {
        state.error = action.payload?.message || 'Unable to update project connection.'
      })
      .addCase(fetchProjectResync.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.resync = action.payload.resync
      })
      .addCase(toggleProjectResync.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.resync = action.payload.resync
        project.activityLogs.unshift(action.payload.resync.message)
      })
      .addCase(runProjectResync.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.resync = action.payload.resync
        project.lastActivity = 'Just now'
        project.activityLogs.unshift(`Resync: ${action.payload.resync.message}`)
      })
      .addCase(runProjectResync.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`Resync failed: ${message}`)
      })
      .addCase(runProjectTask.pending, (state, action) => {
        const { project, task } = action.meta.arg
        const existingProject = state.items.find((item) => item.id === project.id)
        const existingTask = existingProject?.tasks.find((item) => item.id === task.id)

        if (existingTask) {
          existingTask.status = 'Running'
          existingTask.runError = null
        }
      })
      .addCase(runProjectTask.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        const task = project?.tasks.find((item) => item.id === action.payload.taskId)
        if (!project || !task) return

        task.status = 'Running'
        task.logPath = action.payload.run.log_path
        task.runnerCommand = action.payload.run.runner_command
        task.model = action.payload.run.model
        task.reasoning = action.payload.run.reasoning
        task.startedBy = action.payload.run.started_by
        task.startedAt = action.payload.run.started_at
        task.runError = null
        project.status = 'Running'
        project.statusTone = 'emerald'
        project.lastActivity = 'Just now'
        project.activityLogs.unshift(`Task runner started: ${task.title}`)
        project.terminalLines.push(`$ ${action.payload.run.runner_command}`)
        project.terminalLines.push(
          `runner started by ${action.payload.run.started_by}; log: ${action.payload.run.log_path}`,
        )
      })
      .addCase(runProjectTask.rejected, (state, action) => {
        const { projectId, taskId, message } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        const task = project?.tasks.find((item) => item.id === taskId)
        if (!project || !task) return

        task.status = 'Failed'
        task.runError = message
        project.activityLogs.unshift(`Task runner failed: ${message}`)
      })
      .addCase(runProjectCommand.pending, (state, action) => {
        const { command, project } = action.meta.arg
        const existingProject = state.items.find((item) => item.id === project.id)
        if (!existingProject) return

        existingProject.terminalLines.push(`$ ${command}`)
        existingProject.terminalLines.push('running command...')
      })
      .addCase(runProjectCommand.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.terminalLines = action.payload.result.terminalLines
        project.lastLogRefresh = 'Just now'
        project.activityLogs.unshift(
          `${action.payload.result.message} exit ${action.payload.result.exitCode}: ${action.payload.command}`,
        )
      })
      .addCase(runProjectCommand.rejected, (state, action) => {
        const { command, message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.terminalLines.push(`command failed: ${message}`)
        project.activityLogs.unshift(`Command failed: ${command}`)
      })
      .addCase(refreshProjectTerminal.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.terminalLines = action.payload.data.terminalLines
        project.lastLogRefresh = action.payload.data.lastLogRefresh
        if (action.payload.data.activityLogs?.length > 0) {
          project.activityLogs = Array.from(new Set([
            ...action.payload.data.activityLogs,
            ...project.activityLogs,
          ])).slice(0, 40)
        }
      })
      .addCase(refreshProjectTerminal.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`Refresh failed: ${message}`)
      })
      .addCase(fetchProjectTmuxLogs.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.terminalLines = action.payload.data.terminalLines
        project.activityLogs = action.payload.data.activityLogs || []
        project.lastLogRefresh = action.payload.data.lastLogRefresh
      })
      .addCase(fetchProjectTmuxLogs.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`tmux refresh failed: ${message}`)
      })
      .addCase(clearProjectTerminal.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.terminalLines = action.payload.data.terminalLines
        project.lastLogRefresh = action.payload.data.lastLogRefresh
        project.activityLogs = Array.from(new Set([
          ...action.payload.data.activityLogs,
          ...project.activityLogs,
        ])).slice(0, 40)
      })
      .addCase(clearProjectTerminal.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`Terminal clear failed: ${message}`)
      })
      .addCase(fetchProjectGitStatus.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.gitStatus = action.payload.gitStatus
        project.gitStatusError = null
      })
      .addCase(fetchProjectGitStatus.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.gitStatusError = message
      })
      .addCase(commitProjectGitChanges.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.gitStatus = action.payload.data.gitStatus
        project.terminalLines = action.payload.data.terminalLines
        project.lastLogRefresh = action.payload.data.lastLogRefresh
        project.activityLogs.unshift(action.payload.data.message)
        project.gitStatusError = null
      })
      .addCase(commitProjectGitChanges.rejected, (state, action) => {
        const { details, message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.gitStatusError = details || message
        project.activityLogs.unshift(`Git commit failed: ${message}`)
      })
      .addCase(clearProjectTmuxLogs.fulfilled, (state, action) => {
        const project = state.items.find((item) => item.id === action.payload.projectId)
        if (!project) return

        project.lastLogRefresh = action.payload.data.lastLogRefresh
        project.activityLogs = action.payload.data.activityLogs
      })
      .addCase(clearProjectTmuxLogs.rejected, (state, action) => {
        const { message, projectId } = action.payload || {}
        const project = state.items.find((item) => item.id === projectId)
        if (!project) return

        project.activityLogs.unshift(`tmux clear failed: ${message}`)
      })
  },
})

export const {
  addTaskToProject,
  appendTerminalCommand,
  createProject,
  deleteProject,
  refreshProjectLogs,
} = projectsSlice.actions

export default projectsSlice.reducer
