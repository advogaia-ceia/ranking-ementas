import AdminApp from './admin/AdminApp.tsx'
import EvaluatorApp from './evaluator/EvaluatorApp.tsx'

export default function App() {
  const isAdmin = window.location.pathname.replace(/\/+$/, '').endsWith('/admin')
  return isAdmin ? <AdminApp /> : <EvaluatorApp />
}
