import { lazy, Suspense, useEffect } from 'react'
import { useDispatch } from 'react-redux'
import { Navigate, Route, Routes } from 'react-router-dom'
import AuthRoute from './routes/AuthRoute'
import { checkAuth } from './features/auth/authSlice'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import NewProjectPage from './pages/NewProjectPage'
import ProjectOverviewPage from './pages/ProjectOverviewPage'
import ProjectShell from './components/projects/ProjectShell'
import ProjectTaskComposerPage from './pages/ProjectTaskComposerPage'
import ProjectTasksPage from './pages/ProjectTasksPage'
import ProjectTerminalPage from './pages/ProjectTerminalPage'

const ProjectFilesPage = lazy(() => import('./pages/ProjectFilesPage'))

function App() {
  const dispatch = useDispatch()

  useEffect(() => {
    dispatch(checkAuth())
  }, [dispatch])

  return (
    <Routes>
      <Route element={<LoginPage />} path="/login" />
      <Route element={<AuthRoute />}>
        <Route element={<DashboardPage />} path="/dashboard" />
        <Route element={<NewProjectPage />} path="/projects/new" />
        <Route element={<ProjectShell />} path="/projects/:projectId">
          <Route element={<ProjectOverviewPage />} index />
          <Route element={<ProjectTasksPage />} path="tasks" />
          <Route element={<ProjectTaskComposerPage />} path="new-task" />
          <Route
            element={
              <Suspense
                fallback={
                  <div className="rounded-lg border border-white/10 bg-panel p-5 text-sm text-slate-400">
                    Loading file editor...
                  </div>
                }
              >
                <ProjectFilesPage />
              </Suspense>
            }
            path="files"
          />
          <Route element={<ProjectTerminalPage />} path="terminal" />
        </Route>
      </Route>
      <Route element={<Navigate to="/login" replace />} path="*" />
    </Routes>
  )
}

export default App
