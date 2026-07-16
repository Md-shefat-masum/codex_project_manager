import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'
import CodeMirror from '@uiw/react-codemirror'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { php } from '@codemirror/lang-php'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clipboard,
  CopyPlus,
  Edit3,
  File,
  FilePlus2,
  Folder,
  FolderOpen,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react'

function projectSlug(project) {
  return project.slug || project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function parentPath(path) {
  if (!path || !path.includes('/')) return ''
  return path.split('/').slice(0, -1).join('/')
}

function updateTreeChildren(nodes, path, children) {
  if (path === '') return children

  return nodes.map((node) => {
    if (node.path === path) {
      return { ...node, children }
    }

    if (node.children) {
      return { ...node, children: updateTreeChildren(node.children, path, children) }
    }

    return node
  })
}

function markDirectoryExpanded(expanded, path, value) {
  return { ...expanded, [path || '__root__']: value }
}

function isExpanded(expanded, path) {
  return expanded[path || '__root__'] === true
}

function languageExtensions(path) {
  const extension = path.split('.').pop()?.toLowerCase()

  if (['html', 'htm', 'blade.php'].some((item) => path.endsWith(item))) return [html()]
  if (['css', 'scss', 'sass', 'less'].includes(extension)) return [css()]
  if (['js', 'jsx', 'mjs', 'cjs'].includes(extension)) return [javascript({ jsx: true })]
  if (['ts', 'tsx'].includes(extension)) return [javascript({ jsx: extension === 'tsx', typescript: true })]
  if (extension === 'json') return [json()]
  if (['md', 'markdown'].includes(extension)) {
    return [markdown({ base: markdownLanguage })]
  }
  if (['php', 'phtml'].includes(extension) || path.endsWith('.blade.php')) return [php()]

  return [javascript({ jsx: true })]
}

function FileTreeNode({
  copiedPath,
  depth = 0,
  expanded,
  loadingPath,
  node,
  onCopy,
  onOpenDirectory,
  onOpenFile,
  selectedPath,
}) {
  const isDirectory = node.type === 'directory'
  const open = isExpanded(expanded, node.path)
  const active = selectedPath === node.path

  return (
    <div>
      <div
        className={`group flex min-w-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition ${
          active ? 'bg-agent/20 text-white' : 'text-slate-300 hover:bg-white/[0.045] hover:text-white'
        }`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
      >
        <button
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => (isDirectory ? onOpenDirectory(node) : onOpenFile(node))}
          type="button"
        >
          {isDirectory ? (
            <>
              {loadingPath === node.path ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-agent" />
              ) : (
                <ChevronRight className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-90' : ''}`} />
              )}
              {open ? (
                <FolderOpen className="h-4 w-4 shrink-0 text-agent" />
              ) : (
                <Folder className="h-4 w-4 shrink-0 text-agent" />
              )}
            </>
          ) : (
            <>
              <span className="h-4 w-4 shrink-0" />
              <File className="h-4 w-4 shrink-0 text-slate-500" />
            </>
          )}
          <span className="truncate">{node.name}</span>
        </button>
        <button
          aria-label={`Copy ${node.path || node.name} path`}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-500 opacity-100 hover:bg-white/10 hover:text-white sm:opacity-0 sm:group-hover:opacity-100"
          onClick={() => onCopy(node.path)}
          type="button"
        >
          {copiedPath === node.path ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
          ) : (
            <Clipboard className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {isDirectory && open && node.children && (
        <div className="mt-1 space-y-1">
          {node.children.map((child) => (
            <FileTreeNode
              copiedPath={copiedPath}
              depth={depth + 1}
              expanded={expanded}
              key={child.path}
              loadingPath={loadingPath}
              node={child}
              onCopy={onCopy}
              onOpenDirectory={onOpenDirectory}
              onOpenFile={onOpenFile}
              selectedPath={selectedPath}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ProjectFilesPage() {
  const { project } = useOutletContext()
  const slug = useMemo(() => projectSlug(project), [project])
  const [tree, setTree] = useState([])
  const [expanded, setExpanded] = useState({ __root__: true })
  const [loadingPath, setLoadingPath] = useState(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [editorValue, setEditorValue] = useState('')
  const [savedValue, setSavedValue] = useState('')
  const [newFilePath, setNewFilePath] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [copiedPath, setCopiedPath] = useState('')
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [renameMode, setRenameMode] = useState(false)
  const [renamePath, setRenamePath] = useState('')
  const [duplicateMode, setDuplicateMode] = useState(false)
  const [duplicatePath, setDuplicatePath] = useState('')

  const dirty = selectedFile && editorValue !== savedValue

  const loadDirectory = useCallback(
    async (path = '') => {
      setLoadingPath(path)
      setError('')

      try {
        const response = await axios.get(`/api/projects/${project.projectUid}/files/tree`, {
          params: {
            project_slug: slug,
            path,
          },
        })
        setTree((current) => updateTreeChildren(current, path, response.data.children))
        setExpanded((current) => markDirectoryExpanded(current, path, true))
      } catch (requestError) {
        setError(requestError.response?.data?.message || 'Unable to load project files.')
      } finally {
        setLoadingPath(null)
      }
    },
    [project.projectUid, slug],
  )

  useEffect(() => {
    loadDirectory('')
  }, [loadDirectory])

  const openDirectory = async (node) => {
    if (isExpanded(expanded, node.path)) {
      setExpanded((current) => markDirectoryExpanded(current, node.path, false))
      return
    }

    if (node.children) {
      setExpanded((current) => markDirectoryExpanded(current, node.path, true))
      return
    }

    await loadDirectory(node.path)
  }

  const openFile = async (node) => {
    setLoadingPath(node.path)
    setError('')

    try {
      const response = await axios.get(`/api/projects/${project.projectUid}/files/read`, {
        params: {
          project_slug: slug,
          path: node.path,
        },
      })
      setSelectedFile(response.data.file)
      setEditorValue(response.data.file.content)
      setSavedValue(response.data.file.content)
      setStatus(`Opened ${response.data.file.path}`)
      setNewFilePath('')
      setRenameMode(false)
      setDuplicateMode(false)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to open this file.')
    } finally {
      setLoadingPath(null)
    }
  }

  const suggestedDuplicatePath = (path) => {
    const directory = parentPath(path)
    const filename = path.split('/').pop() || 'file'
    const dotIndex = filename.lastIndexOf('.')
    const nextName =
      dotIndex > 0
        ? `${filename.slice(0, dotIndex)}.copy${filename.slice(dotIndex)}`
        : `${filename}.copy`

    return directory ? `${directory}/${nextName}` : nextName
  }

  const copyPath = async (path) => {
    await navigator.clipboard.writeText(path || '.')
    setCopiedPath(path)
    window.setTimeout(() => setCopiedPath(''), 1500)
  }

  const saveFile = async () => {
    if (!selectedFile || saving) return

    setSaving(true)
    setError('')
    setStatus('')

    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/files/save`, {
        project_slug: slug,
        path: selectedFile.path,
        content: editorValue,
      })
      setSelectedFile(response.data.file)
      setSavedValue(response.data.file.content)
      setStatus(`Saved ${response.data.file.path}`)
      await loadDirectory(parentPath(response.data.file.path))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save this file.')
    } finally {
      setSaving(false)
    }
  }

  const createFile = async (event) => {
    event.preventDefault()
    if (!newFilePath.trim() || creating) return

    setCreating(true)
    setError('')
    setStatus('')

    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/files/create`, {
        project_slug: slug,
        path: newFilePath.trim(),
        content: '',
      })
      setSelectedFile(response.data.file)
      setEditorValue(response.data.file.content)
      setSavedValue(response.data.file.content)
      setStatus(`Created ${response.data.file.path}`)
      setExpanded((current) => markDirectoryExpanded(current, parentPath(response.data.file.path), true))
      await loadDirectory(parentPath(response.data.file.path))
      setNewFilePath('')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to create this file.')
    } finally {
      setCreating(false)
    }
  }

  const startRename = () => {
    if (!selectedFile) return
    setRenamePath(selectedFile.path)
    setRenameMode(true)
    setDuplicateMode(false)
    setError('')
  }

  const renameFile = async (event) => {
    event.preventDefault()
    if (!selectedFile || !renamePath.trim() || renaming) return

    setRenaming(true)
    setError('')
    setStatus('')

    try {
      const oldPath = selectedFile.path
      const response = await axios.post(`/api/projects/${project.projectUid}/files/rename`, {
        project_slug: slug,
        from_path: oldPath,
        to_path: renamePath.trim(),
      })
      setSelectedFile(response.data.file)
      setEditorValue(response.data.file.content)
      setSavedValue(response.data.file.content)
      setStatus(`Renamed ${oldPath} to ${response.data.file.path}`)
      setRenameMode(false)
      await loadDirectory(parentPath(oldPath))
      await loadDirectory(parentPath(response.data.file.path))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to rename this file.')
    } finally {
      setRenaming(false)
    }
  }

  const startDuplicate = () => {
    if (!selectedFile) return
    setDuplicatePath(suggestedDuplicatePath(selectedFile.path))
    setDuplicateMode(true)
    setRenameMode(false)
    setError('')
  }

  const duplicateFile = async (event) => {
    event.preventDefault()
    if (!selectedFile || !duplicatePath.trim() || duplicating) return

    setDuplicating(true)
    setError('')
    setStatus('')

    try {
      const response = await axios.post(`/api/projects/${project.projectUid}/files/duplicate`, {
        project_slug: slug,
        from_path: selectedFile.path,
        to_path: duplicatePath.trim(),
      })
      setSelectedFile(response.data.file)
      setEditorValue(response.data.file.content)
      setSavedValue(response.data.file.content)
      setStatus(`Duplicated to ${response.data.file.path}`)
      setDuplicateMode(false)
      setExpanded((current) => markDirectoryExpanded(current, parentPath(response.data.file.path), true))
      await loadDirectory(parentPath(response.data.file.path))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to duplicate this file.')
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="min-w-0 rounded-lg border border-white/10 bg-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-agent">Project files</p>
            <h2 className="truncate font-semibold">{project.name}</h2>
          </div>
          <button
            aria-label="Refresh file tree"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300"
            disabled={loadingPath === ''}
            onClick={() => loadDirectory('')}
            type="button"
          >
            {loadingPath === '' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
        </div>

        <form className="mt-4 flex gap-2" onSubmit={createFile}>
          <input
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-black/20 px-3 font-mono text-sm outline-none placeholder:text-slate-600 focus:border-agent"
            onChange={(event) => setNewFilePath(event.target.value)}
            placeholder="path/to/file.js"
            value={newFilePath}
          />
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!newFilePath.trim() || creating}
            type="submit"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />}
            New
          </button>
        </form>

        <div className="mt-4 max-h-[420px] min-h-[260px] overflow-auto rounded-lg border border-white/10 bg-black/20 p-2 xl:max-h-[calc(100vh-280px)]">
          {tree.length === 0 && loadingPath !== '' ? (
            <div className="grid h-40 place-items-center text-sm text-slate-500">No files found.</div>
          ) : (
            <div className="space-y-1">
              {tree.map((node) => (
                <FileTreeNode
                  copiedPath={copiedPath}
                  expanded={expanded}
                  key={node.path}
                  loadingPath={loadingPath}
                  node={node}
                  onCopy={copyPath}
                  onOpenDirectory={openDirectory}
                  onOpenFile={openFile}
                  selectedPath={selectedFile?.path}
                />
              ))}
            </div>
          )}
        </div>
      </aside>

      <section className="min-w-0 rounded-lg border border-white/10 bg-panel p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-agent">Code editor</p>
            <h2 className="truncate font-semibold">
              {selectedFile?.path || 'Select a file'}
              {dirty ? ' *' : ''}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedFile}
              onClick={startRename}
              type="button"
            >
              <Edit3 className="h-4 w-4" />
              Rename
            </button>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedFile}
              onClick={startDuplicate}
              type="button"
            >
              <CopyPlus className="h-4 w-4" />
              Duplicate
            </button>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedFile}
              onClick={() => copyPath(selectedFile?.path || '')}
              type="button"
            >
              <Clipboard className="h-4 w-4" />
              {copiedPath === selectedFile?.path ? 'Copied' : 'Copy path'}
            </button>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedFile || !dirty || saving}
              onClick={saveFile}
              type="button"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? 'Saving' : 'Save'}
            </button>
          </div>
        </div>

        {renameMode && selectedFile && (
          <form
            className="mt-4 flex flex-col gap-2 rounded-lg border border-agent/30 bg-agent/10 p-3 sm:flex-row"
            onSubmit={renameFile}
          >
            <input
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-black/25 px-3 font-mono text-sm outline-none focus:border-agent"
              onChange={(event) => setRenamePath(event.target.value)}
              value={renamePath}
            />
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!renamePath.trim() || renamePath === selectedFile.path || renaming}
              type="submit"
            >
              {renaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Edit3 className="h-4 w-4" />}
              Rename
            </button>
            <button
              className="h-10 rounded-lg border border-white/10 px-3 text-sm text-slate-300"
              onClick={() => setRenameMode(false)}
              type="button"
            >
              Cancel
            </button>
          </form>
        )}

        {duplicateMode && selectedFile && (
          <form
            className="mt-4 flex flex-col gap-2 rounded-lg border border-white/10 bg-white/[0.035] p-3 sm:flex-row"
            onSubmit={duplicateFile}
          >
            <input
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-black/25 px-3 font-mono text-sm outline-none focus:border-agent"
              onChange={(event) => setDuplicatePath(event.target.value)}
              value={duplicatePath}
            />
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-agent px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!duplicatePath.trim() || duplicatePath === selectedFile.path || duplicating}
              type="submit"
            >
              {duplicating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CopyPlus className="h-4 w-4" />}
              Duplicate
            </button>
            <button
              className="h-10 rounded-lg border border-white/10 px-3 text-sm text-slate-300"
              onClick={() => setDuplicateMode(false)}
              type="button"
            >
              Cancel
            </button>
          </form>
        )}

        {error && (
          <div className="mt-4 flex gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm leading-6 text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {status && !error && (
          <div className="mt-4 flex gap-2 rounded-lg border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm leading-6 text-emerald-100">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            {status}
          </div>
        )}

        <div className="mt-4 overflow-hidden rounded-lg border border-line bg-black/30">
          {selectedFile ? (
            <CodeMirror
              basicSetup={{
                autocompletion: true,
                bracketMatching: true,
                closeBrackets: true,
                foldGutter: true,
                highlightActiveLine: true,
                lineNumbers: true,
              }}
              extensions={languageExtensions(selectedFile.path)}
              height="min(68vh, 720px)"
              indentWithTab
              onChange={setEditorValue}
              theme="dark"
              value={editorValue}
            />
          ) : (
            <div className="grid min-h-[420px] place-items-center px-6 text-center text-sm leading-6 text-slate-500">
              Select a file from the project tree, or create a new file with a relative path.
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export default ProjectFilesPage
