import { AdditiveBlending, Color, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { BufferGeometry, Material } from 'three'
import type { Color as Side, PieceType } from '../core/index.ts'
import { loadModels } from '../pieces/models/load.ts'
import { FADE, createAccent, createMaterial } from '../pieces/models/materials.ts'
import type { Surface } from '../pieces/models/materials.ts'
import type { SetId } from '../pieces/sets.ts'
import type { Paint } from '../pieces/types.ts'
import { luminance, mix } from '../theme/color.ts'
import { blockPieces, facetedPieces } from './shapes.ts'

/** How one side's pieces look in 3D. */
export interface SideLook {
  /** Several cuts of the same material, so neighbors don't look alike. */
  bodies: readonly Material[]
  /** Glass only: the far side of each piece, drawn first. */
  back: Material | null
  accent: Material | null
  /** For captured pieces. Its fade runs from 1 to 0. */
  leaving: Material
  leavingBack: Material | null
}

export interface SetLook {
  shapes: Record<PieceType, { body: BufferGeometry; accent: BufferGeometry | null }>
  sides: Record<Side, SideLook>
  dispose: () => void
}

const CUTS = 4

/** Adds the fade to one of three's own materials. */
const withFade = <T extends Material>(material: T, change?: (fragment: string) => string): T => {
  const fade = { value: 1 }
  material.userData['fade'] = fade
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uFade'] = fade
    let fragment = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFade;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FADE}`)
    if (change) fragment = change(fragment)
    shader.fragmentShader = fragment
  }
  return material
}

/** Neon in the round: dark glass whose edges light up wherever it turns away from you. */
const neon = (color: string): Material =>
  withFade(
    new MeshStandardMaterial({ color: mix(color, '#05060c', 0.93), roughness: 0.3, metalness: 0.4, envMapIntensity: 0.5, emissive: new Color(color) }),
    (fragment) =>
      fragment.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
totalEmissiveRadiance *= 0.02 + 2.2 * pow(1.0 - facing, 3.4);`,
      ),
  )

type Make = (paint: Paint, cut: number) => Material

/** Pure white has no room left for light and shade, so very pale plain colors are toned down a little. */
const paintable = (fill: string): string => (luminance(fill) > 0.7 ? mix(fill, '#8a8078', 0.2) : fill)

const surface =
  (set: Surface): Make =>
  ({ fill }, cut) =>
    createMaterial({ set, fill: set === 'plastic' ? paintable(fill) : fill, seed: cut })

const MAKERS: Record<SetId, Make> = {
  wood: surface('wood'),
  marble: surface('marble'),
  metal: surface('metal'),
  glass: surface('glass'),
  tournament: surface('plastic'),
  minimal: ({ fill }) => withFade(new MeshStandardMaterial({ color: paintable(fill), roughness: 0.8, flatShading: true })),
  pixel: ({ fill }) => withFade(new MeshStandardMaterial({ color: fill, roughness: 0.9, vertexColors: true })),
  neon: ({ fill }) => neon(fill),
}

const accentFor = (set: SetId, paint: Paint): Material | null => {
  if (set === 'pixel') return null
  if (set === 'neon') return new MeshBasicMaterial({ color: paint.fill, blending: AdditiveBlending, transparent: true })
  if (set === 'minimal') {
    return new MeshStandardMaterial({ color: luminance(paint.fill) > 0.14 ? paint.outline : mix(paint.fill, '#ffffff', 0.6), roughness: 0.7 })
  }
  return createAccent(set === 'tournament' ? 'plastic' : set, paint.fill)
}

/** Loads the shapes and mixes the materials for a set in the player's colors. */
export const createLook = async (set: SetId, paint: Record<Side, Paint>): Promise<SetLook> => {
  const shapes = set === 'minimal' ? facetedPieces() : set === 'pixel' ? blockPieces() : await loadModels()
  const make = MAKERS[set]
  const cuts = set === 'wood' || set === 'marble' ? CUTS : 1
  const side = (color: Side): SideLook => {
    const look = paint[color]
    const back = () => (set === 'glass' ? createMaterial({ set, fill: look.fill, back: true }) : null)
    return {
      bodies: Array.from({ length: cuts }, (_, cut) => make(look, cut)),
      back: back(),
      accent: accentFor(set, look),
      leaving: make(look, 0),
      leavingBack: back(),
    }
  }
  const sides = { w: side('w'), b: side('b') }
  return {
    shapes,
    sides,
    dispose: () => {
      for (const { bodies, back, accent, leaving, leavingBack } of Object.values(sides)) {
        for (const material of [...bodies, back, accent, leaving, leavingBack]) material?.dispose()
      }
    },
  }
}

/** Sets how solid the captured pieces still are, from 1 down to 0. */
export const setFade = (look: SetLook, value: number): void => {
  for (const { leaving, leavingBack } of Object.values(look.sides)) {
    for (const material of [leaving, leavingBack]) {
      const fade = material?.userData['fade'] as { value: number } | undefined
      if (fade) fade.value = value
    }
  }
}

/** The board's varnish: glossy on stone, satin on wood and plain colors. */
export const boardFinish = (texture: string): Pick<MeshPhysicalMaterial, 'roughness' | 'clearcoat' | 'clearcoatRoughness'> =>
  texture === 'veins'
    ? { roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.12 }
    : texture === 'linen'
      ? { roughness: 0.92, clearcoat: 0, clearcoatRoughness: 1 }
      : { roughness: 0.5, clearcoat: 0.32, clearcoatRoughness: 0.34 }
