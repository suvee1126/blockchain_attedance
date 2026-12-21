import {supabase} from './supabaseClient'
import {distanceFrom} from './checkIn'

export async function readSession(id,section){
  const {data,error}=await supabase.rpc('scan_session',{sid:id})
  if(error)throw Error(error.message)
  if(data?.section_id!==section)throw Error('Scan the QR for your section.')
  return data
}

export async function recordPresence(id,user,point,guard,signal){
  const session=await readSession(id,user.sectionId)
  guard()
  const distance=distanceFrom(session.teacher_lat,session.teacher_lng,point)
  const {data,error}=await supabase.rpc('check_in',{sid:id,lat:point.lat,lng:point.lng,accuracy:point.accuracy}).abortSignal(signal)
  if(error||data!==true)throw Error(error?.message||'Unable to confirm attendance.')
  return distance
}
