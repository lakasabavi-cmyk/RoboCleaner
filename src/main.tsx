import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import OverlayRobot from './pages/OverlayRobot'
import './index.css'
import '@/types/electron'

// The desktop overlay window loads the same page with #overlay and
// renders only the robot sprite — see src/pages/OverlayRobot.tsx.
const isOverlay = window.location.hash === '#overlay'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isOverlay ? <OverlayRobot /> : <App />}
  </React.StrictMode>
)
