// Only the explicit local preview build can use sample data. URLs cannot change auth providers.
export const demo = import.meta.env.MODE === 'demo'
export const demoPath = demo && /^\/demo(?:\/|$)/.test(window.location.pathname)
export const storageKey = key => demo ? 'summit-demo:' + key : key
export const appStorage = {
  getItem: key => window.localStorage.getItem(storageKey(key)),
  setItem: (key,value) => window.localStorage.setItem(storageKey(key),value),
  removeItem: key => window.localStorage.removeItem(storageKey(key))
}
export const yearLabel = year => ['','1st','2nd','3rd','4th'][Number(year)] || String(year)
export const demoPassword = demo ? 'Summit@123' : ''
export const demoTeachers = demo ? Array.from({length:5},(_,i)=>({
  id:'demo-t'+(i+1), name:'Teacher '+(i+1),email:'teacher'+(i+1)+'@example.test',
  department:'Computer Science', assignedSections:['s1','s2','s3'],
  assignedSubjects:['sub1','sub2','sub3'],password:demoPassword,isVerified:false,emailVerified:false,isActive:true
})) : []
export const demoStudents = demo ? Array.from({length:10},(_,i)=>({
  id:1001+i,name:'Student '+(i+1),email:'student'+(i+1)+'@example.test',
  usn:'DEMO'+(1001+i),sectionId:['s1','s2','s3'][i%3],password:demoPassword,
  faceRegistered:false,isVerified:false,emailVerified:false,isActive:true,parentName:'',parentPhone:''
})) : []
export function saveRoll(session, students) {
  const data = JSON.parse(appStorage.getItem('demoRoll') || '{}')
  for(const student of students.filter(s=>s.sectionId===session.sectionId)){
    const row = data[student.id] ??= {}
    const entry = row[session.subjectId] ??= {records:[]}
    if(entry.records.some(r=>r.sessionId===session.id)) continue
    const now = new Date()
    entry.records.push({sessionId:session.id,date:now.toISOString().slice(0,10),
      time:now.toTimeString().slice(0,8),status:session.presentStudents.includes(student.id)?'Present':'Absent',
      txHash:session.hash,verified:false})
    entry.totalClasses=entry.records.length
    entry.presentCount=entry.records.filter(r=>r.status==='Present').length
    entry.absentCount=entry.totalClasses-entry.presentCount
    entry.percentage=Math.round(100*entry.presentCount/entry.totalClasses)
  }
  appStorage.setItem('demoRoll',JSON.stringify(data))
  return data
}
