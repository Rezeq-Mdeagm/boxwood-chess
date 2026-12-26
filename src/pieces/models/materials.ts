import { BackSide, Color, FrontSide, MeshPhysicalMaterial, Vector3 } from 'three'
import type { MeshPhysicalMaterialParameters, WebGLProgramParametersWithUniforms } from 'three'
import { luminance, mix } from '../../theme/color.ts'

export type ModelSet = 'wood' | 'marble' | 'metal' | 'glass'
/** The 3D board also shows the Tournament set, in the satin plastic of club sets. */
export type Surface = ModelSet | 'plastic'

interface Finish extends MeshPhysicalMaterialParameters {
  /** Which surface pattern the shader draws. */
  pattern: 0 | 1 | 2 | 3
}

const FINISHES: Record<Surface, Finish> = {
  plastic: { pattern: 0, roughness: 0.36, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.3 },
  wood: { pattern: 1, roughness: 0.4, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.22 },
  marble: { pattern: 2, roughness: 0.2, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.08 },
  metal: { pattern: 0, roughness: 0.28, metalness: 1 },
  glass: { pattern: 3, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 },
}

/** The second color of each surface: wood grain or marble veins. */
const DETAILS: Record<string, string> = {
  'wood#E3BD84': '#8A5A2A',
  'wood#4A2C1C': '#160B06',
  'marble#EFEAE0': '#6E6A64',
  'marble#26282C': '#D9D4C8',
}

export const detailColor = (set: Surface, fill: string): string => {
  const tested = DETAILS[`${set}${fill.toUpperCase()}`]
  if (tested) return tested
  if (set === 'wood') return mix(fill, luminance(fill) > 0.12 ? '#4a2408' : '#080302', 0.6)
  return luminance(fill) > 0.18 ? mix(fill, '#2c2c30', 0.6) : mix(fill, '#f2ede2', 0.8)
}

const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(cell), hash13(cell + vec3(1, 0, 0)), f.x),
        mix(hash13(cell + vec3(0, 1, 0)), hash13(cell + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(cell + vec3(0, 0, 1)), hash13(cell + vec3(1, 0, 1)), f.x),
        mix(hash13(cell + vec3(0, 1, 1)), hash13(cell + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Growth rings of a solid block, plus fine fibers that run up the piece.
float woodGrain(vec3 p) {
  float sway = noise3(vec3(p.x * 2.6, p.y * 0.9, p.z * 2.6));
  float ring = length(p.xz + vec2(0.62, 0.34)) * 13.0 + sway * 1.9;
  float band = smoothstep(0.35, 1.0, abs(fract(ring) * 2.0 - 1.0));
  float fiber = noise3(vec3(p.x * 46.0, p.y * 1.7, p.z * 46.0));
  float fine = noise3(vec3(p.x * 104.0, p.y * 4.2, p.z * 104.0));
  return clamp(band * 0.3 + smoothstep(0.42, 0.95, fiber) * 0.52 + smoothstep(0.55, 1.0, fine) * 0.34, 0.0, 1.0);
}
#ifndef VEIN_WIDTH
#define VEIN_WIDTH 20.0
#endif
float veins(vec3 p) {
  vec3 bend = vec3(noise3(p * 2.1), noise3(p * 2.1 + 7.7), noise3(p * 2.1 + 15.1)) - 0.5;
  vec3 q = p * 2.1 + bend * 2.6 + vec3(p.y * 0.8, 0.0, p.y * 0.5);
  float wide = 1.0 - abs(noise3(q) * 2.0 - 1.0);
  float thin = 1.0 - abs(noise3(q * 2.3 + 4.2) * 2.0 - 1.0);
  float weight = smoothstep(0.32, 0.72, noise3(p * 1.6 + 21.0));
  return clamp(pow(wide, VEIN_WIDTH) * weight + pow(thin, VEIN_WIDTH * 1.25) * 0.55 * (0.3 + weight * 0.7), 0.0, 1.0);
}
`

/** Lets a captured piece dissolve. Every material on the 3D board has it, so no new program is needed mid-game. */
export const FADE = /* glsl */ `
if (uFade < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= uFade) discard;
`

export interface MaterialOptions {
  set: Surface
  fill: string
  /** Picks a different cut of the wood or stone, so that no two neighbors look alike. */
  seed?: number
  /** The far side of a glass piece, drawn first so that light seems to pass through it. */
  back?: boolean
}

export const createMaterial = ({ set, fill, seed = 0, back = false }: MaterialOptions): MeshPhysicalMaterial => {
  const { pattern, ...finish } = FINISHES[set]
  const glass = set === 'glass'
  const dark = luminance(fill) < 0.12
  const material = new MeshPhysicalMaterial({
    ...finish,
    color: new Color(fill),
    side: glass && back ? BackSide : FrontSide,
    transparent: glass,
    opacity: glass ? (dark ? 0.8 : 0.55) : 1,
    depthWrite: !glass || !back,
    ...(set === 'metal' ? { envMapIntensity: 1.25 } : {}),
  })
  const detail = new Color(detailColor(set, fill))
  const fade = { value: 1 }
  material.userData['fade'] = fade
  const surface = {
    0: '',
    1: `diffuseColor.rgb = mix(diffuseColor.rgb, uDetail, woodGrain(vSolid) * ${dark ? '0.55' : '0.6'});`,
    2: `diffuseColor.rgb = mix(diffuseColor.rgb, uDetail, veins(vSolid) * ${dark ? '0.72' : '0.95'});
diffuseColor.rgb *= 0.96 + 0.06 * noise3(vSolid * 5.0);`,
    3: '',
  }[pattern]
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['uDetail'] = { value: detail }
    shader.uniforms['uCut'] = { value: new Vector3(seed * 3.17, seed * 1.31, seed * 2.23) }
    shader.uniforms['uFade'] = fade
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float shade;
uniform vec3 uCut;
varying float vShade;
varying vec3 vSolid;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShade = shade;
vSolid = position + uCut;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uDetail;
uniform float uFade;
varying float vShade;
varying vec3 vSolid;
${pattern === 2 ? `#define VEIN_WIDTH ${dark ? '22.0' : '9.0'}\n` : ''}${pattern === 1 || pattern === 2 ? NOISE : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
${FADE}
${surface}
diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.05, 0.92, vShade));`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
float opening = mix(0.35, 1.0, vShade);
reflectedLight.indirectDiffuse *= opening;
reflectedLight.indirectSpecular *= opening;`,
      )
    if (glass) {
      // Glass has almost no color of its own. What you see is the room bent through it, a tint that
      // deepens where the glass is thick, sharp reflections, and bright edges.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 viewer = normalize(vViewPosition);
float facing = clamp(abs(dot(viewer, normal)), 0.0, 1.0);
float rim = pow(1.0 - facing, 2.6);
vec3 bent = transformDirectionByInverseViewMatrix(refract(-viewer, normal, 0.72), viewMatrix);
#ifdef ENVMAP_TYPE_PMREM
vec3 room = textureLod(envMap, envMapRotation * bent, roughnessToMip(0.16)).rgb;
#else
vec3 room = vec3(0.7);
#endif
float light = clamp(dot(room, vec3(0.3, 0.5, 0.2)), 0.0, 2.2);
vec3 tint = diffuse * mix(0.6, 1.0, vShade);
vec3 inner = tint * (${dark ? '0.34 + 0.5 * light' : '0.5 + 0.55 * light'});
vec3 shine = totalSpecular + (clearcoatSpecularDirect + clearcoatSpecularIndirect) * material.clearcoat;
outgoingLight = inner + shine * ${dark ? '1.0' : '0.85'} + mix(tint, vec3(1.0), 0.75) * rim * ${dark ? '0.42' : '0.75'};
float body = ${dark ? '0.7' : '0.3'} + (1.0 - facing) * ${dark ? '0.2' : '0.26'};
diffuseColor.a = clamp(body * ${back ? '0.55' : '1.0'} + rim * 0.4 + dot(shine, vec3(0.3)) + (1.0 - vShade) * 0.2, 0.0, 1.0);
#include <opaque_fragment>`,
      )
    }
  }
  // Materials with different patterns must not share a compiled program.
  material.customProgramCacheKey = () => `${set}-${dark}-${back}`
  return material
}

/** The knight's eye: dark on pale pieces, pale on dark ones. */
export const accentColor = (set: Surface, fill: string): string => {
  if (luminance(fill) > 0.14) return set === 'metal' ? '#2c1c08' : '#23170f'
  return set === 'wood' ? '#d9b985' : '#a3aab3'
}

export const createAccent = (set: Surface, fill: string): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({
    color: accentColor(set, fill),
    roughness: 0.25,
    clearcoat: 1,
    // Drawn after the glass, so the eye on the far side of the head doesn't show through.
    transparent: set === 'glass',
  })
