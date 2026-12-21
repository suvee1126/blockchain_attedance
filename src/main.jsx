import DeviceCheck from './DeviceCheck'
import {demoPath} from './demo'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { AppProvider } from './AppContext.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {location.pathname==='/device-check' ? <DeviceCheck/> : <BrowserRouter basename={demoPath ? '/demo' : '/'}>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>}
  </React.StrictMode>,
)

