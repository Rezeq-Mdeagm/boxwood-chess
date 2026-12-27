/** The pictures that come with the app: small chess characters, drawn by scripts/art/faces.py. */
export interface Face {
  id: string
  name: string
  /** What stands behind the character. */
  color: string
}

export const FACES: readonly Face[] = [
  { id: 'pawn', name: 'Pawn', color: '#3f7a55' },
  { id: 'scarf', name: 'Pawn with a scarf', color: '#79b7dd' },
  { id: 'crown', name: 'Pawn with a crown', color: '#6b3a78' },
  { id: 'glasses', name: 'Pawn with glasses', color: '#e2b04a' },
  { id: 'music', name: 'Pawn with headphones', color: '#2b3a4c' },
  { id: 'wizard', name: 'Wizard', color: '#8a7bd0' },
  { id: 'gentleman', name: 'Gentleman', color: '#c9a35a' },
  { id: 'party', name: 'Party pawn', color: '#46b3a6' },
  { id: 'bear', name: 'Bear', color: '#f0c56b' },
  { id: 'cat', name: 'Cat', color: '#e8743b' },
  { id: 'pirate', name: 'Pirate', color: '#2f6f9e' },
  { id: 'chef', name: 'Chef', color: '#d9553f' },
  { id: 'flower', name: 'Pawn with a flower', color: '#7fbf7a' },
  { id: 'helmet', name: 'Knight in armor', color: '#8a2f3a' },
  { id: 'astronaut', name: 'Astronaut', color: '#1d2450' },
  { id: 'snowman', name: 'Snowman', color: '#7fc4e8' },
  { id: 'horse', name: 'Horse', color: '#e9d29a' },
  { id: 'unicorn', name: 'Unicorn', color: '#c79be0' },
  { id: 'robot', name: 'Steel horse', color: '#234f57' },
  { id: 'tower', name: 'Tower', color: '#d8b98a' },
  { id: 'bishop', name: 'Bishop', color: '#4a66b5' },
  { id: 'queen', name: 'Queen', color: '#7a1f3d' },
  { id: 'king', name: 'King', color: '#d8cdb4' },
  { id: 'crystal', name: 'Crystal horse', color: '#131a3d' },
]

const BY_ID = new Map(FACES.map((face) => [face.id, face]))

/** The picture with this name, or the pawn for one that this version doesn't know. */
export const faceOf = (id: string | null | undefined): Face => (id && BY_ID.get(id)) || (FACES[0] as Face)
