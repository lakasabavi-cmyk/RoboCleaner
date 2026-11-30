import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import OverlayRobot from './pages/OverlayRobot'
import DockStation from './pages/DockStation'
import './index.css'
import '@/types/electron'

// The desktop overlay window loads the same page with #overlay and
// renders only the robot sprite — see src/pages/OverlayRobot.tsx.
// The charging dock window loads it with #dock — see
// src/pages/DockStation.tsx.
const hash = window.location.hash
const Page =
  hash === '#overlay' ? OverlayRobot : hash === '#dock' ? DockStation : App

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Page />
  </React.StrictMode>
)
