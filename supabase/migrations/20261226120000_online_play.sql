-- Online play for Boxwood.
--
-- Players can read their own games and nothing can write to a game except the server functions below.
-- Moves are checked by the "play" Edge Function, which shares the game's rules code, then saved here.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Guest' check (char_length(name) between 1 and 24 and name !~ '[[:cntrl:]]'),
  -- Only accounts have a user name. Guests don't.
  username text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  rating integer not null default 1200,
  rated_games integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  -- The unguessable part of a friend link.
  code text not null unique,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  rated boolean not null default false,
  white uuid references public.players (id) on delete set null,
  black uuid references public.players (id) on delete set null,
  white_name text,
  black_name text,
  white_rating integer,
  black_rating integer,
  -- Null means no clock.
  initial_ms integer check (initial_ms between 60000 and 10800000),
  increment_ms integer check (increment_ms between 0 and 180000),
  -- Every move so far, such as "e2e4 e7e5", and the position after them.
  moves text not null default '',
  ply integer not null default 0,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  -- Time left when the current turn began, and when that was. A null start means no clock is running.
  white_ms integer,
  black_ms integer,
  turn_started_at timestamptz,
  -- Whether each side could still give checkmate. Decides if running out of time loses or draws.
  white_can_mate boolean not null default true,
  black_can_mate boolean not null default true,
  draw_offer text check (draw_offer in ('w', 'b')),
  -- The last half-move at which each side offered a draw, so offers can't be repeated every second.
  white_offer_ply integer,
  black_offer_ply integer,
  winner text check (winner in ('w', 'b')),
  reason text,
  white_change integer,
  black_change integer,
  rematch_offer text check (rematch_offer in ('w', 'b')),
  rematch_game uuid references public.games (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Set by the server on every change and sent with it, so a wrong device clock doesn't matter.
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create index games_white on public.games (white, updated_at desc);
create index games_black on public.games (black, updated_at desc);
create index games_open on public.games (updated_at) where status <> 'finished';
create index games_rematch on public.games (rematch_game) where rematch_game is not null;

-- Players looking for a match.
create table private.seeks (
  player uuid primary key references public.players (id) on delete cascade,
  control text not null,
  rating integer not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  game uuid references public.games (id) on delete cascade
);
create index seeks_control on private.seeks (control, rating) where game is null;
create index seeks_game on private.seeks (game) where game is not null;

-- When each player was last heard from in a game.
create table private.presence (
  game uuid not null references public.games (id) on delete cascade,
  player uuid not null references public.players (id) on delete cascade,
  seen_at timestamptz not null default now(),
  said_at timestamptz,
  primary key (game, player)
);
create index presence_player on private.presence (player);

-- Settings, themes, puzzle progress and saved games for signed-in players.
create table public.player_data (
  player uuid not null references public.players (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  data jsonb not null check (pg_column_size(data) < 200000),
  updated_at timestamptz not null default now(),
  primary key (player, key)
);

-- Limits how many guests one address can create.
create table private.guest_limits (
  address text not null,
  hour timestamptz not null,
  count integer not null default 1,
  primary key (address, hour)
);

-- ---------------------------------------------------------------------------------------------
-- Who can read and change what
-- ---------------------------------------------------------------------------------------------

alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.player_data enable row level security;
alter table private.seeks enable row level security;
alter table private.presence enable row level security;
alter table private.guest_limits enable row level security;

revoke all on public.players, public.games, public.player_data from anon, authenticated;
grant select on public.players, public.games to authenticated;
grant update (name) on public.players to authenticated;
grant select, insert, update, delete on public.player_data to authenticated;
grant all on public.players, public.games, public.player_data to service_role;

-- Opponents' names and ratings are copied into each game, so nobody needs to look up anyone else.
create policy "Players can see themselves" on public.players for select to authenticated
  using (id = (select auth.uid()));
create policy "Players can rename themselves" on public.players for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- There are no insert, update or delete policies on games, so only server functions can change one.
create policy "Players can read their own games" on public.games for select to authenticated
  using ((select auth.uid()) in (white, black));

-- Guests keep everything on their own device. Only accounts store it here.
create function private.has_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players where id = (select auth.uid()) and username is not null)
$$;

create policy "Accounts manage their own data" on public.player_data for all to authenticated
  using (player = (select auth.uid()))
  with check (player = (select auth.uid()) and (select private.has_account()));

create function private.limit_player_data() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Saving an entry again is always fine. Only new ones take up room.
  if not exists (select 1 from public.player_data where player = new.player and key = new.key)
    and (select count(*) from public.player_data where player = new.player) >= 320 then
    raise exception 'This account has no room for more';
  end if;
  return new;
end $$;

create trigger limit_player_data before insert on public.player_data for each row execute function private.limit_player_data();

-- The server's own time decides which copy is newer, not the clock of whichever device saved it.
create function private.stamp_player_data() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger stamp_player_data before insert or update on public.player_data for each row execute function private.stamp_player_data();

-- ---------------------------------------------------------------------------------------------
-- New players
-- ---------------------------------------------------------------------------------------------

create function private.add_player() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.players (id, name)
  values (new.id, 'Guest ' || (1000 + floor(random() * 9000))::int)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger add_player after insert on auth.users for each row execute function private.add_player();

-- ---------------------------------------------------------------------------------------------
-- Live updates: every saved change goes to both players on the game's private channel
-- ---------------------------------------------------------------------------------------------

create function private.stamp_game() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger stamp_game before update on public.games for each row execute function private.stamp_game();

create function private.broadcast_game() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.broadcast_changes('game:' || new.id::text, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  return null;
end $$;

create trigger broadcast_game after update on public.games for each row execute function private.broadcast_game();

-- Players may listen to their own game's channel and show that they are here.
-- They may not send anything else on it, so a message on the channel always comes from the server.
create function private.plays_in(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.games g
    where 'game:' || g.id::text = p_topic and (select auth.uid()) in (g.white, g.black)
  )
$$;
grant usage on schema private to authenticated;
revoke all on function private.plays_in(text) from public, anon;
grant execute on function private.plays_in(text) to authenticated;

create policy "Players listen to their games" on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence') and private.plays_in((select realtime.topic())));
create policy "Players show they are here" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'presence' and private.plays_in((select realtime.topic())));

-- ---------------------------------------------------------------------------------------------
-- Ratings: the usual Elo formula. New players move faster until they have played 30 games.
-- ---------------------------------------------------------------------------------------------

create function private.next_rating(p_rating integer, p_opponent integer, p_score numeric, p_games integer) returns integer
language sql immutable set search_path = '' as $$
  select greatest(100, round(
    p_rating
    + (case when p_games < 30 then 40 when p_rating >= 2400 then 10 else 20 end)
    * (p_score - 1 / (1 + power(10::numeric, (p_opponent - p_rating) / 400.0)))
  ))::integer
$$;

-- ---------------------------------------------------------------------------------------------
-- Game steps. Only the server may call these.
-- ---------------------------------------------------------------------------------------------

create function private.turn_of(p_fen text) returns text
language sql immutable set search_path = '' as $$ select split_part(p_fen, ' ', 2) $$;

create function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(10);
  result text := '';
begin
  for i in 0..9 loop
    result := result || substr(letters, 1 + get_byte(bytes, i) % 31, 1);
  end loop;
  return result;
end $$;

-- Ends a game once, stops the clock and moves the ratings, all together.
create function private.finish_game(p_game uuid, p_winner text, p_reason text) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  w public.players;
  b public.players;
  score numeric;
  new_white integer;
  new_black integer;
  used integer := 0;
begin
  select * into g from public.games where id = p_game for update;
  if not found or g.status <> 'active' then
    return g;
  end if;
  if g.rated and p_reason not in ('aborted', 'both-left') then
    -- Always lock in the same order, so two games ending at once can't block each other.
    perform 1 from public.players where id in (g.white, g.black) order by id for update;
    select * into w from public.players where id = g.white;
    select * into b from public.players where id = g.black;
    if w.id is not null and b.id is not null then
      score := case p_winner when 'w' then 1 when 'b' then 0 else 0.5 end;
      new_white := private.next_rating(w.rating, b.rating, score, w.rated_games);
      new_black := private.next_rating(b.rating, w.rating, 1 - score, b.rated_games);
      update public.players set rating = new_white, rated_games = rated_games + 1 where id = w.id;
      update public.players set rating = new_black, rated_games = rated_games + 1 where id = b.id;
    end if;
  end if;
  if g.turn_started_at is not null then
    used := greatest(0, extract(epoch from clock_timestamp() - g.turn_started_at) * 1000)::integer;
  end if;
  update public.games set
    status = 'finished',
    winner = p_winner,
    reason = p_reason,
    finished_at = clock_timestamp(),
    draw_offer = null,
    turn_started_at = null,
    white_ms = case when private.turn_of(fen) = 'w' then greatest(0, white_ms - used) else white_ms end,
    black_ms = case when private.turn_of(fen) = 'b' then greatest(0, black_ms - used) else black_ms end,
    white_change = new_white - w.rating,
    black_change = new_black - b.rating
  where id = p_game
  returning * into g;
  return g;
end $$;

-- A game together with the server's time, in milliseconds.
create function private.with_time(g public.games) returns jsonb
language sql stable set search_path = '' as $$
  select case when (g).id is null then null else jsonb_build_object(
    'game', to_jsonb(g),
    'now', round(extract(epoch from clock_timestamp()) * 1000)
  ) end
$$;

create function public.server_load_game(p_game uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select private.with_time(g) from public.games g where g.id = p_game
$$;

-- Saves a checked move. Returns null if someone else's change got there first.
create function public.server_make_move(p_game uuid, p_ply integer, p_change jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
begin
  update public.games set
    moves = p_change ->> 'moves',
    ply = p_ply + 1,
    fen = p_change ->> 'fen',
    white_ms = (p_change ->> 'white_ms')::integer,
    black_ms = (p_change ->> 'black_ms')::integer,
    turn_started_at = to_timestamp((p_change ->> 'turn_started_at')::numeric / 1000),
    white_can_mate = (p_change ->> 'white_can_mate')::boolean,
    black_can_mate = (p_change ->> 'black_can_mate')::boolean,
    -- Moving instead of answering turns an offer down.
    draw_offer = case when draw_offer = p_change ->> 'mover' then draw_offer end
  where id = p_game and ply = p_ply and status = 'active'
  returning * into g;
  if not found then
    return null;
  end if;
  if p_change ->> 'reason' is not null then
    g := private.finish_game(p_game, p_change ->> 'winner', p_change ->> 'reason');
  end if;
  return private.with_time(g);
end $$;

create function public.server_finish_game(p_game uuid, p_winner text, p_reason text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.with_time(private.finish_game(p_game, p_winner, p_reason))
$$;

create function public.server_find_game(p_code text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.with_time(g) from public.games g where g.code = upper(p_code)
$$;

create function private.insert_game(
  p_white uuid, p_black uuid, p_initial integer, p_increment integer, p_rated boolean
) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
begin
  insert into public.games (
    code, status, rated, white, black, white_name, black_name, white_rating, black_rating,
    initial_ms, increment_ms, white_ms, black_ms
  )
  select
    private.new_code(),
    case when p_white is null or p_black is null then 'waiting' else 'active' end,
    p_rated, p_white, p_black,
    (select name from public.players where id = p_white),
    (select name from public.players where id = p_black),
    (select rating from public.players where id = p_white),
    (select rating from public.players where id = p_black),
    p_initial, p_increment, p_initial, p_initial
  returning * into g;
  insert into private.presence (game, player)
  select g.id, seat from unnest(array[p_white, p_black]) as seat where seat is not null;
  return g;
end $$;

create function public.server_create_game(p_player uuid, p_color text, p_initial integer, p_increment integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- Keep only the newest few open links per player.
  delete from public.games where id in (
    select id from public.games where status = 'waiting' and p_player in (white, black)
    order by created_at desc offset 4
  );
  return private.with_time(private.insert_game(
    case when p_color = 'w' then p_player end,
    case when p_color = 'b' then p_player end,
    p_initial, p_increment, false
  ));
end $$;

create function public.server_join_game(p_code text, p_player uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p public.players;
begin
  select * into g from public.games where code = upper(p_code) for update;
  if not found then
    return jsonb_build_object('problem', 'missing');
  end if;
  if p_player in (g.white, g.black) then
    return private.with_time(g);
  end if;
  if g.status <> 'waiting' then
    return jsonb_build_object('problem', 'full');
  end if;
  select * into p from public.players where id = p_player;
  if g.white is null then
    update public.games set white = p.id, white_name = p.name, white_rating = p.rating, status = 'active'
    where id = g.id returning * into g;
  else
    update public.games set black = p.id, black_name = p.name, black_rating = p.rating, status = 'active'
    where id = g.id returning * into g;
  end if;
  insert into private.presence (game, player) values (g.id, p.id) on conflict do nothing;
  return private.with_time(g);
end $$;

-- Pairs a player with the nearest rating waiting for the same clock. The range widens as people wait.
-- Call it every couple of seconds while waiting.
create function public.server_find_match(p_player uuid, p_control text, p_initial integer, p_increment integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me private.seeks;
  other private.seeks;
  g public.games;
  reach integer;
begin
  -- One pairing at a time, so nobody is matched twice.
  perform pg_advisory_xact_lock(hashtext('boxwood-match'));
  delete from private.seeks where seen_at < now() - interval '12 seconds';

  select * into me from private.seeks where player = p_player;
  if me.game is not null then
    delete from private.seeks where player = p_player;
    select * into g from public.games where id = me.game and status = 'active';
    if found then
      return private.with_time(g);
    end if;
  end if;
  -- Someone who comes back in the middle of a rated game gets that game, not a new one.
  select * into g from public.games
  where status = 'active' and rated and p_player in (white, black) order by created_at desc limit 1;
  if found then
    delete from private.seeks where player = p_player;
    return private.with_time(g);
  end if;

  insert into private.seeks as s (player, control, rating)
  select p_player, p_control, rating from public.players where id = p_player
  on conflict (player) do update set
    seen_at = now(),
    game = null,
    rating = excluded.rating,
    created_at = case when s.control = excluded.control then s.created_at else now() end,
    control = excluded.control
  returning * into me;

  reach := 100 + 25 * extract(epoch from now() - me.created_at)::integer;
  select s.* into other from private.seeks s
  where s.player <> p_player and s.control = p_control and s.game is null
    and abs(s.rating - me.rating) <= greatest(reach, 100 + 25 * extract(epoch from now() - s.created_at)::integer)
  order by abs(s.rating - me.rating), s.created_at
  limit 1;
  if not found then
    return jsonb_build_object('waiting', true, 'reach', reach, 'since', round(extract(epoch from me.created_at) * 1000));
  end if;

  if random() < 0.5 then
    g := private.insert_game(p_player, other.player, p_initial, p_increment, true);
  else
    g := private.insert_game(other.player, p_player, p_initial, p_increment, true);
  end if;
  update private.seeks set game = g.id, seen_at = now() where player = other.player;
  delete from private.seeks where player = p_player;
  return private.with_time(g);
end $$;

create function public.server_leave_queue(p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  matched uuid;
begin
  perform pg_advisory_xact_lock(hashtext('boxwood-match'));
  delete from private.seeks where player = p_player returning game into matched;
  -- Paired a moment before leaving. Don't keep the other player waiting for nobody.
  if matched is not null then
    perform private.finish_game(matched, null, 'aborted') from public.games where id = matched and ply < 2;
  end if;
end $$;

-- Takes back an open friend link.
create function public.server_cancel_game(p_game uuid, p_player uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.games where id = p_game and status = 'waiting' and p_player in (white, black);
  return found;
end $$;

create function public.server_draw(p_game uuid, p_color text, p_step text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  last_offer integer;
begin
  select * into g from public.games where id = p_game for update;
  if g.status is distinct from 'active' then
    return private.with_time(g);
  end if;
  if p_step = 'offer' then
    -- Two offers that cross are an agreement.
    if g.draw_offer is not null and g.draw_offer <> p_color then
      return private.with_time(private.finish_game(p_game, null, 'agreement'));
    end if;
    last_offer := case p_color when 'w' then g.white_offer_ply else g.black_offer_ply end;
    if g.ply < 2 or (last_offer is not null and g.ply < last_offer + 6) then
      return jsonb_build_object('problem', 'too-soon');
    end if;
    update public.games set
      draw_offer = p_color,
      white_offer_ply = case when p_color = 'w' then ply else white_offer_ply end,
      black_offer_ply = case when p_color = 'b' then ply else black_offer_ply end
    where id = p_game returning * into g;
  elsif g.draw_offer is not null and g.draw_offer <> p_color then
    if p_step = 'accept' then
      g := private.finish_game(p_game, null, 'agreement');
    else
      update public.games set draw_offer = null where id = p_game returning * into g;
    end if;
  end if;
  return private.with_time(g);
end $$;

-- The first call offers a rematch. When the other side answers, a new game starts with colors swapped.
create function public.server_rematch(p_game uuid, p_color text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  next_game public.games;
begin
  select * into g from public.games where id = p_game for update;
  if g.status is distinct from 'finished' or g.rematch_game is not null or g.white is null or g.black is null then
    return private.with_time(g);
  end if;
  if g.rematch_offer is null or g.rematch_offer = p_color then
    update public.games set rematch_offer = p_color where id = p_game returning * into g;
  else
    next_game := private.insert_game(g.black, g.white, g.initial_ms, g.increment_ms, g.rated);
    update public.games set rematch_game = next_game.id where id = p_game returning * into g;
  end if;
  return private.with_time(g);
end $$;

-- Sends one of the preset messages. The text itself lives in the app.
create function public.server_say(p_game uuid, p_player uuid, p_color text, p_message text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.presence as p (game, player, said_at) values (p_game, p_player, now())
  on conflict (game, player) do update set said_at = now(), seen_at = now()
  where p.said_at is null or p.said_at < now() - interval '1500 milliseconds';
  if not found then
    return false;
  end if;
  perform realtime.send(jsonb_build_object('from', p_color, 'message', p_message), 'say', 'game:' || p_game::text, true);
  return true;
end $$;

-- How long the other player has been silent, in seconds.
create function public.server_silence(p_game uuid, p_player uuid) returns numeric
language sql security definer set search_path = '' as $$
  select coalesce(extract(epoch from now() - max(p.seen_at)), 1000000)
  from private.presence p where p.game = p_game and p.player <> p_player
$$;

create function public.server_allow_guest(p_address text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  used integer;
begin
  delete from private.guest_limits where hour < now() - interval '1 day';
  insert into private.guest_limits as l (address, hour) values (p_address, date_trunc('hour', now()))
  on conflict (address, hour) do update set count = l.count + 1
  returning count into used;
  return used <= 30;
end $$;

-- ---------------------------------------------------------------------------------------------
-- The one function players call directly: "I'm still here". It never touches a game.
-- ---------------------------------------------------------------------------------------------

create function public.beat(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  other timestamptz;
begin
  if not exists (select 1 from public.games g where g.id = p_game and me in (g.white, g.black)) then
    return null;
  end if;
  insert into private.presence (game, player) values (p_game, me)
  on conflict (game, player) do update set seen_at = now();
  select max(p.seen_at) into other from private.presence p where p.game = p_game and p.player <> me;
  return jsonb_build_object(
    'now', round(extract(epoch from clock_timestamp()) * 1000),
    'silence', extract(epoch from now() - other)
  );
end $$;

-- ---------------------------------------------------------------------------------------------
-- Every minute: close games that both players have left, and clear out what is no longer needed
-- ---------------------------------------------------------------------------------------------

create function private.close_left_games() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  g record;
  closed integer := 0;
begin
  -- A clock ran out and nobody was there to say so.
  for g in
    select id, private.turn_of(fen) as turn, white_can_mate, black_can_mate from public.games
    where status = 'active' and turn_started_at is not null
      and turn_started_at + make_interval(secs => 3 + (case private.turn_of(fen) when 'w' then white_ms else black_ms end) / 1000.0) < now()
  loop
    if g.turn = 'w' then
      perform private.finish_game(g.id, case when g.black_can_mate then 'b' end, case when g.black_can_mate then 'timeout' else 'timeout-insufficient' end);
    else
      perform private.finish_game(g.id, case when g.white_can_mate then 'w' end, case when g.white_can_mate then 'timeout' else 'timeout-insufficient' end);
    end if;
    closed := closed + 1;
  end loop;

  -- The game never got going, or it has no clock and both players have been gone for a day.
  for g in
    select a.id, a.ply from public.games a
    where a.status = 'active'
      and a.updated_at < now() - (case when a.ply < 2 and a.initial_ms is not null then interval '2 minutes' else interval '1 day' end)
      and (a.ply < 2 or a.initial_ms is null)
      and not exists (
        select 1 from private.presence p where p.game = a.id
          and p.seen_at > now() - (case when a.ply < 2 and a.initial_ms is not null then interval '1 minute' else interval '1 day' end)
      )
  loop
    perform private.finish_game(g.id, null, case when g.ply < 2 then 'aborted' else 'both-left' end);
    closed := closed + 1;
  end loop;

  delete from public.games where status = 'waiting' and created_at < now() - interval '1 day';
  delete from private.seeks where seen_at < now() - interval '1 minute';
  delete from private.presence p using public.games f
    where f.id = p.game and f.status = 'finished' and f.finished_at < now() - interval '1 day';
  return closed;
end $$;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('close-left-games', '* * * * *', 'select private.close_left_games()');

-- ---------------------------------------------------------------------------------------------
-- Lock everything down: functions are callable by everyone unless told otherwise
-- ---------------------------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon;
grant execute on function private.plays_in(text), private.has_account() to authenticated;
revoke all on function
  public.server_load_game(uuid),
  public.server_find_game(text),
  public.server_make_move(uuid, integer, jsonb),
  public.server_finish_game(uuid, text, text),
  public.server_create_game(uuid, text, integer, integer),
  public.server_join_game(text, uuid),
  public.server_find_match(uuid, text, integer, integer),
  public.server_leave_queue(uuid),
  public.server_cancel_game(uuid, uuid),
  public.server_draw(uuid, text, text),
  public.server_rematch(uuid, text),
  public.server_say(uuid, uuid, text, text),
  public.server_silence(uuid, uuid),
  public.server_allow_guest(text)
from public, anon, authenticated;
grant execute on function
  public.server_load_game(uuid),
  public.server_find_game(text),
  public.server_make_move(uuid, integer, jsonb),
  public.server_finish_game(uuid, text, text),
  public.server_create_game(uuid, text, integer, integer),
  public.server_join_game(text, uuid),
  public.server_find_match(uuid, text, integer, integer),
  public.server_leave_queue(uuid),
  public.server_cancel_game(uuid, uuid),
  public.server_draw(uuid, text, text),
  public.server_rematch(uuid, text),
  public.server_say(uuid, uuid, text, text),
  public.server_silence(uuid, uuid),
  public.server_allow_guest(text)
to service_role;
revoke all on function public.beat(uuid) from public, anon;
grant execute on function public.beat(uuid) to authenticated;
