import { demo } from './demo'
import { useApp } from './AppContext'
import { Navigate } from 'react-router-dom'
import { Routes, Route } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import LoginPage from './pages/LoginPage'
import StudentDashboard from './pages/StudentDashboard'
import TeacherDashboard from './pages/TeacherDashboard'
import AdminDashboard from './pages/AdminDashboard'

function App() {
  const {currentUser} = useApp()
  return (
    <>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/student" element={currentUser?.role === 'student' ? <StudentDashboard /> : <Navigate to='/' replace />} />
        <Route path="/teacher" element={currentUser?.role === 'teacher' ? <TeacherDashboard /> : <Navigate to='/' replace />} />
        <Route path="/admin" element={currentUser?.role === 'admin' ? <AdminDashboard /> : <Navigate to='/' replace />} />
      </Routes>
      {demo ? <div className="demo-note">Local demo · Fictional data only · QR check-in · Location and ledger simulated</div> : <Analytics />}
    </>
  )
}

export default App
