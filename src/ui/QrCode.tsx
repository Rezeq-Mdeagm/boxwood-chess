import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/** A QR code drawn as one crisp shape. Always dark on white, because many cameras can't read the reverse. */
export const QrCode = ({ text, label }: { text: string; label: string }) => {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(text)
    code.make()
    const count = code.getModuleCount()
    let d = ''
    for (let y = 0; y < count; y += 1) {
      for (let x = 0; x < count; x += 1) {
        if (!code.isDark(y, x)) continue
        let width = 1
        while (x + width < count && code.isDark(y, x + width)) width += 1
        d += `M${x + 4} ${y + 4}h${width}v1h-${width}z`
        x += width - 1
      }
    }
    // Four empty squares on every side are part of the standard.
    return { size: count + 8, path: d }
  }, [text])
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#101614" />
    </svg>
  )
}
