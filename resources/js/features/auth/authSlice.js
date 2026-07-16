import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import axios from 'axios'

export const checkAuth = createAsyncThunk('auth/checkAuth', async () => {
  const response = await axios.get('/api/me')
  return response.data.user
})

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async (credentials, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/login', credentials)
      return response.data.user
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || 'Unable to login. Please try again.',
      )
    }
  },
)

export const logoutUser = createAsyncThunk('auth/logoutUser', async () => {
  await axios.post('/api/logout')
})

const initialState = {
  isAuth: false,
  user: null,
  checking: true,
  loading: false,
  error: '',
}

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthError: (state) => {
      state.error = ''
    },
    login: (state, action) => {
      state.isAuth = true
      state.user = action.payload || null
    },
    logout: (state) => {
      state.isAuth = false
      state.user = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(checkAuth.pending, (state) => {
        state.checking = true
      })
      .addCase(checkAuth.fulfilled, (state, action) => {
        state.checking = false
        state.isAuth = Boolean(action.payload)
        state.user = action.payload
      })
      .addCase(checkAuth.rejected, (state) => {
        state.checking = false
        state.isAuth = false
        state.user = null
      })
      .addCase(loginUser.pending, (state) => {
        state.loading = true
        state.error = ''
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.loading = false
        state.isAuth = true
        state.user = action.payload
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false
        state.isAuth = false
        state.user = null
        state.error = action.payload
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.isAuth = false
        state.user = null
      })
  },
})

export const { clearAuthError, login, logout } = authSlice.actions
export default authSlice.reducer
