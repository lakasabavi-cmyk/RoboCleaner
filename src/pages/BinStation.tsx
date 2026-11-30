// Recycle Bin station — where the robot empties its dustbin (v0.5).
//
// This page runs in a small FIXED transparent window pinned at the
// bottom-left corner of the work area (see binWindowPoint in
// robotMotion.ts), mirrored from the charging dock (bottom-right). It
// never moves and never takes clicks. It draws a recycle bin: a
// trapezoidal body with slats and a lid that tilts open while the
// robot is emptying into it, with little file chips falling into the
// bin. It listens to the same robot:state broadcast as the overlay;
// only `mode === 'emptying'` matters here.
//
// Loaded at #bin (see src/main.tsx).

import { useEffect, useState } from 'react'
import { FileText, Recycle } from 'lucide-react'
import { LanguageProvider, useLanguage } from '@/lib/i18n'
import type { RobotOverlayState } from '@/types/ipc'

function BinStationInner() {
  const { t } = useLanguage()
  const [receiving, setReceiving] = useState(false)

  useEffect(() => {
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    const api = window.electronAPI
    if (!api?.onRobotState) return
    return api.onRobotState((state) => {
      const next = state.mode === 'emptying'
      setReceiving((prev) => (prev === next ? prev : next))
    })
  }, [])

  return (
    <div
      style={{
        position: 'relative',
        width: 200,
        height: 110,
        background: 'transparent',
        overflow: 'hidden',
      }}
      role="img"
      aria-label={receiving ? t('bin.ariaReceiving') : t('bin.ariaIdle')}
    >
      {/* Falling file chips — only while the robot is emptying. */}
      {receiving && (
        <>
          <style>{`
            @keyframes bin-chip-fall {
              0% { transform: translate(0, -14px) rotate(-14deg); opacity: 0; }
              25% { opacity: 1; }
              80% { opacity: 1; }
              100% { transform: translate(-26px, 34px) rotate(10deg); opacity: 0; }
            }
          `}</style>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: 118 + i * 10,
                top: 6,
                width: 13,
                height: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#5eead4',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(94, 234, 212, 0.6)',
                borderRadius: 2,
                animation: `bin-chip-fall 0.9s linear ${i * 0.3}s infinite`,
              }}
            >
              <FileText size={9} strokeWidth={2.4} />
            </div>
          ))}
        </>
      )}

      {/* Bin lid: tilts open while receiving. */}
      <div
        style={{
          position: 'absolute',
          left: 62,
          top: receiving ? 22 : 30,
          width: 76,
          height: 9,
          background: receiving ? '#0d9488' : '#475569',
          borderRadius: 4,
          transform: receiving ? 'rotate(-18deg)' : 'rotate(0deg)',
          transformOrigin: 'left center',
          transition: 'transform 0.4s, top 0.4s, background 0.4s',
          boxShadow: receiving
            ? '0 0 10px rgba(45, 212, 191, 0.7)'
            : 'none',
        }}
      />
      {/* Bin body: trapezoid with slats. */}
      <div
        style={{
          position: 'absolute',
          left: 58,
          top: 38,
          width: 84,
          height: 52,
          background: receiving ? '#134e4a' : '#1e293b',
          border: receiving
            ? '2px solid #14b8a6'
            : '2px solid rgba(148, 163, 184, 0.45)',
          borderTop: 'none',
          borderRadius: '4px 4px 10px 10px',
          clipPath: 'polygon(0 0, 100% 0, 88% 100%, 12% 100%)',
          boxShadow: receiving
            ? '0 0 14px rgba(45, 212, 191, 0.55)'
            : 'none',
          transition: 'background 0.4s, border-color 0.4s, box-shadow 0.4s',
        }}
      >
        {/* Slats. */}
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: 24 + i * 20,
              top: 6,
              width: 3,
              height: 38,
              background: 'rgba(148, 163, 184, 0.5)',
              borderRadius: 2,
            }}
          />
        ))}
      </div>
      {/* Recycle mark on the bin. */}
      <div
        style={{
          position: 'absolute',
          left: 86,
          top: 52,
          color: receiving ? '#5eead4' : '#64748b',
          transition: 'color 0.4s',
        }}
      >
        <Recycle size={22} strokeWidth={2.2} />
      </div>
      {/* Tiny label. */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 94,
          textAlign: 'center',
          fontSize: 9,
          letterSpacing: 1,
          color: receiving ? '#5eead4' : '#64748b',
        }}
      >
        {receiving ? t('bin.receiving') : t('bin.idle')}
      </div>
    </div>
  )
}

export default function BinStation() {
  return (
    <LanguageProvider>
      <BinStationInner />
    </LanguageProvider>
  )
}
