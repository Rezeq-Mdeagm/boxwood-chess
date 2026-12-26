/** Small color toolkit. Mixing happens in OKLab, so blends look even to the eye. */

export type Rgb = readonly [number, number, number]

export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export const hexToRgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export const rgbToHex = (rgb: Rgb): string =>
  `#${rgb.map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0')).join('')}`

const toLinear = (channel: number): number => {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const fromLinear = (value: number): number =>
  255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * Math.max(0, value) ** (1 / 2.4) - 0.055)

export const luminance = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex)
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

/** WCAG contrast, from 1 (the same) to 21 (black on white). */
export const contrast = (a: string, b: string): number => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

export type Lab = readonly [number, number, number]

export const toOklab = (hex: string): Lab => {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as unknown as Rgb
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export const fromOklab = ([lightness, a, b]: Lab): string => {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return rgbToHex([
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ])
}

export const mix = (from: string, to: string, amount: number): string => {
  const a = toOklab(from)
  const b = toOklab(to)
  return fromOklab(a.map((value, index) => value + ((b[index] ?? 0) - value) * amount) as unknown as Lab)
}

/** How different two colors look, roughly 0 to 100. Under about 12 they are hard to tell apart at a glance. */
export const difference = (a: string, b: string): number => {
  const x = toOklab(a)
  const y = toOklab(b)
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

export const withLightness = (hex: string, lightness: number): string => {
  const [, a, b] = toOklab(hex)
  return fromOklab([lightness, a, b])
}

/** Moves `color` lighter or darker until it reads clearly on `background`, keeping its hue where it can. */
export const readableOn = (background: string, color: string, target = 4.5): string => {
  if (contrast(background, color) >= target) return color
  const towards = contrast(background, '#000000') >= contrast(background, '#ffffff') ? '#000000' : '#ffffff'
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mix(color, towards, step / 20)
    if (contrast(background, candidate) >= target) return candidate
  }
  return towards
}
