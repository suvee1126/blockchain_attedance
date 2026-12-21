import {useCallback,useEffect,useRef,useState} from 'react'
import {supabase as db} from './supabaseClient'
import {compareFaceBiometricsClientSide} from './utils'

async function result(query){
  const {data,error}=await query
  if(error) throw new Error(error.code==='PGRST205'?'Database setup pending. Run the attendance migration first.':error.message)
  return data
}
const camel=row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),value]))
const snake=row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),value]))
const rows=async name=>(await result(db.from(name).select('*'))).map(camel)
function history(records){
  const roll={}
  for(const r of records){
    const student=roll[r.studentId]??={}
    const group=student[r.subjectId]??={records:[],totalClasses:0,presentCount:0,absentCount:0}
    group.records.push({...r,txHash:r.id})
    group.totalClasses++
    if(r.status==='Present')group.presentCount++
    else group.absentCount++
    group.percentage=Math.round(100*group.presentCount/group.totalClasses)
  }
  return roll
}
const empty={students:[],teachers:[],activeSessions:[],attendanceRecords:{},ncRecords:[],marks:[],marksLocks:{}}
export default function CloudProvider({context:Context,children}){
  const [currentUser,setUser]=useState(null)
  const [catalog,setCatalog]=useState({subjects:[],sections:[]})
  const [state,setState]=useState(empty)
  const [recovery,recover]=useState(()=>location.hash.includes('type=recovery'))
  useEffect(()=>{
    const {data}=db.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')recover(true)})
    return ()=>data.subscription.unsubscribe()
  },[])
  const [warning,warn]=useState('')
  const epoch=useRef(0)
  const loadCatalog=useCallback(async()=>{
    const [subjects,sections]=await Promise.all([rows('subjects'),rows('sections')])
    if(!subjects.length||!sections.length)throw Error('Class catalog unavailable.')
    setCatalog({subjects,sections})
    return subjects
  },[])
  useEffect(()=>{
    loadCatalog().catch(e=>warn(e.message))
    if(location.pathname==='/connection-check'){
      result(db.from('todos').select('title').limit(1).single()).then(row=>warn(row.title)).catch(e=>warn(e.message))
    }
  },[loadCatalog])
  const refresh=useCallback(async()=>{
    if(!currentUser)return
    const n=++epoch.current
    try{
      const [students,teachers,activeSessions,records,ncRecords,marks,locks]=await Promise.all(
        ['students','teachers','active_sessions','attendance_records','nc_records','marks','marks_config'].map(rows))
      if(epoch.current!==n)return
      setState({students,teachers,activeSessions,attendanceRecords:history(records),ncRecords,marks,
        marksLocks:Object.fromEntries(locks.map(l=>[l.subjectId,l.locked]))})
      warn('')
      return activeSessions
    }catch(e){if(epoch.current===n)warn(e.message)}
  },[currentUser])
  useEffect(()=>{
    if(!currentUser)return
    refresh()
    const timer=setInterval(refresh,8000)
    const channel=db.channel('attendance-'+currentUser.id).on('postgres_changes',
      {event:'*',schema:'public',table:'active_sessions'},refresh).subscribe()
    return ()=>{clearInterval(timer);db.removeChannel(channel)}
  },[currentUser,refresh])
  async function logout(){
    epoch.current++
    setState(empty)
    setUser(null)
    await db.auth.signOut({scope:'local'})
  }
  async function login(role,email,password){
    const subjects=await loadCatalog()
    const {data,error}=await db.auth.signInWithPassword({email,password})
    if(error?.code==='invalid_credentials')throw Error('Email or password incorrect. Use your website account or select Forgot Password.')
    if(error)throw error
    const {user}=data
    try{
      const profile=await result(db.from(role==='admin'?'admins':role+'s').select('*').eq('id',user.id).maybeSingle())
      if(!profile && role==='admin')throw Error('Your email and password are correct, but this account has no admin access. Ask the project owner to assign your user ID in the admins table.')
      if(!profile)throw Error('Select the role registered for this email.')
      if(role==='teacher'&&!profile.is_verified)throw Error('Teacher account awaiting administrator approval.')
      const account={...camel(profile),role,email:user.email,subjectIds:subjects.map(s=>s.id)}
      if(role==='student'){
        const face=await result(db.from('face_enrollments').select('face_image').eq('student_id',user.id).maybeSingle())
        account.faceImage=face?.face_image
        account.faceRegistered=!!account.faceImage
      }
      setUser(account)
      return account
    }catch(e){await logout();throw e}
  }
  async function register(role,{password,email,...fields}){
    if(!['student','teacher'].includes(role))throw Error('Invalid role')
    await loadCatalog()
    const {session}=await result(db.auth.signUp({email,password,options:{data:{...fields,attendance_role:role},emailRedirectTo:location.origin}}))
    if(session)await logout()
    return !!session
  }
  async function verifyFaceLogin(email,password,image){
    if(!currentUser.faceImage){
      await result(db.from('face_enrollments').insert({student_id:currentUser.id,face_image:image}))
      setUser({...currentUser,faceRegistered:true,faceImage:image})
      return {enrolled:true}
    }
    const match=await compareFaceBiometricsClientSide(currentUser.faceImage,image,0.74)
    if(!match.verified)throw Error('Face mismatch. Try again.')
    return {similarityPercentage:match.matchPercentage}
  }
  async function startSession(teacherId,subjectId,sectionId,timerMinutes,teacherLat,teacherLng){
    const session=camel(await result(db.from('active_sessions').insert(snake({
      id:'sess-'+crypto.randomUUID(),teacherId,subjectId,sectionId,timerMinutes,teacherLat,teacherLng,hash:crypto.randomUUID()
    })).select().single()))
    refresh()
    return session
  }
  async function endSession(sid){
    const session=camel(await result(db.rpc('close_session',{sid})))
    refresh()
    return session
  }
  async function saveMarks(items){
    await result(db.from('marks').upsert(items.map(snake)))
    await refresh()
  }
  async function markNC(teacherId,studentId,subjectId,reason){
    try{
      await result(db.from('nc_records').insert(snake({id:crypto.randomUUID(),teacherId,studentId,subjectId,reason,
        date:new Date().toISOString().slice(0,10),hash:crypto.randomUUID()})))
      await refresh()
    }catch(e){warn(e.message)}
  }
  if(recovery)return <form className="m-8 space-y-4" onSubmit={async e=>{
    e.preventDefault()
    try{
      await result(db.auth.updateUser({password:e.target.elements.password.value}))
      await logout()
      recover(false)
    }catch(err){warn(err.message)}
  }}>
    <h1>Reset password</h1>
    <input className="border rounded p-2" name="password" type="password" required minLength={8} placeholder="New password"/>
    <button className="bg-blue-700 text-white rounded p-2">Save password</button>
    <p>{warning}</p>
  </form>
  return <Context.Provider value={{...state,...catalog,currentUser,login,logout,register,verifyFaceLogin,
    startSession,endSession,saveMarks,markNC,fetchSystemData:refresh,refreshSessions:refresh,
    forgotPasswordRequest:email=>result(db.auth.resetPasswordForEmail(email,{redirectTo:location.origin})),
    approve:async id=>{await result(db.from('teachers').update({is_verified:true}).eq('id',id).select().single());await refresh()}
  }}>
    {warning&&<div role="alert" className="p-3 bg-amber-100 text-amber-950 text-center">{warning}</div>}
    {children}
  </Context.Provider>
}
