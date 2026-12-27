# Boxwood

A chess game for phones and computers. Learn chess from zero, play the computer at eight levels with or without a coach, find an opponent online, invite a friend by link, play face to face on one device, and solve 133,000 rated puzzles of 81 kinds. Add friends, challenge them, see who is ahead between the two of you, and climb the leaderboard. Review your games, win trophies, set up positions, share games as pictures or animations, restyle the board and pieces in 2D or 3D, and install it as an app that works offline.

**[Play it at boxwood-chess.vercel.app](https://boxwood-chess.vercel.app)**

![The main menu on a computer: carved chess pieces on a table in the evening, the name Boxwood in wooden letters, and wooden signs for playing the computer, playing people, face to face, puzzles and learning](docs/images/menu.jpg)

Built with React, TypeScript, Vite, chess.js, Stockfish 19, Three.js with React Three Fiber, Zustand and Supabase.

## What it looks like

![Four phones: the main menu, a game in which a lifted knight shows the squares it can go to, the same game on the 3D board, and a game face to face with the far player's pieces, name and clock turned around](docs/images/phones-play.jpg)

The main menu, a knight that shows where it can go, the same game in 3D, and a game face to face across one phone.

![Four phones: the review of a game with its brilliant move explained, the eight computer opponents, the friends page, and the choice of boards and pieces with a neon set](docs/images/phones-more.jpg)

A brilliant move in a game review, the eight computer opponents, the friends page, and one of the looks for the board and pieces.

<table>
  <tr>
    <td width="50%"><img src="docs/images/board-3d.jpg" alt="A game on the 3D board on a computer, with the moves and the buttons in a wooden panel beside it"><br>The 3D board</td>
    <td width="50%"><img src="docs/images/review.jpg" alt="The review of a finished game: a queen sacrifice has the blue mark of a brilliant move, and every other move has its own mark in the list"><br>Game review, with a mark and a reason for every move</td>
  </tr>
  <tr>
    <td><img src="docs/images/puzzles.jpg" alt="The puzzle page: today's puzzle, rated puzzles, puzzle rush and puzzle streak, and a cabinet of categories with their medals"><br>133,000 puzzles of 81 kinds</td>
    <td><img src="docs/images/learn.jpg" alt="The page for learning: lessons from the first move on, openings and endings"><br>Lessons, openings and endings</td>
  </tr>
</table>

The players, games and numbers in these pictures are made up.

## Run it

You need Node 22.15 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type check and production build into dist/
npm run preview    # serve the production build, with offline support
```

Everything except online play works without any setup.

## Turn on online play

1. Create a project at [supabase.com](https://supabase.com).
2. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), then create the tables and the two server functions:

   ```bash
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy
   ```

3. Copy `.env.example` to `.env.local` and fill in the project's URL and publishable key. On Vercel, add the same two variables to the project instead.
4. Optional: in the Supabase dashboard, under Authentication, then Sign In / Providers, turn on **Allow anonymous sign-ins**. Guests then sign in directly. Without it, the `account` function creates guests, up to 30 an hour from one address.

The browser only ever gets the publishable key. The server functions use the project's secret key, which Supabase gives them by itself.

Supabase pauses free projects after about a week of little use, and emails you a week before. The app then says that the game server isn't answering. You can restore the project from its dashboard.

## Put it online

Import the repository in [Vercel](https://vercel.com), add the two variables above and deploy. `vercel.json` has the rest. Any other static host works too, as long as unknown addresses return `index.html`.

## Tests

```bash
npm test                 # rules, clocks, engine, puzzles, themes, and several devices with one account
npm run test:e2e         # full play-throughs in a browser, at phone and computer size
npm run test:server      # the database and server functions, including attempts to cheat
```

- Browser tests need `npx playwright install chromium` once, or `CHROMIUM_PATH` set to a browser you have. Run `npm run build` first.
- Server tests need a local Supabase: `supabase start`, then `supabase functions serve`.
- To include the two-browser online tests, build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` set to the local Supabase, then run `ONLINE=1 npm run test:e2e -- online account friends`.

## Rebuild the data and artwork

Everything here is already built. These commands make it again:

| Command | What it does |
| --- | --- |
| `npm run puzzles` | Downloads the Lichess puzzle database (about 300 MB) and writes the pack to its folder in `public/puzzle-files`. Add `-- FILE` to use a copy you have |
| `npm run openings` | Fetches the Lichess opening names |
| `npm run models` | Builds the six 3D pieces from their outlines |
| `npm run pieces` | Photographs the 3D pieces for the 2D board. Needs Chromium |
| `npm run pixels`, `npm run textures`, `npm run icons`, `npm run fonts` | The Pixel set, the board textures, the app icons and the trimmed fonts |
| `npm run art` | Renders the menu pictures in Blender: the table, the logo, the wood and brass parts, the opponents and the profile pictures. Takes about an hour and a half. `scripts/art/build.sh` lists what it needs |
| `npm run functions:core` | Copies the shared rules to the server functions. A test fails if you forget |

## How it is put together

| Folder | What is in it |
| --- | --- |
| `src/core` | The game itself, with no interface code. The app and the server share it |
| `src/menu` | The room behind the menus, its icons and arrow-key control. The pictures are in `public/menu` |
| `src/engine` | Talks to Stockfish in its own worker, one search at a time |
| `src/board`, `src/board3d` | The 2D and 3D boards. They share one set of rules for touching pieces |
| `src/pieces`, `src/theme` | The eight piece sets, the boards and the customizer |
| `src/puzzles`, `src/review` | Puzzle modes and game review |
| `src/learn` | Lessons, the opening trainer, endings and the square finder |
| `src/progress`, `src/stats` | Statistics, trophies and daily goals |
| `src/social` | Friends, challenges, other players' pages, what others may see, and profile pictures |
| `src/setup`, `src/share` | The position editor, and pictures and animations to share |
| `src/online` | Friend links, quick matches, accounts and syncing |
| `src/sound` | Every sound, made in code by a background worker |
| `src/state` | Settings, saved games and the game in progress |
| `supabase` | The database and the two server functions |
| `docs/images` | The pictures in this file |

Stockfish runs unmodified from `public/engine`.

## Decisions made along the way

**The game**

- It is called Boxwood, after the wood that pale chess pieces are made from.
- Clocks start after both sides have made their first move, so nobody loses time to a slow start.
- Running out of time is a draw when the other side couldn't give checkmate even with help. That is the official rule, and it is slightly wider than counting pieces.
- The third repetition and the fifty-move rule end a game at once. Nobody has to claim them.
- A tap moves the piece first. Everything else, such as the move list and saving, follows once the piece is moving.
- On one device, a clock pauses while the app is closed or hidden. Online, it never does.
- Hints and undo are free, but a game that used them doesn't move the auto level.
- The computer agrees to a draw only after move 20, and only when it isn't clearly better.

**Face to face**

- Two players at one device have their own place on the main menu, apart from everything that needs the internet.
- "How do you sit?" has three answers. Side by side, the board stays as it is. Across the table, the player on the far side gets their pieces, their name and their clock the right way up. Passing it on, the board turns to whoever is next. It can be changed during a game.
- The 3D board shows both sides standing up, so there only the far side's name and clock are turned.

**Online**

- "Play people" starts with the quick match, then come friends and an invitation by link. A quick match is rated, so it always has a clock. An invitation can do without one.
- If the game server doesn't answer, that page says so and offers a game face to face instead.
- One address holds a whole game: the invitation, the game and its result. Refreshing it always brings you back.
- A friend taps Play before joining. That lets them add a name first, and stops link previews from taking the seat.
- Leaving before both sides have moved cancels the game. Nobody loses rating.
- A draw can be offered again after three more moves each.
- A dropped player's clock keeps running. After 60 seconds without a sign of life, the other player can claim the win.
- Live updates arrive over a private channel. If a network blocks that, the app asks the server every second and a half instead.
- Ratings start at 1200 and move faster for the first 30 games.

**Accounts**

- An account is a user name and a password, with no email. That stores nothing personal. A forgotten password can't be sent to anyone, but every device that is still signed in can set a new one. That signs out all the others.
- Everything is saved on the device first. The account gets a copy a few seconds after each change, and at once when the app goes to the background. The profile page says whether everything has arrived.
- Nothing is sent before the account's newest copy has been read and joined with what is here. Settings are joined one by one, progress keeps the better result, and the newer copy of a game wins. What you just did on a device is never undone by an older copy.
- A game goes from all devices only when you delete it. If a browser loses its storage, the games come back from the account.
- The account keeps the newest 300 games. Older ones stay on the devices that have them.
- Signing out takes the account's games, progress, name and picture off the device as soon as they are safe on the server, so the next person on a shared computer starts fresh. If the server can't be reached, you can sign out and keep everything on the device instead.
- A bad connection never turns an account into a guest. If a sign-in has really ended, for example after a new password, the profile page says so and nothing on the device is lost.
- Trying to create an account again after a lost answer signs you in, as long as the password is the same.

**Friends and other players**

- Friends need an account, because a guest has no name that others could find. The leaderboard can be read without one.
- Everyone starts with open statistics, and the form for a new account says so. "Who sees your statistics" has three answers: everyone, friends or nobody. Those who don't choose everyone aren't on the leaderboard and are only found by their whole name. With nobody, the server's copy is deleted.
- Your own photo is only ever shown to friends. Nobody looks through photos here, so strangers see the character you picked instead. Names are user names, and openings are only shown if they are on the list of openings, so there is no place to write something to strangers.
- Two people who ask each other become friends at once. A request that was turned down can be repeated after a week. Someone you block can't find, ask or challenge you, and isn't told.
- A challenge with a clock stays open for 15 minutes and starts as soon as it is accepted. The server checks that the sender is still there. Without a clock it can wait for three days, and the game stays under Friends until it is over. Someone who doesn't move for a week can lose it.
- Friends can play rated games, at most ten a day against each other, so two accounts can't push each other up all day.
- A bar with the challenge comes up on menu pages only. While a board is in use, there is just a short message.
- "Here now" means that the app was open in the last 75 seconds. It can be switched off.
- The leaderboard for everyone only uses what the server has seen itself: ratings, rating gained in 7 days and rated wins in 30 days. Puzzles, brilliant moves and trophies are counted on each player's device, so nobody can check them. They are compared among friends only.
- What another player's device has sent is checked piece by piece before it is shown.
- "You two" shows the score by color, both of your numbers side by side, every kind of move you played against each other, and each game, ready to review.

**Puzzles**

- The pack holds 133,000 puzzles, picked from the 6 million of the Lichess collection. Only puzzles that people like and that have been played often get in, spread over all levels from 400 to 3000. Each one is played through with the rules before it is saved.
- Every one of the 81 kinds has more than a thousand puzzles, and most have two or three thousand. The rarest ones chose first when the pack was put together.
- Most easy puzzles in the collection are checkmates. Rated puzzles, the rush and the streak take at most a third of them, so they stay varied.
- A named mate is shown by its most typical position, and an opening by its first moves. The mates come from the ends of real puzzles, with only the pieces that matter, and a test checks that each one is a checkmate.
- Medals ask for the same in every category now. A medal that was won when a category had only a few puzzles stays won.
- The daily puzzle changes at midnight UTC, so everyone gets the same one. The 1,500 daily puzzles are kept out of the other modes.
- A changed pack needs a new number in `src/puzzles/library.ts`, because devices keep the files. Whoever had saved all puzzles for offline use gets the new ones by itself. The files of the first pack are still there for apps that haven't updated yet.
- A puzzle counts as seen once it is opened. The app starts over only when none are left.
- There are 39 categories in five groups. Each keeps its own count and success rate, and gives a bronze, silver, gold and crystal medal after 5, 20, 50 and 120 clean solves. Small categories ask for less.
- Only the first try at a new puzzle counts. A puzzle that goes wrong waits under "Your mistakes" until it is solved without help.
- A right move is marked brilliant when it gives something up and still wins, and tricky when it is easy to overlook: no check and no capture, a pawn that becomes less than a queen, or a pawn taken en passant.
- The explanations are read off the board, move by move: captures, forks, pins, skewers, opened lines, forced replies and threatened mates. When nothing certain can be said, they say less. A test compares them with the tags on real puzzles.
- Earlier daily puzzles can be caught up on, but only today's keeps a streak going.

**Review and coach**

- A move is an inaccuracy when it gives away 5 points of winning chances out of 100, a mistake at 10 and a blunder at 15. A mistake that lets the other side off the hook, without losing the game, is a missed chance.
- Brilliant means the move gives something up, is as good as the best move, and the game wasn't won anyway. Great means nothing else came close, and it wasn't just taking back or taking something free. Book moves follow a named opening.
- Accuracy uses the curve Lichess publishes for turning lost winning chances into a score, halfway between the plain average and the harmonic one, so one disaster shows.
- Mistakes in games you played and reviewed come back under "From your games" in the puzzles, until you find a better move.
- The analysis board names every opening that is one move away. The order follows how many named lines go through each move.
- Every mistake says what it allows, with a red arrow, and what was better, with a green one. "Show me" plays the better line on the board.
- The engine looks at each position for up to a quarter of a second, which takes under a minute for most games.
- The coach looks at each of your moves before the computer answers, with the same labels. It stops the game at a mistake or a blunder so you can take it back, and points out what the computer threatens. It needs time, so games with the coach have no clock, and they don't move the auto level.

**Learn**

- 19 lessons with 62 tasks go from the first rook move to forks and pins. chess.js decides every move, any move that does the job counts, and a test proves that each task can be done in the number of moves it promises.
- The first lessons leave the kings off the board, so nothing distracts from the piece being taught.
- The opening trainer has 23 openings with 88 lines. The moves and names come from the Lichess list, and a test checks that every line ends in a named position of that list. The first time each move is shown with a reason, and after that it goes from memory.
- Ten endings are played out against the engine at full strength, with the coach watching. The basic checkmates start from a new random position every time. Stockfish confirmed that every one of them is a win or a draw as promised.
- Three stars mean no slips, two mean one or two, and one means it is done. Only the best result is kept.
- Games that start from a set position, such as an ending or the end of an opening line, don't count for or against a level.

**Progress**

- Everything on the statistics page is worked out from the games saved on the device, the puzzles tried and the lessons done. Games from a set position, imported games and games between two people on one device don't count as yours.
- The statistics have four sections: results, moves, rating and puzzles. Under moves, every move you played is counted by how good it was, from brilliant to blunder.
- Counting moves needs a review. So finished games are reviewed by themselves, one at a time, while no board is open and the app is in front. Games from before that can be reviewed with one tap. A switch in the settings turns it off.
- There are 30 trophies, most of them in steps from bronze to crystal. A trophy stays won, even if the games behind it are deleted.
- Three small goals a day: the daily puzzle, one finished game, and five puzzles or something new learned. Any of them keeps the row of days going.
- Newcomers get one question on the main menu: how well do you play? It sets the first opponent, the coach and the first puzzles, and it can be ignored.
- With an account, lessons, trophies and goals follow you to other devices, and the better result wins.

**Pictures**

- There are 24 pictures to choose from for everyone, all of them characters made from the game's own pieces.
- You can use a photo instead. It is cropped and made small on the device, which also removes what cameras hide in a file, such as the place.

**Setting up and sharing**

- The editor accepts any legal position. It says in words what is missing, such as a king or whose move it has to be, and castling is offered only where king and rook are at home.
- Shared pictures use the player's own board, pieces and colors. The animation of a game stores only the squares that change, so a long game stays small. Both are made on the device, and nothing is uploaded.

**The menus**

- The planks on the main menu are ways to play and learn. The shelf below them holds the rest: board, friends, leaders, profile and settings. A red number on Friends counts the requests, challenges and moves that wait for you.
- Every menu is a place, not a page. One rendered table stays behind all of them, and the camera moves in when you open one. It is night there in the dark look and morning in the light look.
- Everything you can press is an object: a wooden plank, a brass plate for the main action, a tile, or a round token. The option in use is always the brass one.
- The parts are rendered once from the game's own 3D pieces and stretched in nine parts, so they cost about as much as one photo and stay sharp at any size.
- The eight levels are eight opponents, from a plain wooden pawn to a crystal king. A crown marks everyone you have beaten.
- Arrow keys walk through the main menu. Swiping changes the opponent.
- The profile and the Learn section are split into four tabs each, so no page gets long.
- The background color you choose becomes the cloth on the table and inside every box.

**Touch, sound and motion**

- A picked piece lifts off the board, and a glass bead travels to every square it can reach. Pieces it can take get a red target.
- Checkmate has a sound of its own, and the king falls over. A short fanfare follows a win, and a low ending follows a loss.
- People who ask their device for less motion get none of this movement.

**How it looks**

- Wood is the default set, on a walnut board and a green baize background.
- The king's cross is larger in the small 2D pictures than in 3D, where it would otherwise disappear.
- The four drawn sets have their own 3D look: satin plastic for Tournament, plain facets for Minimal, dark glass with lit edges for Neon and blocks for Pixel.
- Three.js dropped its old soft-shadow option, so the 3D board blurs shadows with more samples instead.
- The 3D board times one frame when it opens and picks its quality from that. It steps down again if the frame rate ever drops.

**License**

- Boxwood uses the GPL, version 3 or later, to match Stockfish.

## Known limits

- The live opponent feed and news about friends depend on Supabase. The free plan allows 200 people connected at once. Beyond that, the app asks every so often instead.
- There are no notifications while the app is closed. A challenge or a move without a clock shows up the next time you open it.
- Level names say what an opponent feels like. The numbers are the engine's own scale, not a rating from any website.
- Very old phones without WebGL 2 can't show the 3D board, and stay on the flat one.

## Credits

Stockfish by the Stockfish developers (GPLv3), browser build by Nathan Rugg and Chess.com. Puzzles and opening names from Lichess (CC0). Besley and Atkinson Hyperlegible Next (SIL Open Font License). The app has a full list under Settings, then Credits.
