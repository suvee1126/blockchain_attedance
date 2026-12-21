import {getCurrentPosition,haversineDistance,compareFaceBiometricsClientSide} from './utils.js'
import {faceOnly} from './faceCrop.js'

export function checkFix(point) {
  if (![point.lat,point.lng,point.accuracy,point.timestamp].every(Number.isFinite) ||
      Math.abs(point.lat)>90 || Math.abs(point.lng)>180 || point.accuracy<=0 ||
      point.accuracy>20 || Math.abs(Date.now()-point.timestamp)>15000)
    throw Error('Need a fresh GPS reading accurate to 20 m or better. Enable precise location and retry.')
  return point
}

export async function locate() {
  const point = await getCurrentPosition().catch(()=>{throw Error('Allow precise location and try again.')})
  return checkFix(point)
}

export function distanceFrom(lat,lng,point) {
  checkFix(point)
  if (![lat,lng].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lng)>180)
    throw Error('Missing classroom coordinates.')
  const d=haversineDistance(lat,lng,point.lat,point.lng)
  if (!(d<20)) throw Error('Outside the 20 m radius ('+d.toFixed(1)+' m).')
  return d.toFixed(1)
}

export function watchFocus(cancel) {
  const hidden=()=>{if(document.hidden) cancel()}
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('pagehide',cancel)
  window.addEventListener('blur',cancel)
  return ()=>{
    document.removeEventListener('visibilitychange',hidden)
    window.removeEventListener('pagehide',cancel)
    window.removeEventListener('blur',cancel)
  }
}

export async function capture(video,reference,guard,feed) {
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}})
  try {
    guard()
    feed.current=stream
    video.onloadedmetadata=null
    video.srcObject=stream
    await video.play()
    await new Promise(resolve=>setTimeout(resolve,1800))
    guard()
    const image=await faceOnly(video)
    guard()
    if(reference && !(await compareFaceBiometricsClientSide(reference,image,0.74)).verified)
      throw Error('Face did not match. Look straight ahead and try again.')
    guard()
    return image
  } finally {
    stream.getTracks().forEach(t=>t.stop())
    if(feed.current===stream) feed.current=null
  }
}
