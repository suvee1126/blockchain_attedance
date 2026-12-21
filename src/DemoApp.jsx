import React from 'react'
import App from './App.jsx'
import { AppProvider } from './AppContext.jsx'

export default function DemoApp(){
  return <AppProvider><App /></AppProvider>
}
