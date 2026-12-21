import DeviceCheck from './DeviceCheck'
import {demo, demoPath} from './demo'
import React, {lazy, Suspense} from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'

const DemoApp = lazy(()=>import('./DemoApp.jsx'))
const AttendanceAuth = lazy(()=>import('./AttendanceAuth.jsx'))
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {location.pathname==='/device-check' ? <DeviceCheck/> : <BrowserRouter basename={demoPath ? '/demo' : '/'}>
      <Suspense fallback={<p className="p-6">Loading Smart Attendance…</p>}>
        {demo ? <DemoApp /> : <AttendanceAuth />}
      </Suspense>
    </BrowserRouter>}
  </React.StrictMode>,
)
