import {useEffect,useRef,useState} from 'react'
import {capture,locate,distanceFrom,watchFocus} from './checkIn'

export default function DeviceCheck(){
  const video=useRef(null), feed=useRef(null), generation=useRef(0)
  const [first,save]=useState(null), [busy,setBusy]=useState(false)
  const [status,report]=useState('Allow camera and precise location. Look straight ahead and stay on this screen.')
  function stop(){
    generation.current++
    feed.current?.getTracks().forEach(t=>t.stop())
    setBusy(false)
  }
  useEffect(()=>{
    if(!busy)return
    const off=watchFocus(()=>{stop();report('Interrupted. Retry without leaving the screen.')})
    return ()=>{off();generation.current++;feed.current?.getTracks().forEach(t=>t.stop())}
  },[busy])
  async function run(){
    const token=++generation.current
    const guard=()=>{if(token!==generation.current || document.hidden || !document.hasFocus())throw Error('Stay on this screen.')}
    setBusy(true)
    try {
      report('Checking GPS…')
      const point=await locate()
      guard()
      report('Centre your face in the camera…')
      const image=await capture(video.current,first?.image,guard,feed)
      guard()
      if(!first){
        save({image,point})
        report('Face captured. GPS accuracy ±'+Math.ceil(point.accuracy)+' m. Scan again to compare against this spot and face.')
      }else{
        const d=distanceFrom(first.point.lat,first.point.lng,point)
        report('Face matched. Distance from first scan '+d+' m. Both checks passed.')
        save(null)
      }
    }catch(e){if(token===generation.current)report(e.message)}
    finally{if(token===generation.current)stop()}
  }
  return <main className="min-h-screen bg-slate-950 p-5 flex items-center justify-center">
    <section className="max-w-sm w-full rounded-3xl bg-white p-6 space-y-4 text-slate-900">
      <p className="text-blue-700 font-bold">SummitAttend</p>
      <h1 className="text-2xl font-black">Phone check</h1>
      <p className="text-sm">Compare two live scans within 20 m. Images and locations stay in this tab. No attendance is recorded.</p>
      <video ref={video} muted playsInline autoPlay className="bg-slate-900 aspect-square w-full object-cover rounded-2xl -scale-x-100"/>
      <p role="status" className="font-semibold text-sm">{status}</p>
      <button disabled={busy} className="bg-blue-700 text-white font-bold rounded-xl p-3 w-full disabled:opacity-50" onClick={run}>{busy?'Checking…':first?'Compare second scan':'Start first scan'}</button>
      <a href="/" className="block text-center text-blue-700">Return to sign in</a>
    </section>
  </main>
}
