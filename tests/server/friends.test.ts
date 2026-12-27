// Friends, profiles, challenges and the leaderboard, used the way a player does, and the way someone too curious would.
import { createClient } from '@supabase/supabase-js'
import { afterAll, describe, expect, it } from 'vitest'
import { KEY, URL, newPlayer, play, players, send, sql } from './helpers.ts'
import type { Player } from './helpers.ts'

interface Account extends Player {
  username: string
}
type Json = Record<string, any>

let count = 0
/** A signed-in account. Its name starts with something no other test uses. */
const newAccount = async (start = 'f'): Promise<Account> => {
  const player = await newPlayer()
  const username = `${start}_${Date.now().toString(36)}${(count += 1).toString(36)}`.slice(0, 20)
  const { email } = (await send('account', player.token, { action: 'register', username, password: 'correct horse battery' })) as unknown as { email: string }
  const { data } = await player.client.auth.signInWithPassword({ email, password: 'correct horse battery' })
  return { ...player, token: data.session!.access_token, username }
}

const ask = async (player: Player, name: string, args: Json = {}): Promise<Json> => {
  const { data, error } = await player.client.rpc(name, args)
  if (error) return { error: error.message }
  return data as Json
}
const befriend = async (one: Account, two: Account) => {
  expect(await ask(one, 'ask_friend', { p_username: two.username })).toEqual({ relation: 'asked' })
  expect(await ask(two, 'answer_friend', { p_username: one.username, p_yes: true })).toEqual({ relation: 'friends' })
}
const pairOfFriends = async (): Promise<[Account, Account]> => {
  const [one, two] = [await newAccount(), await newAccount()]
  await befriend(one, two)
  return [one, two]
}
const names = (list: Json[]) => list.map((card) => card['username'] as string)

/** A finished rated game in the past, straight into the database. */
const played = (white: Account, black: Account, winner: 'w' | 'b' | null, change = 10, days = 0, reason = 'resignation') =>
  sql(`insert into public.games (code, status, rated, white, black, white_name, black_name, white_rating, black_rating, white_change, black_change, winner, reason, ply, initial_ms, increment_ms, finished_at)
    values (private.new_code(), 'finished', true, '${white.id}', '${black.id}', 'a', 'b', 1200, 1200, ${change}, ${-change}, ${winner ? `'${winner}'` : 'null'}, '${reason}', 30, 180000, 0, now() - interval '${days} days')`)

const PHOTO = `data:image/jpeg;base64,${'A'.repeat(400)}`

afterAll(async () => {
  for (const player of players) await player.client.removeAllChannels()
})

describe('finding and adding friends', () => {
  it('needs an account', async () => {
    const guest = await newPlayer()
    for (const [name, args] of [['social', {}], ['find_players', { p_text: 'abc' }], ['ask_friend', { p_username: 'abc' }]] as const) {
      expect(await ask(guest, name, args), name).toEqual({ error: 'account-needed' })
    }
  })

  it('finds players by the start of their name, and shows a hidden one only for the whole name', async () => {
    const start = `find${Date.now().toString(36)}`
    const [me, open, hidden] = [await newAccount('me'), await newAccount(start), await newAccount(start)]
    await hidden.client.from('players').update({ visibility: 'friends' }).eq('id', hidden.id)
    const search = async (p_text: string) => (await ask(me, 'find_players', { p_text })) as unknown as Json[]
    expect(names(await search(start.toUpperCase()))).toEqual([open.username])
    const [exact] = await search(hidden.username)
    expect(exact).toMatchObject({ username: hidden.username, rating: null, online: null, relation: 'none' })
    expect(await search('f')).toEqual([])
    // Signs that mean something in a search are only letters here.
    expect(await search('%%')).toEqual([])
    expect(names(await search(me.username))).not.toContain(me.username)
  })

  it('asks, accepts, and shows both of them to each other', async () => {
    const [ada, bob] = [await newAccount(), await newAccount()]
    expect(await ask(ada, 'ask_friend', { p_username: ` ${bob.username.toUpperCase()} ` })).toEqual({ relation: 'asked' })
    expect(await ask(ada, 'ask_friend', { p_username: bob.username })).toEqual({ relation: 'asked' })
    expect(names((await ask(ada, 'social'))['asked'])).toEqual([bob.username])
    const before = await ask(bob, 'social')
    expect(names(before['asks'])).toEqual([ada.username])
    // A request doesn't show when someone is here.
    expect(before['asks'][0]).toMatchObject({ online: null, seen: null, photo: null })
    expect(await ask(ada, 'answer_friend', { p_username: bob.username, p_yes: true })).toEqual({ problem: 'gone' })
    expect(await ask(bob, 'answer_friend', { p_username: ada.username, p_yes: true })).toEqual({ relation: 'friends' })
    for (const [one, other] of [[ada, bob], [bob, ada]] as const) {
      const { friends } = await ask(one, 'social')
      expect(names(friends)).toEqual([other.username])
      expect(friends[0]).toMatchObject({ online: true, rating: 1200, playing: false })
    }
  })

  it('makes friends at once when both ask', async () => {
    const [ada, bob] = [await newAccount(), await newAccount()]
    const answers = await Promise.all([ask(ada, 'ask_friend', { p_username: bob.username }), ask(bob, 'ask_friend', { p_username: ada.username })])
    expect(answers.map((answer) => answer['relation']).sort()).toEqual(['asked', 'friends'])
    expect(names((await ask(ada, 'social'))['friends'])).toEqual([bob.username])
  })

  it('lets a declined request rest for a week, unless the other side changes its mind', async () => {
    const [ada, bob] = [await newAccount(), await newAccount()]
    await ask(ada, 'ask_friend', { p_username: bob.username })
    expect(await ask(bob, 'answer_friend', { p_username: ada.username, p_yes: false })).toEqual({ relation: 'none' })
    expect((await ask(ada, 'social'))['asked']).toEqual([])
    expect(await ask(ada, 'ask_friend', { p_username: bob.username })).toEqual({ problem: 'declined' })
    expect((await ask(bob, 'social'))['asks']).toEqual([])
    expect(await ask(bob, 'ask_friend', { p_username: ada.username })).toEqual({ relation: 'friends' })
  })

  it('ends a friendship for both, and takes back a request', async () => {
    const [ada, bob] = await pairOfFriends()
    expect(await ask(bob, 'remove_friend', { p_username: ada.username })).toEqual({ relation: 'none' })
    for (const player of [ada, bob]) expect((await ask(player, 'social'))['friends']).toEqual([])
    await ask(ada, 'ask_friend', { p_username: bob.username })
    // The one who was asked can't remove the request that way, only decline it.
    await ask(bob, 'remove_friend', { p_username: ada.username })
    expect((await ask(bob, 'social'))['asks']).toHaveLength(1)
    await ask(ada, 'remove_friend', { p_username: bob.username })
    expect((await ask(bob, 'social'))['asks']).toEqual([])
  })

  it('refuses strangers’ names, yourself and too many open requests', async () => {
    const ada = await newAccount()
    expect(await ask(ada, 'ask_friend', { p_username: 'nobody_has_this' })).toEqual({ problem: 'missing' })
    expect(await ask(ada, 'ask_friend', { p_username: ada.username })).toEqual({ problem: 'self' })
    const others = sql(`select string_agg(id::text, ',') from (select id from public.players where id <> '${ada.id}' limit 30) p`).split(',')
    sql(`insert into private.friends (low, high, asked_by) values ${others.map((id) => `(least('${id}'::uuid, '${ada.id}'), greatest('${id}'::uuid, '${ada.id}'), '${ada.id}')`).join(',')}`)
    const bob = await newAccount()
    expect(await ask(ada, 'ask_friend', { p_username: bob.username })).toEqual({ problem: 'too-many' })
    sql(`delete from private.friends where asked_by = '${ada.id}'`)
  })

  it('a blocked player can’t find, ask or see the one who blocked them, and isn’t told', async () => {
    const [ada, bob] = await pairOfFriends()
    expect(await ask(ada, 'block_player', { p_username: bob.username, p_on: true })).toEqual({ relation: 'blocked' })
    expect((await ask(ada, 'social'))['blocked']).toEqual([bob.username])
    expect((await ask(bob, 'social'))['friends']).toEqual([])
    expect(await ask(bob, 'find_players', { p_text: ada.username })).toEqual([])
    expect(await ask(bob, 'ask_friend', { p_username: ada.username })).toEqual({ problem: 'missing' })
    expect(await ask(bob, 'player_profile', { p_username: ada.username })).toBeNull()
    expect(await ask(bob, 'send_challenge', { p_username: ada.username, p_initial: 180000, p_increment: 0, p_color: 'w', p_rated: false })).toEqual({ problem: 'not-friends' })
    expect(await ask(ada, 'ask_friend', { p_username: bob.username })).toEqual({ problem: 'blocked' })
    await ask(ada, 'block_player', { p_username: bob.username, p_on: false })
    expect(await ask(bob, 'ask_friend', { p_username: ada.username })).toEqual({ relation: 'asked' })
  })
})

describe('what others get to see', () => {
  it('shows statistics to everyone, to friends or to nobody', async () => {
    const [ada, bob] = await pairOfFriends()
    const eve = await newAccount()
    const nobody = createClient(URL, KEY, { auth: { persistSession: false } })
    await ada.client.from('players').update({ stats: { moves: { labels: { brilliant: 7 } } } }).eq('id', ada.id)
    const seen = async (client: Player['client']) => (await client.rpc('player_profile', { p_username: ada.username })).data as Json
    const show = async (visibility: string) => expect((await ada.client.from('players').update({ visibility }).eq('id', ada.id)).error).toBeNull()

    for (const client of [nobody, eve.client, bob.client, ada.client]) {
      expect(await seen(client)).toMatchObject({ open: true, rating: 1200, stats: { moves: { labels: { brilliant: 7 } } } })
    }
    expect((await seen(nobody))['joined']).toBeGreaterThan(Date.now() - 600_000)
    await show('friends')
    for (const client of [nobody, eve.client]) {
      expect(await seen(client)).toMatchObject({ username: ada.username, open: false, rating: null, stats: null, joined: null, history: null, record: null, online: null })
    }
    expect(await seen(bob.client)).toMatchObject({ open: true, stats: { moves: {} } })
    await show('nobody')
    expect(await seen(bob.client)).toMatchObject({ open: false, stats: null, relation: 'friends' })
    expect(await seen(ada.client)).toMatchObject({ open: true, me: true })
    expect((await ada.client.from('players').update({ visibility: 'aliens' }).eq('id', ada.id)).error).not.toBeNull()
  })

  it('shows a photo to friends only, and takes nothing but a small picture', async () => {
    const [ada, bob] = await pairOfFriends()
    const eve = await newAccount()
    const guest = await newPlayer()
    const photo = async (player: Player) => (await player.client.from('photos').select('image').eq('player', ada.id)).data
    expect((await ada.client.from('photos').upsert({ player: ada.id, image: PHOTO })).error).toBeNull()
    expect(await photo(bob)).toEqual([{ image: PHOTO }])
    expect((await ask(bob, 'social'))['friends'][0]['photo']).toBeGreaterThan(0)
    expect(await photo(eve)).toEqual([])
    expect(await photo(guest)).toEqual([])
    expect(await ask(eve, 'player_profile', { p_username: ada.username })).toMatchObject({ photo: null, avatar: 'pawn' })
    for (const image of ['data:image/svg+xml;base64,PHN2Zz4=', 'https://example.com/me.jpg', `data:image/jpeg;base64,${'A'.repeat(70_000)}`, `${PHOTO}" onerror="x`]) {
      expect((await ada.client.from('photos').upsert({ player: ada.id, image })).error, image.slice(0, 40)).not.toBeNull()
    }
    expect((await eve.client.from('photos').upsert({ player: ada.id, image: PHOTO })).error).not.toBeNull()
    expect((await guest.client.from('photos').insert({ player: guest.id, image: PHOTO })).error).not.toBeNull()
    await ask(ada, 'remove_friend', { p_username: bob.username })
    expect(await photo(bob)).toEqual([])
  })

  it('tells friends who is here, unless that is switched off', async () => {
    const [ada, bob] = await pairOfFriends()
    const card = async () => (await ask(bob, 'social'))['friends'][0] as Json
    expect(await card()).toMatchObject({ online: false, seen: null })
    await ask(ada, 'social')
    expect(await card()).toMatchObject({ online: true })
    sql(`update private.online set seen_at = now() - interval '10 minutes' where player = '${ada.id}'`)
    expect(await card()).toMatchObject({ online: false, playing: null })
    expect((await card())['seen']).toBeGreaterThan(0)
    await ada.client.from('players').update({ show_online: false }).eq('id', ada.id)
    expect(await card()).toMatchObject({ online: null, seen: null, playing: null })
  })

  it('keeps the score between two players from each one’s side, with their games', async () => {
    const [ada, bob] = [await newAccount(), await newAccount()]
    played(ada, bob, 'w', 12, 3)
    played(bob, ada, 'b', -9, 2)
    played(ada, bob, null, 0, 1)
    played(bob, ada, 'w', 8, 0)
    played(ada, bob, null, 0, 0, 'aborted')
    const { versus, record, history } = await ask(ada, 'player_profile', { p_username: bob.username })
    expect(versus).toMatchObject({ white: { win: 1, draw: 1, loss: 0 }, black: { win: 1, draw: 0, loss: 1 } })
    expect(versus['games']).toHaveLength(4)
    expect(versus['games'][0]).toMatchObject({ color: 'b', winner: 'w', reason: 'resignation', ply: 30 })
    expect(record).toEqual({ win: 1, draw: 1, loss: 2 })
    // Bob's rating after each game, oldest first.
    expect(history.map((point: [number, number]) => point[1])).toEqual([1188, 1191, 1200, 1208, 1200])
    const other = await ask(bob, 'player_profile', { p_username: ada.username })
    expect(other['versus']).toMatchObject({ white: { win: 1, draw: 0, loss: 1 }, black: { win: 0, draw: 1, loss: 1 } })
    // Nobody else learns about them this way.
    expect((await ask(await newAccount(), 'player_profile', { p_username: bob.username }))['versus']['games']).toEqual([])
  })
})

describe('challenges', () => {
  const blitz = { p_initial: 180_000, p_increment: 2000, p_color: 'w', p_rated: false }
  const incoming = async (player: Player) => ((await ask(player, 'social'))['challenges'] as Json[]).filter((entry) => !entry['mine'])

  it('go from a friend to a board where both sit, with the right side and clock', async () => {
    const [ada, bob] = await pairOfFriends()
    await ask(ada, 'social')
    expect((await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz, p_rated: true }))['id']).toBeTruthy()
    const [challenge] = await incoming(bob)
    expect(challenge).toMatchObject({ who: { username: ada.username }, initial_ms: 180_000, increment_ms: 2000, color: 'w', rated: true, game: null })
    // Only the one who was asked can answer.
    expect(await ask(ada, 'answer_challenge', { p_id: challenge!['id'], p_yes: true })).toEqual({ problem: 'gone' })
    const { code } = await ask(bob, 'answer_challenge', { p_id: challenge!['id'], p_yes: true })
    const mine = (await ask(ada, 'social')) as Json
    expect(mine['challenges'][0]).toMatchObject({ mine: true, game: code })
    expect(mine['games'][0]).toMatchObject({ code, color: 'w', my_turn: true, username: bob.username, avatar: 'pawn', rated: true })
    expect((await ask(bob, 'social'))['games'][0]).toMatchObject({ code, color: 'b', my_turn: false })
    const opened = (await play(ada, 'look', { code })) as Json
    expect(opened['game']).toMatchObject({ status: 'active', white: ada.id, black: bob.id, initial_ms: 180_000, white_avatar: 'pawn' })
    expect((await play(ada, 'move', { game: opened['game'].id, ply: 0, move: 'e2e4' })).status).toBe(200)
    // Someone in the middle of a game with a clock can't start another one.
    sql(`update private.challenges set created_at = now() - interval '1 minute' where id = '${challenge!['id']}'`)
    await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })
    const [again] = await incoming(bob)
    expect(await ask(bob, 'answer_challenge', { p_id: again!['id'], p_yes: true })).toEqual({ problem: 'busy' })
    expect(await ask(bob, 'answer_challenge', { p_id: challenge!['id'], p_yes: true })).toEqual({ problem: 'gone' })
  })

  it('are only for friends, and only with a real clock', async () => {
    const [ada, bob] = await pairOfFriends()
    const eve = await newAccount()
    expect(await ask(eve, 'send_challenge', { p_username: ada.username, ...blitz })).toEqual({ problem: 'not-friends' })
    for (const wrong of [{ p_initial: 5 }, { p_color: 'green' }, { p_increment: null }, { p_initial: null, p_increment: null, p_rated: true }]) {
      expect((await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz, ...wrong }))['error'], JSON.stringify(wrong)).toBeTruthy()
    }
    expect(await incoming(bob)).toEqual([])
  })

  it('can be taken back, declined, and run out', async () => {
    const [ada, bob] = await pairOfFriends()
    const { id } = await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })
    expect(await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })).toEqual({ problem: 'too-soon' })
    expect(await ask(bob, 'cancel_challenge', { p_id: id })).toEqual({ ok: false })
    expect(await ask(ada, 'cancel_challenge', { p_id: id })).toEqual({ ok: true })
    expect(await incoming(bob)).toEqual([])
    const second = await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })
    expect(await ask(bob, 'answer_challenge', { p_id: second['id'], p_yes: false })).toEqual({ ok: true })
    expect((await ask(ada, 'social'))['challenges']).toEqual([])
    const third = await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })
    sql(`update private.challenges set created_at = now() - interval '16 minutes' where id = '${third['id']}'`)
    expect(await incoming(bob)).toEqual([])
    expect(await ask(bob, 'answer_challenge', { p_id: third['id'], p_yes: true })).toEqual({ problem: 'gone' })
  })

  it('with a clock wait for both to be here, and without one don’t', async () => {
    const [ada, bob] = await pairOfFriends()
    const timed = await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz })
    sql(`delete from private.online where player = '${ada.id}'`)
    expect(await ask(bob, 'answer_challenge', { p_id: timed['id'], p_yes: true })).toEqual({ problem: 'away' })
    sql(`update private.challenges set created_at = now() - interval '1 minute' where id = '${timed['id']}'`)
    const slow = await ask(ada, 'send_challenge', { p_username: bob.username, p_initial: null, p_increment: null, p_color: 'b', p_rated: false })
    const { code } = await ask(bob, 'answer_challenge', { p_id: slow['id'], p_yes: true })
    const opened = (await play(bob, 'look', { code })) as Json
    expect(opened['game']).toMatchObject({ white: bob.id, black: ada.id, initial_ms: null })
    // Without a clock, nobody can claim the win after a minute.
    await play(bob, 'move', { game: opened['game'].id, ply: 0, move: 'e2e4' })
    await play(ada, 'move', { game: opened['game'].id, ply: 1, move: 'e7e5' })
    sql(`update private.presence set seen_at = now() - interval '2 days' where game = '${opened['game'].id}'`)
    expect((await play(bob, 'claim', { game: opened['game'].id })).refusal).toBe('still-here')
    // Nor is it cleared away while they are busy with life.
    sql(`alter table public.games disable trigger stamp_game; update public.games set updated_at = now() - interval '5 days' where id = '${opened['game'].id}'; alter table public.games enable trigger stamp_game`)
    sql('select private.close_left_games()')
    expect(sql(`select status from public.games where id = '${opened['game'].id}'`)).toBe('active')
    sql(`update private.presence set seen_at = now() - interval '8 days' where game = '${opened['game'].id}'`)
    expect((await play(bob, 'claim', { game: opened['game'].id })).game).toMatchObject({ status: 'finished', winner: 'w', reason: 'abandoned' })
  })

  it('count for the rating only ten times a day between the same two', async () => {
    const [ada, bob] = await pairOfFriends()
    for (let index = 0; index < 10; index += 1) played(ada, bob, 'w', 5)
    expect(await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz, p_rated: true })).toEqual({ problem: 'enough-rated' })
    expect((await ask(ada, 'send_challenge', { p_username: bob.username, ...blitz }))['id']).toBeTruthy()
  })
})

describe('people met in a game', () => {
  it('are offered as friends, unless they hide, are friends already or are blocked', async () => {
    const [me, bob, shy, eve] = [await newAccount(), await newAccount(), await newAccount(), await newAccount()]
    await shy.client.from('players').update({ visibility: 'friends' }).eq('id', shy.id)
    for (const [index, rival] of [bob, shy, eve].entries()) played(me, rival, 'w', 1, index)
    await ask(eve, 'block_player', { p_username: me.username, p_on: true })
    const social = await ask(me, 'social')
    expect(social['rivals']).toEqual([expect.objectContaining({ id: bob.id, username: bob.username, relation: 'none', online: null })])
    await ask(me, 'ask_friend', { p_username: bob.username })
    expect((await ask(me, 'social'))['rivals'][0].relation).toBe('asked')
    await ask(bob, 'answer_friend', { p_username: me.username, p_yes: true })
    const later = await ask(me, 'social')
    expect(later['rivals']).toEqual([])
    // Friends come with what it takes to load their photo. Strangers don't.
    expect(later['friends'][0].id).toBe(bob.id)
    expect((await ask(eve, 'player_profile', { p_username: bob.username }))['id']).toBeNull()
  })

  it('everyone gets their own card and privacy choices back', async () => {
    const me = await newAccount()
    await me.client.from('players').update({ visibility: 'nobody', show_online: false, avatar: 'horse' }).eq('id', me.id)
    expect((await ask(me, 'social'))['me']).toMatchObject({ id: me.id, username: me.username, avatar: 'horse', visibility: 'nobody', show_online: false, rating: 1200 })
  })
})

describe('the leaderboard', () => {
  it('ranks everyone who shows themselves by what the server has seen', async () => {
    const [ada, bob, shy, fresh] = [await newAccount(), await newAccount(), await newAccount(), await newAccount()]
    sql(`update public.players set rating = 2990, rated_games = 40 where id = '${ada.id}'`)
    sql(`update public.players set rating = 2980, rated_games = 1 where id = '${bob.id}'`)
    sql(`update public.players set rating = 2999, rated_games = 40, visibility = 'friends' where id = '${shy.id}'`)
    sql(`update public.players set rating = 2995, rated_games = 0 where id = '${fresh.id}'`)
    const nobody = createClient(URL, KEY, { auth: { persistSession: false } })
    const { data } = await nobody.rpc('leaderboard', { p_board: 'rating' })
    const rows = (data as Json)['rows'] as Json[]
    const place = (account: Account) => rows.find((row) => row['who'].username === account.username)
    expect(place(ada)).toMatchObject({ value: 2990 })
    expect(place(bob)!['place']).toBeGreaterThan(place(ada)!['place'])
    expect(place(shy)).toBeUndefined()
    expect(place(fresh)).toBeUndefined()
    expect(await ask(bob, 'leaderboard', { p_board: 'rating' })).toMatchObject({ mine: { value: 2980 }, hidden: false })
    expect(await ask(shy, 'leaderboard', { p_board: 'rating' })).toMatchObject({ mine: null, hidden: true })
    expect((await nobody.rpc('leaderboard', { p_board: 'puzzles' })).data).toEqual({ problem: 'bad-request' })
    sql(`update public.players set rating = 1200 where id in ('${ada.id}', '${bob.id}', '${shy.id}', '${fresh.id}')`)
  })

  it('counts what was won lately', async () => {
    const [ada, bob] = await pairOfFriends()
    played(ada, bob, 'w', 30, 2)
    played(ada, bob, 'w', 20, 12)
    played(bob, ada, null, 0, 1)
    const board = async (p_board: string) => ((await ask(ada, 'leaderboard', { p_board, p_friends: true }))['rows'] as Json[]).map((row) => [row['who'].username, row['value']])
    expect(await board('climbers')).toEqual([[ada.username, 30]])
    expect(await board('wins')).toEqual([[ada.username, 2]])
  })

  it('compares friends by puzzles and brilliant moves, whatever nonsense someone sends', async () => {
    const [ada, bob] = await pairOfFriends()
    const eve = await newAccount()
    const tell = (account: Account, stats: unknown) => account.client.from('players').update({ stats }).eq('id', account.id)
    await tell(ada, { puzzles: { rating: 1650.4 }, moves: { labels: { brilliant: 12 } } })
    await tell(bob, { puzzles: { rating: 'a lot' }, moves: { labels: { brilliant: 1e300 } } })
    await tell(eve, { puzzles: { rating: 3000 } })
    const board = async (p_board: string) => (await ask(ada, 'leaderboard', { p_board, p_friends: true }))['rows'] as Json[]
    expect((await board('puzzles')).map((row) => [row['who'].username, row['value']])).toEqual([[ada.username, 1650]])
    expect((await board('brilliant')).map((row) => row['value'])).toEqual([1_000_000, 12])
    expect((await tell(ada, ['no'])).error).not.toBeNull()
    expect((await tell(ada, { much: 'x'.repeat(20_000) })).error).not.toBeNull()
  })
})

describe('keeping hands off', () => {
  it('nobody can write a rating, read closed tables or use the server’s own tools', async () => {
    const [ada, bob] = await pairOfFriends()
    expect((await ada.client.from('players').update({ rating: 2800 }).eq('id', ada.id)).error).not.toBeNull()
    expect((await ada.client.from('players').select('id').eq('id', bob.id)).data).toEqual([])
    await ada.client.from('players').update({ avatar: 'queen' }).eq('id', bob.id)
    expect(sql(`select avatar from public.players where id = '${bob.id}'`)).toBe('pawn')
    for (const table of ['friends', 'blocks', 'online', 'challenges']) expect((await ada.client.from(table).select('*')).error, table).not.toBeNull()
    for (const [name, args] of [['tell', { p_player: bob.id, p_event: 'news' }], ['insert_game', {}], ['account', {}], ['server_create_game', { p_player: bob.id, p_color: 'w', p_initial: 60000, p_increment: 0 }]] as const) {
      expect((await ask(ada, name, args))['error'], name).toBeTruthy()
    }
    const nobody = createClient(URL, KEY, { auth: { persistSession: false } })
    for (const name of ['social', 'find_players', 'ask_friend']) expect((await nobody.rpc(name, name === 'social' ? {} : name === 'find_players' ? { p_text: 'ab' } : { p_username: 'ab' })).error, name).not.toBeNull()
  })

  it('news reaches only the player it is for', async () => {
    const [ada, bob] = [await newAccount(), await newAccount()]
    const listen = async (player: Account, id: string) => {
      const news: Json[] = []
      await player.client.realtime.setAuth(player.token)
      const channel = player.client.channel(`player:${id}`, { config: { private: true } }).on('broadcast', { event: 'news' }, (message) => news.push(message['payload'] as Json))
      const status = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => resolve('TIMEOUT'), 8000)
        channel.subscribe((state) => {
          if (state !== 'SUBSCRIBED' && state !== 'CHANNEL_ERROR') return
          clearTimeout(timer)
          resolve(state)
        })
      })
      return { news, status, channel }
    }
    const [own, spying] = [await listen(bob, bob.id), await listen(ada, bob.id)]
    expect(own.status).toBe('SUBSCRIBED')
    expect(spying.status).not.toBe('SUBSCRIBED')
    await ask(ada, 'ask_friend', { p_username: bob.username })
    for (let wait = 0; wait < 40 && !own.news.length; wait += 1) await new Promise((resolve) => setTimeout(resolve, 100))
    expect(own.news).toEqual([expect.objectContaining({ kind: 'asks' })])
    expect(spying.news).toEqual([])
  })

  it('a deleted account takes its friendships and photo along', async () => {
    const [ada, bob] = await pairOfFriends()
    await ada.client.from('photos').insert({ player: ada.id, image: PHOTO })
    await ask(ada, 'send_challenge', { p_username: bob.username, p_initial: 180_000, p_increment: 0, p_color: 'w', p_rated: false })
    expect((await send('account', ada.token, { action: 'delete' })).status).toBe(200)
    expect(await ask(bob, 'social')).toMatchObject({ friends: [], challenges: [] })
    expect(sql(`select count(*) from public.photos where player = '${ada.id}'`)).toBe('0')
  })
})
