// Charging dock — the robot's home on the taskbar (v0.3.2).
//
// This page runs in a small FIXED transparent window pinned just above
// the taskbar, under the robot's dock spot (see dockWindowPoint in
// robotMotion.ts). It never moves and never takes clicks. It draws the
// dock platform with two charging contacts and a bolt that glows teal
// while the robot is parked on it, dim grey while the robot is out
// working. It listens to the same robot:state broadcast as the
// overlay; only `docked` + `mode` matter here.
//
// Loaded at #dock (see src/main.tsx).

import { useEffect, useState } from 'react'
import { Zap } from 'lucide-react'
import type { RobotOverlayState } from '@/types/ipc'

export default function DockStation() {
  const [docked, setDocked] = useState(true)
  const [mode, setMode] = useState<RobotOverlayState['mode']>('idle')

  useEffect(() => {
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    const api = window.electronAPI
    if (!api?.onRobotState) return
    return api.onRobotState((state) => {
      setDocked((prev) => (prev === state.docked ? prev : state.docked))
      setMode((prev) => (prev === state.mode ? prev : state.mode))
    })
  }, [])

  return (
    <div
      style={{
        position: 'relative',
        width: 260,
        height: 60,
        background: 'transparent',
        overflow: 'hidden',
      }}
      role="img"
      aria-label={
        docked ? 'Trạm sạc — robot đang sạc' : 'Trạm sạc — robot đang đi dọn'
      }
    >
      {/* Platform bar the parked robot rests on. */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 8,
          height: 22,
          background: '#1e293b',
          borderTop: '2px solid #14b8a6',
          borderBottom: '1px solid rgba(148, 163, 184, 0.35)',
          borderRadius: 8,
        }}
      />
      {/* Two metal charging contacts. */}
      <div
        style={{
          position: 'absolute',
          left: 96,
          top: 14,
          width: 26,
          height: 7,
          background: '#94a3b8',
          borderRadius: 3,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 138,
          top: 14,
          width: 26,
          height: 7,
          background: '#94a3b8',
          borderRadius: 3,
        }}
      />
      {/* Charging bolt: glows teal while docked, dim while away. */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 2,
          transform: 'translateX(-50%)',
          width: 26,
          height: 26,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: docked ? '#0d9488' : '#334155',
          boxShadow: docked
            ? '0 0 12px rgba(45, 212, 191, 0.9)'
            : 'none',
          transition: 'background 0.4s, box-shadow 0.4s',
        }}
      >
        <Zap
          size={15}
          strokeWidth={2.5}
          color={docked ? '#ffffff' : '#64748b'}
          fill={docked ? '#ffffff' : 'none'}
        />
      </div>
      {/* Tiny label. */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 36,
          textAlign: 'center',
          fontSize: 9,
          letterSpacing: 1,
          color: docked ? '#5eead4' : '#64748b',
        }}
      >
        {mode === 'working'
          ? 'Robot đang đi dọn…'
          : docked
            ? 'Đang sạc'
            : 'Trạm sạc'}
      </div>
    </div>
  )
}
