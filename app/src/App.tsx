import { AuthProvider } from './auth/AuthContext'
import { AppRoutes } from './app/AppRoutes'

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
