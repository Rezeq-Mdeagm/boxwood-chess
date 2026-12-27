import { Picture } from '../ui/Picture.tsx'
import type { Card } from './api.ts'
import { usePhotoOf } from './photos.ts'

/** Another player's picture: a friend's own photo if there is one, otherwise the character they chose. */
export const PlayerPicture = ({ card, size, dot = true }: { card: Pick<Card, 'id' | 'photo' | 'avatar' | 'online'>; size?: number; dot?: boolean }) => (
  <Picture avatar={card.avatar} photo={usePhotoOf(card)} online={dot && card.online} {...(size ? { size } : {})} />
)
