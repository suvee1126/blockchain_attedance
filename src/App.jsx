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
        {!demo && <Route path="/demo/*" element={<Navigate to="/" replace />} />}
        <Route path="/connection-check" element={<LoginPage />} />
        <Route path="/" element={<LoginPage />} />
        <Route path="/student" element={currentUser?.role === 'student' ? <StudentDashboard /> : <Navigate to='/' replace />} />
        <Route path="/teacher" element={currentUser?.role === 'teacher' ? <TeacherDashboard /> : <Navigate to='/' replace />} />
        <Route path="/admin" element={currentUser?.role === 'admin' ? (demo ? <AdminDashboard /> : <Approvals />) : <Navigate to='/' replace />} />
      </Routes>
      {demo ? <div className="demo-note">Demo · Fictional data only · QR check-in · Location and ledger simulated</div> : <Analytics />}
    </>
  )
}

export default App

function Approvals(){
  const {teachers,approve,logout}=useApp()
  return <main className="min-h-screen bg-slate-100 p-6">
    <section className="max-w-xl mx-auto bg-white p-6 rounded-2xl space-y-4">
      <button className="float-right text-blue-700" onClick={logout}>Sign out</button>
      <h1 className="font-bold text-xl">Teacher approvals</h1>
      <p>Confirm staff identity before granting access. New teachers start in Section A with CS801.</p>
      {teachers.map(t=><div className="border-t py-3" key={t.id}>
        <b>{t.name}</b> · {t.email}
        {t.isVerified?' · Approved':<button className="ml-3 text-blue-700" onClick={()=>approve(t.id).catch(e=>alert(e.message))}>Approve</button>}
      </div>)}
    </section>
  </main>
}
