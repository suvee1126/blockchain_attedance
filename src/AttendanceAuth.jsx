import React, { useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { attendanceAuth as client } from './attendanceAuthClient'
import { approvedRole, protectedDestination } from './attendanceRole'

const membershipTable = 'smart_attendance_memberships'
const field = 'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-slate-900'
const primary = 'w-full rounded-xl bg-blue-600 px-4 py-3 text-white font-semibold disabled:opacity-50'
const secondary = 'text-blue-700 font-medium underline underline-offset-2'
const cleanError = error => error instanceof Error ? error.message : error?.message || 'Request failed. Please retry.'
const destination = path => window.location.origin + path

export default function AttendanceAuth() {
  const [user, setUser] = useState(null)
  const [membership, setMembership] = useState(null)
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState('')
  const generation = useRef(0)
  const location = useLocation()
  const navigate = useNavigate()

  async function refresh() {
    const ticket = ++generation.current
    try {
      const { data, error } = await client.auth.getUser()
      if (ticket !== generation.current) return
      const verified = !error && data?.user?.email_confirmed_at ? data.user : null
      let row = null
      if (verified) {
        const result = await client.from(membershipTable).select('user_id,display_name,requested_role,role,active').eq('user_id', verified.id).maybeSingle()
        if (result.error) throw result.error
        row = result.data
      }
      if (ticket !== generation.current) return
      setUser(verified)
      setMembership(row)
    } catch (error) {
      if (ticket !== generation.current) return
      setUser(null)
      setMembership(null)
      setMessage(cleanError(error))
    } finally {
      if (ticket === generation.current) setReady(true)
    }
  }
  useEffect(() => {
    let alive = true
    let pending
    const { data: { subscription } } = client.auth.onAuthStateChange((event) => {
      if (!alive) return
      if (event === 'SIGNED_OUT') {
        ++generation.current
        setUser(null)
        setMembership(null)
        setReady(true)
        return
      }
      clearTimeout(pending)
      pending = setTimeout(() => { if (alive) refresh() }, 0)
    })
    refresh()
    const timer = setInterval(() => { if (alive) refresh() }, 15000)
    const focus = () => { if (alive) refresh() }
    window.addEventListener('focus', focus)
    return () => {
      alive = false
      ++generation.current
      clearTimeout(pending)
      clearInterval(timer)
      window.removeEventListener('focus', focus)
      subscription.unsubscribe()
    }
  }, [])

  async function logout() {
    ++generation.current
    setUser(null)
    setMembership(null)
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
      navigate('/', { replace: true })
    } catch (error) { setMessage(cleanError(error)) }
  }

  const role = approvedRole(user, membership)
  const home = protectedDestination(user, membership)
  if (!ready) return <main className="min-h-screen grid place-items-center bg-slate-50"><p>Verifying secure session…</p></main>
  return <main className="min-h-screen bg-slate-50 text-slate-900 px-4 py-10">
    <div className="max-w-lg mx-auto">
      <header className="mb-6">
        <p className="font-bold text-xl">SummitAttend</p>
        <p className="text-sm text-slate-500">Smart Attendance · Secure access</p>
      </header>
      {message && <p role="status" className="mb-4 text-sm rounded-lg bg-blue-50 p-3">{message}</p>}
      <Routes>
        <Route path="/reset-password" element={<ResetPassword user={user} logout={logout} notify={setMessage} />} />
        <Route path="/" element={role ? <Navigate to={home} replace /> : user ? <Membership user={user} membership={membership} refresh={refresh} logout={logout} notify={setMessage} /> : <Login notify={setMessage} refresh={refresh} />} />
        {['student','teacher','admin'].map(expected => <Route key={expected} path={'/' + expected} element={
          role === expected ? <section className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-sm">
            <h1 className="text-2xl font-bold capitalize">{expected} access</h1>
            <p>Signed in as {membership.display_name} ({user.email}).</p>
            <p className="text-sm text-slate-600">Secure role access is verified. Attendance, marks and biometric data remain unavailable in this preview until the role-scoped data migration is completed.</p>
            <button className={primary} onClick={logout}>Sign out</button>
          </section> : <Navigate to={home} replace />
        } />)}
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
      {location.pathname === '/' && <a className="inline-block mt-5 text-sm text-slate-600 underline" href="/demo">Open fictional-data demo</a>}
    </div>
  </main>
}

function Login({ notify, refresh }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true); notify('')
    try {
      if (mode === 'reset') {
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: destination('/reset-password') })
        if (error) throw error
        notify('If this address is registered, check your email for a reset link.')
      } else if (mode === 'register') {
        if (password.length < 12) throw new Error('Use at least 12 characters.')
        const { error, data } = await client.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: destination('/') } })
        if (error) throw error
        notify(data.session ? 'Account created. Request attendance access.' : 'Check your email to confirm your account, then sign in.')
        await refresh()
      } else {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
        await refresh()
      }
    } catch (error) { notify(cleanError(error)) }
    finally { setBusy(false) }
  }
  return <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
    <h1 className="text-2xl font-bold mb-5">{mode === 'register' ? 'Create account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h1>
    <form className="space-y-4" onSubmit={submit}>
      <label className="block text-sm font-medium">Email<input className={field} value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email" required /></label>
      {mode !== 'reset' && <label className="block text-sm font-medium">Password<input className={field} value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 12 : undefined} /></label>}
      <button className={primary} disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Register' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
    </form>
    <div className="mt-5 flex flex-wrap gap-4 text-sm">
      {mode !== 'login' && <button className={secondary} onClick={()=>setMode('login')}>Sign in</button>}
      {mode !== 'register' && <button className={secondary} onClick={()=>setMode('register')}>Create account</button>}
      {mode !== 'reset' && <button className={secondary} onClick={()=>setMode('reset')}>Forgot password?</button>}
    </div>
  </section>
}

function Membership({ user, membership, refresh, logout, notify }) {
  const [name, setName] = useState('')
  const [requestedRole, setRequestedRole] = useState('student')
  const [busy, setBusy] = useState(false)
  async function request(e) {
    e.preventDefault(); setBusy(true); notify('')
    try {
      const { error } = await client.from(membershipTable).insert({ user_id: user.id, display_name: name.trim(), requested_role: requestedRole })
      if (error) throw error
      await refresh()
    } catch (error) { notify(cleanError(error)) }
    finally { setBusy(false) }
  }
  return <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
    <h1 className="text-2xl font-bold">{membership ? 'Access not active' : 'Request attendance access'}</h1>
    <p className="text-sm text-slate-600">{user.email}</p>
    {membership ? <p>Your attendance role must be approved and active. Contact your institution administrator.</p> : <form onSubmit={request} className="space-y-4">
      <label className="block text-sm font-medium">Full name<input className={field} required maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label>
      <label className="block text-sm font-medium">Requested role<select className={field} value={requestedRole} onChange={e=>setRequestedRole(e.target.value)}><option value="student">Student</option><option value="teacher">Teacher</option></select></label>
      <button className={primary} disabled={busy}>Request approval</button>
    </form>}
    <button className={secondary} onClick={refresh}>Check approval status</button>
    <button className="block text-slate-700 underline" onClick={logout}>Sign out</button>
  </section>
}

function ResetPassword({ user, logout, notify }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  if (!user) return <p>Open a valid password recovery link from your email. <a href="/" className={secondary}>Return to sign in.</a></p>
  async function save(e) {
    e.preventDefault(); setBusy(true)
    try {
      const { error } = await client.auth.updateUser({ password })
      if (error) throw error
      notify('Password changed. Please sign in again.')
      await logout()
    } catch (error) { notify(cleanError(error)) }
    finally { setBusy(false) }
  }
  return <form onSubmit={save} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
    <h1 className="text-2xl font-bold">Choose a new password</h1>
    <label className="block text-sm font-medium">New password<input className={field} type="password" minLength={12} autoComplete="new-password" required value={password} onChange={e=>setPassword(e.target.value)} /></label>
    <button className={primary} disabled={busy}>Save password</button>
  </form>
}
