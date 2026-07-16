import { useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Loader2,
  MessageSquare,
  Mic,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
} from 'lucide-react'
import {
  addTaskToProject,
  fetchProjectTaskDetail,
  runProjectTask,
} from '../features/projects/projectsSlice'

function buildDraftKey(projectId) {
  return `agent-console:task-draft:${projectId}`
}

const defaultTaskModel = 'gpt-5.5'
const defaultReasoningEffort = 'medium'

const taskModelOptions = [
  { label: 'GPT-5.6 Sol', value: 'gpt-5.6-sol' },
  { label: 'GPT-5.6 Terra', value: 'gpt-5.6-terra' },
  { label: 'GPT-5.6 Luna', value: 'gpt-5.6-luna' },
  { label: 'GPT-5.5', value: 'gpt-5.5' },
  { label: 'GPT-5.4', value: 'gpt-5.4' },
  { label: 'GPT-5.4 Mini', value: 'gpt-5.4-mini' },
  { label: 'GPT-5.3 Codex Spark', value: 'gpt-5.3-codex-spark' },
]

const reasoningOptions = [
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
  { label: 'Extra High', value: 'xhigh' },
  { label: 'Max', value: 'max' },
  { label: 'Ultra', value: 'ultra' },
]

function slugify(value) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return slug || 'new-project'
}

function createTaskTitle(prompt) {
  const clean = prompt
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s:/.-]/g, '')
    .trim()

  if (!clean) return 'Detailed Codex task'

  return clean.length > 72 ? `${clean.slice(0, 69).trim()}...` : clean
}

function createCodexDraftResponse(prompt, previousMarkdown) {
  const hasContext = previousMarkdown.trim().length > 0
  const title = createTaskTitle(prompt)

  return `# ${title}

## User Request
${prompt.trim() || 'No request written yet.'}

## Codex Interpretation
${hasContext ? 'I reviewed the previous markdown context and refined the task plan.' : 'I converted the request into a structured implementation task.'}

## Scope
- Read the current project files before editing.
- Identify the smallest implementation path.
- Keep the change scoped to this project task.
- Preserve existing UI, routing, and responsive behavior.
- Update tests or verification notes when the task changes behavior.

## Acceptance Criteria
- The requested behavior works from the project page.
- The task can be verified with build/test or a browser check.
- No unrelated project data is removed.
- A short completion summary is added to the task log.

## Runner Instructions
- Save this markdown as the prompt payload.
- Pass the full markdown into Codex as task context.
- Execute inside this project's workspace and tmux session.
`
}

function getTaskTitle(markdown) {
  const heading = markdown
    .split('\n')
    .find((line) => line.startsWith('# '))
    ?.replace(/^# /, '')
    .trim()

  return heading || 'Detailed Codex task'
}

function renderMarkdownPreview(markdown) {
  if (!markdown.trim()) {
    return (
      <div className="grid min-h-[420px] place-items-center rounded-lg border border-dashed border-white/10 bg-black/20 p-6 text-center text-sm leading-6 text-slate-500">
        Markdown preview will appear here after Codex drafts a task plan.
      </div>
    )
  }

  return (
    <div className="min-h-[420px] overflow-auto rounded-lg border border-line bg-black/30 px-4 py-4 text-sm leading-6 text-slate-200 lg:min-h-[620px]">
      {markdown.split('\n').map((line, index) => {
        if (line.startsWith('# ')) {
          return (
            <h1 className="mb-4 mt-2 text-2xl font-semibold text-white" key={index}>
              {line.replace(/^# /, '')}
            </h1>
          )
        }
        if (line.startsWith('## ')) {
          return (
            <h2 className="mb-2 mt-5 text-lg font-semibold text-agent" key={index}>
              {line.replace(/^## /, '')}
            </h2>
          )
        }
        if (line.startsWith('- ')) {
          return (
            <div className="ml-2 flex gap-2 py-1 text-slate-300" key={index}>
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-agent" />
              <span>{line.replace(/^- /, '')}</span>
            </div>
          )
        }
        if (line.trim() === '---') {
          return <div className="my-5 border-t border-white/10" key={index} />
        }
        if (!line.trim()) {
          return <div className="h-3" key={index} />
        }
        return (
          <p className="py-1 text-slate-300" key={index}>
            {line}
          </p>
        )
      })}
    </div>
  )
}

function ProjectTaskComposerPage() {
  const { project } = useOutletContext()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const draftKey = useMemo(() => buildDraftKey(project.id), [project.id])
  const retaskId = searchParams.get('retask')
  const reviewId = searchParams.get('review')
  const retaskSource = useMemo(
    () => project.tasks.find((task) => task.id === retaskId),
    [project.tasks, retaskId],
  )
  const reviewSource = useMemo(
    () => project.tasks.find((task) => task.id === reviewId),
    [project.tasks, reviewId],
  )
  const [chatInput, setChatInput] = useState('')
  const [markdown, setMarkdown] = useState('')
  const [messages, setMessages] = useState([])
  const [model, setModel] = useState(defaultTaskModel)
  const [reasoning, setReasoning] = useState(defaultReasoningEffort)
  const [draftHydrated, setDraftHydrated] = useState(false)
  const [editorMode, setEditorMode] = useState('edit')
  const [isChatting, setIsChatting] = useState(false)
  const [chatError, setChatError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitMode, setSubmitMode] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [savedAt, setSavedAt] = useState('Not saved yet')
  const [copiedMarkdown, setCopiedMarkdown] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const [voiceRecording, setVoiceRecording] = useState(false)
  const [voiceInterim, setVoiceInterim] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const recognitionRef = useRef(null)
  const runningTask = project.tasks.find((task) => task.status === 'Running')

  useEffect(() => {
    const saved = localStorage.getItem(draftKey)
    if (!saved) {
      setDraftHydrated(true)
      return
    }

    try {
      const parsed = JSON.parse(saved)
      setChatInput(parsed.chatInput || '')
      setMarkdown(parsed.markdown || '')
      setMessages(parsed.messages || [])
      setModel(parsed.model || defaultTaskModel)
      setReasoning(parsed.reasoning || defaultReasoningEffort)
    } catch {
      localStorage.removeItem(draftKey)
    } finally {
      setDraftHydrated(true)
    }
  }, [draftKey])

  useEffect(() => {
    setVoiceSupported(
      typeof window !== 'undefined' &&
        Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    )

    return () => {
      recognitionRef.current?.stop?.()
    }
  }, [])

  useEffect(() => {
    if (!draftHydrated || !retaskSource) return
    if (!retaskSource.markdownPlan && !retaskSource.detailLoaded) {
      dispatch(fetchProjectTaskDetail({ project, task: retaskSource }))
      return
    }

    const sourceMarkdown = retaskSource.markdownPlan || ''
    setModel(retaskSource.model || defaultTaskModel)
    setReasoning(retaskSource.reasoning || defaultReasoningEffort)
    setMarkdown(`${sourceMarkdown.trim()}

---

## Retask Notes
- This task was recreated from \`${retaskSource.title}\`.
- Review and update the plan before submitting it as a new queued task.
`)
    setChatInput('')
    setMessages([
      {
        role: 'user',
        content: `Retask from completed task: ${retaskSource.title}`,
      },
      {
        role: 'codex',
        content: 'Loaded the previous task markdown into the editor for review.',
      },
    ])
    setSavedAt('Retask loaded from previous task')
    setSearchParams({}, { replace: true })
  }, [dispatch, draftHydrated, project, retaskSource, setSearchParams])

  useEffect(() => {
    if (!draftHydrated || !reviewSource) return
    if (!reviewSource.markdownPlan && !reviewSource.detailLoaded) {
      dispatch(fetchProjectTaskDetail({ project, task: reviewSource }))
      return
    }

    const sourceMarkdown = reviewSource.markdownPlan || ''
    const reviewMarkdown = `# Code Review: ${reviewSource.title}

## Review Target
- **Task:** ${reviewSource.title}
- **Task ID:** \`${reviewSource.id}\`
- **Sequence:** ${reviewSource.sequence || 'N/A'}
- **Status:** ${reviewSource.status}
- **Project:** ${project.name}
- **Workspace:** \`${project.directoryPath}\`

## Original Task Context
${sourceMarkdown.trim() || 'Original markdown was not loaded.'}

---

## Review Objective
Review the implementation produced for this task. Do not re-implement the original feature unless a bug is found.

## Review Checklist
- Inspect the git diff and changed files related to this task.
- Run the smallest useful verification commands for this project.
- Use browser/Playwright QA when the task affects UI or visual behavior.
- Identify bugs, regressions, missing edge cases, or unclear behavior.
- If fixes are needed, make scoped fixes and verify them.
- If no issues are found, add a concise review note with the commands/checks performed.

## Expected Output
- Summary of what was reviewed.
- Findings ordered by severity.
- Verification commands and results.
- Any fixes made during the review.
`

    setModel(reviewSource.model || defaultTaskModel)
    setReasoning('high')
    setMarkdown(reviewMarkdown)
    setChatInput('')
    setMessages([
      {
        role: 'user',
        content: `Create a code review task for: ${reviewSource.title}`,
      },
      {
        role: 'codex',
        content: 'Prepared a review-focused task plan in the markdown editor.',
      },
    ])
    setSavedAt('Code review draft prepared')
    setSearchParams({}, { replace: true })
  }, [dispatch, draftHydrated, project, reviewSource, setSearchParams])

  useEffect(() => {
    if (!draftHydrated) return

    const hasDraft =
      chatInput.trim() ||
      markdown.trim() ||
      messages.length > 0 ||
      model !== defaultTaskModel ||
      reasoning !== defaultReasoningEffort
    if (!hasDraft) {
      localStorage.removeItem(draftKey)
      return
    }

    const payload = JSON.stringify({ chatInput, markdown, messages, model, reasoning })
    localStorage.setItem(draftKey, payload)
    setSavedAt('Saved locally just now')
  }, [chatInput, draftHydrated, draftKey, markdown, messages, model, reasoning])

  const sendMessage = async () => {
    if (!chatInput.trim() || isChatting) return

    const userMessage = chatInput.trim()
    const projectSlug = project.slug || slugify(project.name)
    const nextMessages = [...messages, { role: 'user', content: userMessage }]
    setMessages(nextMessages)
    setChatInput('')
    setChatError('')
    setIsChatting(true)

    try {
      const response = await axios.post('/api/projects/task-chat', {
        project_uid: project.projectUid,
        project_slug: projectSlug,
        message: userMessage,
        markdown,
        conversation: messages,
        model,
        reasoning,
      })

      const codexAnswer = response.data.answer || 'Codex returned an empty response.'
      setMessages([...nextMessages, { role: 'codex', content: codexAnswer }])
      setMarkdown(response.data.markdown || codexAnswer)
      setSavedAt('Updated from Codex chat')
    } catch (error) {
      const message =
        error.response?.data?.output ||
        error.response?.data?.message ||
        'Codex could not finish this response.'
      setChatError(message)
      setMessages([
        ...nextMessages,
        {
          role: 'codex',
          content: `Unable to update the markdown plan.\n\n${message}`,
        },
      ])
    } finally {
      setIsChatting(false)
    }
  }

  const clearDraft = () => {
    setChatInput('')
    setMarkdown('')
    setMessages([])
    setModel(defaultTaskModel)
    setReasoning(defaultReasoningEffort)
    setChatError('')
    localStorage.removeItem(draftKey)
    setSavedAt('Draft cleared')
  }

  const submitTask = async ({ runAfterSave = false } = {}) => {
    if (!markdown.trim()) return

    setIsSubmitting(true)
    setSubmitMode(runAfterSave ? 'run' : 'queue')
    setSubmitError('')

    const taskId = `${project.id}-task-${Date.now()}`
    const title = getTaskTitle(markdown)
    const projectSlug = project.slug || slugify(project.name)

    try {
      const response = await axios.post('/api/projects/task-file', {
        project_uid: project.projectUid,
        project_slug: projectSlug,
        task_id: taskId,
        title,
        markdown,
        conversation: messages,
        model,
        reasoning,
      })

      const savedTaskId = response.data.taskId || taskId
      const task = {
        id: savedTaskId,
        title,
        status: 'Queued',
        priority: 'High',
        agent: 'Codex Agent 01',
        createdAt: 'Just now',
        summary: markdown.replace(/[#*_`>-]/g, '').trim().slice(0, 160),
        markdownPlan: markdown,
        detailLoaded: true,
        hasMarkdownPlan: true,
        sequence: response.data.sequence,
        model,
        reasoning,
        taskPath: response.data.taskPath,
        conversationPath: response.data.conversationPath,
        runnerCommand: response.data.runnerCommand,
      }

      dispatch(addTaskToProject({ projectId: project.id, task }))

      if (runAfterSave && !runningTask) {
        await dispatch(runProjectTask({ project, task })).unwrap()
      }

      clearDraft()
      navigate('../tasks')
    } catch (error) {
      setSubmitError(
        error.response?.data?.message ||
          error.message ||
          'Unable to save this task markdown file.',
      )
    } finally {
      setIsSubmitting(false)
      setSubmitMode('')
    }
  }

  const copyMarkdown = async () => {
    if (!markdown.trim()) return

    try {
      await navigator.clipboard.writeText(markdown)
      setCopiedMarkdown(true)
      window.setTimeout(() => setCopiedMarkdown(false), 1600)
    } catch {
      setSubmitError('Unable to copy markdown to clipboard.')
    }
  }

  const startVoiceInput = (event) => {
    event.preventDefault()
    if (isChatting || voiceRecording) return

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not available in this browser.')
      return
    }

    setVoiceError('')
    setVoiceInterim('')

    const recognition = new SpeechRecognition()
    recognition.lang = 'bn-BD'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setVoiceRecording(true)
      setVoiceInterim('Listening...')
    }

    recognition.onresult = (resultEvent) => {
      let finalText = ''
      let interimText = ''

      for (let index = resultEvent.resultIndex; index < resultEvent.results.length; index += 1) {
        const transcript = resultEvent.results[index][0]?.transcript || ''
        if (resultEvent.results[index].isFinal) {
          finalText += transcript
        } else {
          interimText += transcript
        }
      }

      if (finalText.trim()) {
        setChatInput((current) => {
          const separator = current.trim() ? '\n' : ''
          return `${current}${separator}${finalText.trim()}`
        })
      }

      setVoiceInterim(interimText.trim())
    }

    recognition.onerror = (errorEvent) => {
      const message =
        errorEvent.error === 'not-allowed'
          ? 'Microphone permission was blocked.'
          : `Voice input stopped: ${errorEvent.error || 'unknown error'}`
      setVoiceError(message)
    }

    recognition.onend = () => {
      setVoiceRecording(false)
      setVoiceInterim('')
      recognitionRef.current = null
    }

    recognitionRef.current = recognition
    event.currentTarget.setPointerCapture?.(event.pointerId)
    try {
      recognition.start()
    } catch (error) {
      recognitionRef.current = null
      setVoiceRecording(false)
      setVoiceInterim('')
      setVoiceError(error?.message || 'Unable to start voice input.')
    }
  }

  const stopVoiceInput = (event) => {
    event.preventDefault()
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    } catch {
      // Pointer capture can already be released by the browser.
    }
    recognitionRef.current?.stop?.()
  }

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-agent" />
            <h2 className="font-semibold">Task Conversation</h2>
          </div>
          <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-400">
            Context builder
          </span>
        </div>
        <p className="mb-4 text-sm leading-6 text-slate-400">
          Write the full task idea here. Each Codex response updates the markdown
          plan, and the whole markdown stays as context for the next message.
        </p>
        {retaskSource && (
          <div className="mb-4 rounded-lg border border-agent/30 bg-agent/10 p-3 text-sm leading-6 text-agent">
            Retask loaded from: {retaskSource.title}
          </div>
        )}

        <div className="mb-4 grid gap-3 rounded-lg border border-white/10 bg-black/20 p-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-xs uppercase tracking-wide text-slate-500">
              Chat model
            </span>
            <select
              className="h-11 min-w-0 w-full rounded-lg border border-line bg-panel px-3 text-sm text-white outline-none focus:border-agent"
              disabled={isChatting}
              onChange={(event) => setModel(event.target.value)}
              value={model}
            >
              {taskModelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs uppercase tracking-wide text-slate-500">
              Reasoning
            </span>
            <select
              className="h-11 min-w-0 w-full rounded-lg border border-line bg-panel px-3 text-sm text-white outline-none focus:border-agent"
              disabled={isChatting}
              onChange={(event) => setReasoning(event.target.value)}
              value={reasoning}
            >
              {reasoningOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mb-4 max-h-80 space-y-3 overflow-auto rounded-lg border border-white/10 bg-black/20 p-3">
          {messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/10 p-4 text-sm leading-6 text-slate-500">
              No conversation yet. Start by describing the task in detail.
            </div>
          ) : (
            messages.map((message, index) => (
              <div
                className={`rounded-lg p-3 text-sm leading-6 ${
                  message.role === 'user'
                    ? 'bg-agent/15 text-white'
                    : 'bg-white/[0.045] text-slate-300'
                }`}
                key={`${message.role}-${index}`}
              >
                <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wide text-slate-500">
                  {message.role === 'codex' && <Bot className="h-3.5 w-3.5" />}
                  {message.role}
                </div>
                <div className="whitespace-pre-wrap">{message.content}</div>
              </div>
            ))
          )}
          {isChatting && (
            <div className="rounded-lg bg-white/[0.045] p-3 text-sm leading-6 text-slate-300">
              <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wide text-slate-500">
                <Bot className="h-3.5 w-3.5" />
                codex
              </div>
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-agent" />
                Thinking with {model} / {reasoning}...
              </div>
            </div>
          )}
        </div>

        {chatError && (
          <div className="mb-4 flex gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm leading-6 text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="whitespace-pre-wrap">{chatError}</span>
          </div>
        )}

        <label className="block">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="block text-sm text-slate-300">Message to Codex</span>
            <button
              aria-label="Hold to dictate message"
              className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-sm transition ${
                voiceRecording
                  ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-100'
                  : 'border-white/10 text-slate-300 hover:border-agent/40 hover:text-white'
              } disabled:cursor-not-allowed disabled:opacity-50`}
              disabled={isChatting}
              onPointerCancel={stopVoiceInput}
              onPointerDown={startVoiceInput}
              onPointerUp={stopVoiceInput}
              title={voiceSupported ? 'Hold to dictate' : 'Voice input may not be available'}
              type="button"
            >
              <Mic className={`h-4 w-4 ${voiceRecording ? 'animate-pulse text-emerald-200' : ''}`} />
              {voiceRecording ? 'Listening' : 'Voice'}
            </button>
          </div>
          <textarea
            className="min-h-48 w-full resize-y rounded-lg border border-line bg-black/20 px-3 py-3 text-sm leading-6 outline-none placeholder:text-slate-600 focus:border-agent"
            disabled={isChatting}
            onChange={(event) => setChatInput(event.target.value)}
            placeholder="Explain the task in detail..."
            value={chatInput}
          />
        </label>

        {(voiceRecording || voiceInterim || voiceError) && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-sm leading-6 ${
              voiceError
                ? 'border-rose-400/30 bg-rose-400/10 text-rose-100'
                : 'border-emerald-400/25 bg-emerald-400/10 text-emerald-100'
            }`}
          >
            {voiceError || voiceInterim || 'Listening...'}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <button
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!chatInput.trim() || isChatting}
            onClick={sendMessage}
            type="button"
          >
            {isChatting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {isChatting ? 'Thinking...' : 'Send to Codex'}
          </button>
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={
              isChatting ||
              (!chatInput.trim() &&
                !markdown.trim() &&
                messages.length === 0 &&
                model === defaultTaskModel &&
                reasoning === defaultReasoningEffort)
            }
            onClick={clearDraft}
            type="button"
          >
            <RotateCcw className="h-4 w-4" />
            Clear
          </button>
        </div>
      </section>

      <section className="min-w-0 rounded-lg border border-white/10 bg-panel p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-agent" />
            <div>
              <h2 className="font-semibold">Markdown Task Plan</h2>
              <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savedAt}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-black/20 p-1">
              <button
                className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-sm ${
                  editorMode === 'edit' ? 'bg-agent text-white' : 'text-slate-400'
                }`}
                onClick={() => setEditorMode('edit')}
                type="button"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>
              <button
                className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-sm ${
                  editorMode === 'preview' ? 'bg-agent text-white' : 'text-slate-400'
                }`}
                onClick={() => setEditorMode('preview')}
                type="button"
              >
                <Eye className="h-4 w-4" />
                Preview
              </button>
            </div>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!markdown.trim()}
              onClick={copyMarkdown}
              type="button"
            >
              <Copy className="h-4 w-4" />
              {copiedMarkdown ? 'Copied' : 'Copy'}
            </button>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-agent px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!markdown.trim() || isSubmitting}
              onClick={() => submitTask()}
              type="button"
            >
              {isSubmitting && submitMode === 'queue' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {isSubmitting && submitMode === 'queue' ? 'Saving task...' : 'Add to Queue'}
            </button>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-emerald-300/30 bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-100 transition hover:border-emerald-300/60 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!markdown.trim() || isSubmitting}
              onClick={() => submitTask({ runAfterSave: true })}
              title={
                runningTask
                  ? `Will be queued only. Running now: ${runningTask.title}`
                  : 'Save this task and start the runner'
              }
              type="button"
            >
              {isSubmitting && submitMode === 'run' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isSubmitting && submitMode === 'run' ? 'Starting...' : 'Submit and Run'}
            </button>
          </div>
        </div>

        {runningTask && (
          <div className="mb-4 rounded-lg border border-amber-400/25 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
            Runner busy with <span className="font-semibold text-white">{runningTask.title}</span>.
            Submit and Run will save the new task to queue without starting another runner.
          </div>
        )}

        {submitError && (
          <div className="mb-4 flex gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {submitError}
          </div>
        )}

        <div className="mb-4 grid gap-3 rounded-lg border border-white/10 bg-black/20 p-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-xs uppercase tracking-wide text-slate-500">
              Model
            </span>
            <select
              className="h-11 min-w-0 w-full rounded-lg border border-line bg-panel px-3 text-sm text-white outline-none focus:border-agent"
              onChange={(event) => setModel(event.target.value)}
              value={model}
            >
              {taskModelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs uppercase tracking-wide text-slate-500">
              Reasoning
            </span>
            <select
              className="h-11 min-w-0 w-full rounded-lg border border-line bg-panel px-3 text-sm text-white outline-none focus:border-agent"
              onChange={(event) => setReasoning(event.target.value)}
              value={reasoning}
            >
              {reasoningOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {editorMode === 'edit' ? (
          <textarea
            className="min-h-[420px] w-full resize-y rounded-lg border border-line bg-black/30 px-4 py-4 font-mono text-sm leading-6 text-slate-100 outline-none placeholder:text-slate-600 focus:border-agent lg:min-h-[620px]"
            onChange={(event) => setMarkdown(event.target.value)}
            placeholder="# Task Plan\n\nWrite or generate the final task markdown here..."
            value={markdown}
          />
        ) : (
          renderMarkdownPreview(markdown)
        )}
      </section>
    </div>
  )
}

export default ProjectTaskComposerPage
