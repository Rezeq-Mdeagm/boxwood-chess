import { Box, PageHead } from '../ui/controls.tsx'
import './profile.css'

interface Credit {
  name: string
  what: string
  license: string
  url: string
}

const LIBRARIES: readonly Credit[] = [
  { name: 'chess.js', what: 'The rules of chess', license: 'BSD 2-Clause', url: 'https://github.com/jhlywa/chess.js' },
  { name: 'React', what: 'The interface', license: 'MIT', url: 'https://react.dev' },
  { name: 'Three.js', what: 'Everything in 3D', license: 'MIT', url: 'https://threejs.org' },
  { name: 'React Three Fiber', what: 'The 3D board', license: 'MIT', url: 'https://github.com/pmndrs/react-three-fiber' },
  { name: 'Zustand', what: 'Keeps track of the game', license: 'MIT', url: 'https://github.com/pmndrs/zustand' },
  { name: 'Supabase', what: 'Online games and accounts', license: 'MIT', url: 'https://github.com/supabase/supabase-js' },
  { name: 'Workbox', what: 'Playing without internet', license: 'MIT', url: 'https://github.com/GoogleChrome/workbox' },
  { name: 'Lucide', what: 'Button icons', license: 'ISC', url: 'https://lucide.dev' },
  { name: 'qrcode-generator', what: 'QR codes for friend links', license: 'MIT', url: 'https://github.com/kazuhikoarase/qrcode-generator' },
]

const Out = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
)

export const Credits = () => (
  <main className="page" data-reading="">
    <PageHead title="Credits" back="/settings" />
    <Box className="credits">
      <section aria-labelledby="credit-engine">
        <h2 id="credit-engine">Stockfish, the computer opponent</h2>
        <p>
          The computer plays with Stockfish 19, one of the strongest chess engines in the world, made by the Stockfish
          developers. This is the lite single-threaded build for browsers by Nathan Rugg and Chess.com. Boxwood runs it
          unmodified, in its own worker.
        </p>
        <p>
          Stockfish is free software under the GNU General Public License, version 3. You can read{' '}
          <a href="/engine/LICENSE.txt">the full license</a>, get the source code of{' '}
          <Out href="https://github.com/nmrugg/stockfish.js">this browser build</Out>, and the source code of{' '}
          <Out href="https://github.com/official-stockfish/Stockfish">Stockfish itself</Out>.
        </p>
      </section>
      <section aria-labelledby="credit-data">
        <h2 id="credit-data">Puzzles and opening names</h2>
        <p>
          Every puzzle comes from the <Out href="https://database.lichess.org/#puzzles">Lichess puzzle database</Out>, and the
          opening names from the <Out href="https://github.com/lichess-org/chess-openings">Lichess list of openings</Out>. Lichess
          gives both away for any use (CC0).
        </p>
      </section>
      <section aria-labelledby="credit-art">
        <h2 id="credit-art">Pieces, boards, pictures and sounds</h2>
        <p>
          Made for Boxwood. All eight piece sets, the board textures, the menu pictures and every sound are original. The menu
          pictures show Boxwood's own 3D pieces and were rendered with <Out href="https://www.blender.org">Blender</Out>.
        </p>
      </section>
      <section aria-labelledby="credit-type">
        <h2 id="credit-type">Typefaces</h2>
        <p>
          <Out href="https://github.com/indestructible-type/Besley">Besley</Out> by Owen Earl, and{' '}
          <Out href="https://www.brailleinstitute.org/freefont/">Atkinson Hyperlegible Next</Out> by the Braille Institute.
          Both use the SIL Open Font License.
        </p>
      </section>
      <section aria-labelledby="credit-libraries">
        <h2 id="credit-libraries">Software</h2>
        <ul>
          {LIBRARIES.map((entry) => (
            <li key={entry.name}>
              <Out href={entry.url}>{entry.name}</Out>
              <br />
              <span className="muted">
                {entry.what}. {entry.license} license.
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="credit-own">
        <h2 id="credit-own">Boxwood</h2>
        <p>Boxwood itself is free software under the GNU General Public License, version 3 or later.</p>
      </section>
    </Box>
  </main>
)
