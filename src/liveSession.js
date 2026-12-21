import {supabase} from './supabaseClient'
import {distanceFrom} from './checkIn'

export async function readSession(id,section,student) {
  const {data:s,error}=await supabase.from('active_sessions').select('*').eq('id',id).maybeSingle()
  if(error) throw Error('Cannot reach the attendance database. Retry when connected.')
  if(!s || !section || s.section_id!==section || !(Date.parse(s.started_at)<=Date.now() &&
      Date.now()<Date.parse(s.started_at)+s.timer_minutes*60000))
    throw Error('Scan an active classroom QR for your section.')
  if(!student || !Array.isArray(s.present_students)) throw Error('Invalid student or roster.')
  if(s.present_students.some(p=>String(p.studentId??p)===String(student))) throw Error('Already checked in.')
  return s
}

// Only append if no other device has changed the roster since our read.
export async function recordPresence(id,user,point,guard,signal) {
  for(let i=0;i<6;i++) {
    const s=await readSession(id,user.sectionId,user.id)
    guard()
    const distance=distanceFrom(s.teacher_lat,s.teacher_lng,point)
    const {data,error}=await supabase.from('active_sessions')
      .update({present_students:[...s.present_students,user.id]})
      .eq('id',id).eq('started_at',s.started_at).eq('timer_minutes',s.timer_minutes).eq('present_students',JSON.stringify(s.present_students))
      .select('present_students').abortSignal(signal).maybeSingle()
    if(error) throw Error('Could not confirm attendance. Check with your teacher.')
    if(data?.present_students.includes(user.id)) return distance
  }
  throw Error('Roster is busy. Please scan again.')
}
