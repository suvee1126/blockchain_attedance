// Run inference locally. Only the masked portrait may leave this module.
let pending
async function loadDetector() {
  const {FaceLandmarker, FilesetResolver} = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks('/vision')
  return FaceLandmarker.createFromOptions(files, {
    baseOptions:{modelAssetPath:'/face_landmarker.task'},
    runningMode:'IMAGE', numFaces:2, minFaceDetectionConfidence:0.65
  })
}

// Ordered MediaPipe face oval, starting at the forehead.
const rim = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]

export async function faceOnly(source) {
  let input = source
  if (typeof source === 'string') {
    input = new Image()
    input.src = source
    await input.decode()
  }
  const video = input instanceof HTMLVideoElement
  const w = video ? input.videoWidth : input.naturalWidth
  const h = video ? input.videoHeight : input.naturalHeight
  if (!w || !h || (video && input.readyState < 2)) throw Error('Wait for a clear camera image and try again.')
  // Freeze the exact frame to avoid applying landmarks to a later video frame.
  const frame = document.createElement('canvas')
  const scale = Math.min(1,1280/Math.max(w,h))
  frame.width = Math.round(w*scale)
  frame.height = Math.round(h*scale)
  frame.getContext('2d').drawImage(input,0,0,frame.width,frame.height)
  pending ??= loadDetector().catch(()=>{
    pending = null
    throw Error('Face detection could not load. Retry before continuing.')
  })
  const faces = (await pending).detect(frame).faceLandmarks
  if (!faces.length) throw Error('No face detected. Look straight ahead in good light.')
  if (faces.length !== 1) throw Error('More than one face detected. Only one person should be in view.')
  const points = rim.map(i=>[faces[0][i].x*frame.width,faces[0][i].y*frame.height])
  const xs = points.map(p=>p[0]), ys = points.map(p=>p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  const width = Math.max(...xs)-x, height = Math.max(...ys)-y
  if (width<80 || height<90) throw Error('Move closer so your face fills the oval.')
  if (x<0 || y<0 || x+width>frame.width || y+height>frame.height)
    throw Error('Keep your whole face in view.')
  if (video && (Math.abs((x+width/2)/frame.width-.5)>.18 || Math.abs((y+height/2)/frame.height-.5)>.2))
    throw Error('Center your face in the oval.')
  const out = document.createElement('canvas')
  out.width=320
  out.height=400
  const ctx=out.getContext('2d')
  ctx.fillStyle='#808080'
  ctx.fillRect(0,0,320,400)
  const zoom=Math.min(310/width,390/height)
  ctx.translate(160,200)
  ctx.scale(zoom,zoom)
  ctx.translate(-x-width/2,-y-height/2)
  ctx.beginPath()
  for(const [px,py] of points) ctx.lineTo(px,py)
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(frame,0,0)
  return out.toDataURL('image/jpeg',.94)
}
