import { useEffect, useRef, useState } from 'react'
import { demo } from '../demo'

export function internationalPhone(value) {
  const raw = String(value ?? '').trim().replace(/[\s().-]/g, '')
  if (/^0?[6-9]\d{9}$/.test(raw)) return '91' + raw.slice(-10)
  const digits = raw.replace(/^(\+|00)/, '')
  if (digits.startsWith('91')) return /^91[6-9]\d{9}$/.test(digits) ? digits : ''
  if (!/^(\+|00)/.test(raw) && digits.length <= 10) return ''
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : ''
}

export default function ParentDraft({draft, onClose}) {
  const dialog = useRef(null)
  const [testNumber,setTestNumber] = useState('')
  useEffect(()=>{
    const element=dialog.current
    element.showModal()
    return ()=>element.close()
  },[])
  const {student,subject,date,time,section}=draft
  const phone=internationalPhone(demo ? testNumber : student.parentPhone)
  const text = (demo ? '[SummitAttend demo — fictional attendance]\n' : '') +
    `Dear ${student.parentName || 'Parent'}, ${student.name} was marked absent for ${subject} (${section}) on ${date}${time ? ' at '+time : ''}. Please contact the teacher if this is incorrect.\n— SummitAttend`
  return <dialog ref={dialog} aria-labelledby="draft-title" onCancel={onClose}
    className="m-auto w-[92%] max-w-md rounded-3xl p-6 shadow-xl backdrop:bg-slate-900/60 text-slate-800 space-y-4">
    <h2 id="draft-title" className="font-bold text-lg">Review WhatsApp draft</h2>
    {demo ? <label className="block text-sm">Your own WhatsApp test number
      <input type="tel" autoComplete="off" placeholder="+91 …" value={testNumber}
        onChange={e=>setTestNumber(e.target.value)} className="block w-full mt-2 border p-3 rounded-xl"/>
    </label> : <p>{student.parentName || 'Parent'} · {phone ? '+'+phone : 'Number unavailable'}</p>}
    {!phone && <p className="text-sm text-amber-800">{demo ? 'Enter a valid number with country code to open a test chat.' : 'Ask the admin to correct the parent WhatsApp number in Student Roster.'}</p>}
    <p className="rounded-xl p-4 bg-emerald-50 whitespace-pre-line break-words text-sm">{text}</p>
    <p className="text-sm">Check the recipient and absence first. Opening WhatsApp shares the draft with WhatsApp. Press Send there to deliver it.</p>
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <button className="px-3 py-2 font-semibold" onClick={onClose}>Close</button>
      {phone && <a className="rounded-xl px-4 py-3 bg-emerald-700 text-white font-bold" target="_blank" rel="noopener noreferrer"
        href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}>Open WhatsApp ↗</a>}
    </div>
  </dialog>
}
