import { configureStore } from '@reduxjs/toolkit'
import authReducer from '../features/auth/authSlice'
import codexSettingsReducer from '../features/codexSettings/codexSettingsSlice'
import projectsReducer from '../features/projects/projectsSlice'

export const store = configureStore({
  reducer: {
    auth: authReducer,
    codexSettings: codexSettingsReducer,
    projects: projectsReducer,
  },
})
