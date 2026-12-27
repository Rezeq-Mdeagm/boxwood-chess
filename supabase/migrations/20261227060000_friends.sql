-- Friends, player profiles, challenges and the leaderboard for Boxwood.
--
-- The tables behind this stay closed. Every step goes through a function below, which decides who may see and do what.

-- ---------------------------------------------------------------------------------------------
-- What others see of a player
-- ---------------------------------------------------------------------------------------------

alter table public.players
  -- One of the pictures that come with the app.
  add column avatar text not null default 'pawn' check (avatar ~ '^[a-z]{2,16}$'),
  -- Who may see the statistics. The user name and the picture are there for anyone who knows the name.
  add column visibility text not null default 'everyone' check (visibility in ('everyone', 'friends', 'nobody')),
  -- Whether friends see when this player is here.
  add column show_online boolean not null default true,
  -- A summary that the player's own devices work out, such as how many brilliant moves they played.
  -- Nobody can check it, so it never decides a place on the list for everyone.
  add column stats jsonb not null default '{}' check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) < 12000);
grant update (avatar, visibility, show_online, stats) on public.players to authenticated;

create index players_rating on public.players (rating desc) where username is not null and visibility = 'everyone';
create index players_name_start on public.players (username text_pattern_ops);

alter table public.games add column white_avatar text, add column black_avatar text;
create index games_rated_lately on public.games (finished_at) where status = 'finished' and rated;

create table private.friends (
  low uuid not null references public.players (id) on delete cascade,
  high uuid not null references public.players (id) on delete cascade,
  asked_by uuid not null,
  asked_at timestamptz not null default now(),
  -- Empty while it is only a request.
  since timestamptz,
  declined_at timestamptz,
  primary key (low, high),
  check (low < high and asked_by in (low, high))
);
create index friends_high on private.friends (high);

create table private.blocks (
  player uuid not null references public.players (id) on delete cascade,
  blocked uuid not null references public.players (id) on delete cascade,
  primary key (player, blocked)
);
create index blocks_blocked on private.blocks (blocked);

-- When each account last had the app open.
create table private.online (
  player uuid primary key references public.players (id) on delete cascade,
  seen_at timestamptz not null default now()
);

create table private.challenges (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.players (id) on delete cascade,
  receiver uuid not null references public.players (id) on delete cascade,
  initial_ms integer check (initial_ms between 60000 and 10800000),
  increment_ms integer check (increment_ms between 0 and 180000),
  -- The side the sender would like to play.
  color text not null check (color in ('w', 'b', 'random')),
  rated boolean not null,
  created_at timestamptz not null default now(),
  -- Set when it is accepted, so the sender finds the game.
  game uuid references public.games (id) on delete cascade,
  answered_at timestamptz,
  unique (sender, receiver),
  check (sender <> receiver),
  check ((initial_ms is null) = (increment_ms is null)),
  check (not rated or initial_ms is not null)
);
create index challenges_receiver on private.challenges (receiver);
create index challenges_game on private.challenges (game) where game is not null;

alter table private.friends enable row level security;
alter table private.blocks enable row level security;
alter table private.online enable row level security;
alter table private.challenges enable row level security;

create function private.are_friends(p_one uuid, p_two uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.friends
    where low = least(p_one, p_two) and high = greatest(p_one, p_two) and since is not null
  )
$$;

create function private.has_blocked(p_player uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.blocks where player = p_player and blocked = p_other)
$$;

-- A player's own photo. Only friends get to see it, so there is nothing for strangers to be shown.
create table public.photos (
  player uuid primary key references public.players (id) on delete cascade,
  image text not null check (char_length(image) between 100 and 60000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
  updated_at timestamptz not null default now()
);
alter table public.photos enable row level security;
revoke all on public.photos from anon, authenticated;
grant select, insert, update, delete on public.photos to authenticated;
grant all on public.photos to service_role;
create policy "Friends can see a photo" on public.photos for select to authenticated
  using (player = (select auth.uid()) or private.are_friends(player, (select auth.uid())));
create policy "Accounts add their own photo" on public.photos for insert to authenticated
  with check (player = (select auth.uid()) and (select private.has_account()));
create policy "Accounts change their own photo" on public.photos for update to authenticated
  using (player = (select auth.uid())) with check (player = (select auth.uid()));
create policy "Accounts remove their own photo" on public.photos for delete to authenticated
  using (player = (select auth.uid()));
create trigger stamp_photo before insert or update on public.photos for each row execute function private.stamp_player_data();

-- ---------------------------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------------------------

create function private.ms(p_at timestamptz) returns bigint
language sql stable set search_path = '' as $$ select round(extract(epoch from p_at) * 1000)::bigint $$;

-- The account that is asking. Guests have no friends to look after.
create function private.account() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.players where id = me and username is not null) then
    raise exception 'account-needed';
  end if;
  return me;
end $$;

-- A player by user name. Someone who has blocked the one asking can't be found.
create function private.find_account(p_username text, p_me uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.players
  where username = lower(trim(p_username)) and (p_me is null or not private.has_blocked(id, p_me))
$$;

-- Tells a player's open apps that something changed for them.
create function private.tell(p_player uuid, p_event text, p_payload jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  select realtime.send(p_payload, p_event, 'player:' || p_player::text, true)
$$;

create policy "Accounts hear their own news" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'player:' || (select auth.uid())::text);

-- Whether one player may see another one's statistics.
create function private.may_see(p public.players, p_me uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p.id = p_me, false) or p.visibility = 'everyone' or (p.visibility = 'friends' and private.are_friends(p.id, p_me))
$$;

-- A player as shown in every list. What the one asking may not know stays empty.
create function private.card(p public.players, p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    -- Friends need it to load a photo.
    'id', case when f.friend or p.id = p_me then p.id end,
    'username', p.username,
    'avatar', p.avatar,
    'photo', case when f.friend or p.id = p_me then (select private.ms(h.updated_at) from public.photos h where h.player = p.id) end,
    'rating', case when private.may_see(p, p_me) then p.rating end,
    'rated_games', case when private.may_see(p, p_me) then p.rated_games end,
    'online', case when f.friend and p.show_online then coalesce(o.seen_at > now() - interval '75 seconds', false) end,
    'seen', case when f.friend and p.show_online then private.ms(o.seen_at) end,
    'playing', case when f.friend and p.show_online and o.seen_at > now() - interval '75 seconds' then exists (
      select 1 from public.games g where g.status = 'active' and g.initial_ms is not null and p.id in (g.white, g.black)
    ) end
  )
  from (select private.are_friends(p.id, p_me) as friend) f
  left join private.online o on o.player = p.id
$$;

-- "friends", "asked" (by me), "asks" (me), "blocked" (by me) or "none".
create function private.relation(p_other uuid, p_me uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.has_blocked(p_me, p_other) then 'blocked'
    else coalesce((
      select case when f.since is not null then 'friends' when f.declined_at is not null then 'none' when f.asked_by = p_me then 'asked' else 'asks' end
      from private.friends f where f.low = least(p_me, p_other) and f.high = greatest(p_me, p_other)
    ), 'none') end
$$;

-- ---------------------------------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------------------------------

-- Everything the app needs to know about friends in one go. Asking also counts as being here.
create function public.social() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
begin
  insert into private.online (player) values (me) on conflict (player) do update set seen_at = now();
  return jsonb_build_object(
    'now', private.ms(clock_timestamp()),
    'me', (select private.card(p, me) || jsonb_build_object('visibility', p.visibility, 'show_online', p.show_online) from public.players p where p.id = me),
    'friends', (
      select coalesce(jsonb_agg(private.card(p, me) || jsonb_build_object('since', private.ms(f.since)) order by p.username), '[]')
      from private.friends f join public.players p on p.id = case when f.low = me then f.high else f.low end
      where me in (f.low, f.high) and f.since is not null
    ),
    'asks', (
      select coalesce(jsonb_agg(private.card(p, me) || jsonb_build_object('at', private.ms(f.asked_at)) order by f.asked_at desc), '[]')
      from private.friends f join public.players p on p.id = f.asked_by
      where me in (f.low, f.high) and f.asked_by <> me and f.since is null and f.declined_at is null
    ),
    'asked', (
      select coalesce(jsonb_agg(private.card(p, me) || jsonb_build_object('at', private.ms(f.asked_at)) order by f.asked_at desc), '[]')
      from private.friends f join public.players p on p.id = case when f.low = me then f.high else f.low end
      where f.asked_by = me and f.since is null and f.declined_at is null
    ),
    'blocked', (
      select coalesce(jsonb_agg(p.username order by p.username), '[]')
      from private.blocks b join public.players p on p.id = b.blocked where b.player = me
    ),
    'challenges', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'mine', c.sender = me, 'who', private.card(p, me), 'initial_ms', c.initial_ms, 'increment_ms', c.increment_ms,
        'color', c.color, 'rated', c.rated, 'at', private.ms(c.created_at), 'game', g.code
      ) order by c.created_at desc), '[]')
      from private.challenges c
      join public.players p on p.id = case when c.sender = me then c.receiver else c.sender end
      left join public.games g on g.id = c.game
      where me in (c.sender, c.receiver)
        and case when c.game is null
          then c.created_at > now() - (case when c.initial_ms is null then interval '3 days' else interval '15 minutes' end)
          else c.sender = me and c.answered_at > now() - interval '1 minute' end
    ),
    'games', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'code', g.code, 'color', case when g.white = me then 'w' else 'b' end,
        'rival', case when g.white = me then g.black_name else g.white_name end,
        'username', p.username,
        'avatar', case when g.white = me then g.black_avatar else g.white_avatar end,
        'my_turn', (private.turn_of(g.fen) = 'w') = (g.white = me),
        'ply', g.ply, 'initial_ms', g.initial_ms, 'increment_ms', g.increment_ms, 'rated', g.rated, 'at', private.ms(g.updated_at)
      ) order by g.updated_at desc), '[]')
      from public.games g left join public.players p on p.id = case when g.white = me then g.black else g.white end
      where g.status = 'active' and me in (g.white, g.black)
    ),
    -- People you met in a game and could ask. Only those who show themselves to everyone.
    'rivals', (
      select coalesce(jsonb_agg(private.card(p, me) || jsonb_build_object('id', p.id, 'relation', private.relation(p.id, me), 'at', private.ms(r.at)) order by r.at desc), '[]')
      from (
        select other, max(finished_at) as at from (
          select case when g.white = me then g.black else g.white end as other, g.finished_at
          from public.games g where g.status = 'finished' and g.ply > 1 and me in (g.white, g.black)
          order by g.finished_at desc limit 60
        ) lately where other is not null group by other order by max(finished_at) desc limit 12
      ) r
      join public.players p on p.id = r.other
      where p.username is not null and p.visibility = 'everyone'
        and not private.are_friends(p.id, me) and not private.has_blocked(p.id, me) and not private.has_blocked(me, p.id)
    )
  );
end $$;

-- Players whose name starts with what was typed. Those who don't show themselves to everyone need the whole name.
create function public.find_players(p_text text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.account();
  wanted text := left(regexp_replace(lower(p_text), '[^a-z0-9_]', '', 'g'), 20);
begin
  if char_length(wanted) < 2 then
    return '[]';
  end if;
  return (
    select coalesce(jsonb_agg(private.card(f, me) || jsonb_build_object('relation', private.relation(f.id, me)) order by f.username <> wanted, char_length(f.username), f.username), '[]')
    from (
      select p.* from public.players p
      where p.username like replace(wanted, '_', '\_') || '%' and p.id <> me
        and (p.username = wanted or p.visibility = 'everyone')
        and not private.has_blocked(p.id, me)
      order by p.username <> wanted, char_length(p.username), p.username
      limit 12
    ) f
  );
end $$;

create function public.ask_friend(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  them uuid := private.find_account(p_username, me);
  f private.friends;
begin
  if them is null then
    return jsonb_build_object('problem', 'missing');
  elsif them = me then
    return jsonb_build_object('problem', 'self');
  elsif private.has_blocked(me, them) then
    return jsonb_build_object('problem', 'blocked');
  end if;
  -- Two people who ask each other at the same moment become friends.
  perform pg_advisory_xact_lock(hashtextextended(least(me, them)::text || greatest(me, them)::text, 0));
  select * into f from private.friends where low = least(me, them) and high = greatest(me, them);
  if f.since is not null then
    return jsonb_build_object('relation', 'friends');
  end if;
  if (select count(*) from private.friends where me in (low, high) and since is not null) >= 200 then
    return jsonb_build_object('problem', 'full');
  end if;
  if f.asked_by is not null and f.asked_by <> me then
    update private.friends set since = now(), declined_at = null where low = f.low and high = f.high;
    perform private.tell(them, 'news', jsonb_build_object('kind', 'friends'));
    return jsonb_build_object('relation', 'friends');
  end if;
  if f.asked_by = me and f.declined_at is null then
    return jsonb_build_object('relation', 'asked');
  elsif f.declined_at > now() - interval '7 days' then
    return jsonb_build_object('problem', 'declined');
  end if;
  if (select count(*) from private.friends where asked_by = me and since is null) >= 30 then
    return jsonb_build_object('problem', 'too-many');
  end if;
  insert into private.friends (low, high, asked_by) values (least(me, them), greatest(me, them), me)
  on conflict (low, high) do update set asked_at = now(), declined_at = null;
  perform private.tell(them, 'news', jsonb_build_object('kind', 'asks'));
  return jsonb_build_object('relation', 'asked');
end $$;

create function public.answer_friend(p_username text, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  them uuid := private.find_account(p_username, me);
begin
  update private.friends set since = case when p_yes then now() end, declined_at = case when not p_yes then now() end
  where low = least(me, them) and high = greatest(me, them) and asked_by = them and since is null and declined_at is null;
  if not found then
    return jsonb_build_object('problem', 'gone');
  end if;
  if p_yes then
    perform private.tell(them, 'news', jsonb_build_object('kind', 'friends'));
  end if;
  return jsonb_build_object('relation', case when p_yes then 'friends' else 'none' end);
end $$;

-- Ends a friendship, or takes back a request.
create function public.remove_friend(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  them uuid := private.find_account(p_username, me);
begin
  delete from private.friends
  where low = least(me, them) and high = greatest(me, them) and declined_at is null and (since is not null or asked_by = me);
  delete from private.challenges where game is null and ((sender = me and receiver = them) or (sender = them and receiver = me));
  if them is not null then
    perform private.tell(them, 'news', jsonb_build_object('kind', 'quiet'));
  end if;
  return jsonb_build_object('relation', 'none');
end $$;

-- A blocked player can't find, ask or challenge the one who blocked them. They aren't told.
create function public.block_player(p_username text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  them uuid;
begin
  select id into them from public.players where username = lower(trim(p_username)) and id <> me;
  if them is null then
    return jsonb_build_object('problem', 'missing');
  end if;
  if p_on then
    insert into private.blocks (player, blocked) values (me, them) on conflict do nothing;
    delete from private.friends where low = least(me, them) and high = greatest(me, them);
    delete from private.challenges where game is null and ((sender = me and receiver = them) or (sender = them and receiver = me));
    perform private.tell(them, 'news', jsonb_build_object('kind', 'quiet'));
  else
    delete from private.blocks where player = me and blocked = them;
  end if;
  return jsonb_build_object('relation', case when p_on then 'blocked' else 'none' end);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Challenges
-- ---------------------------------------------------------------------------------------------

create function public.send_challenge(p_username text, p_initial integer, p_increment integer, p_color text, p_rated boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  them uuid := private.find_account(p_username, me);
  made uuid;
begin
  if them is null or not private.are_friends(me, them) then
    return jsonb_build_object('problem', 'not-friends');
  end if;
  -- So two accounts can't push each other up the leaderboard all day.
  if p_rated and (
    select count(*) from public.games g
    where g.rated and g.created_at > now() - interval '1 day' and ((g.white = me and g.black = them) or (g.white = them and g.black = me))
  ) >= 10 then
    return jsonb_build_object('problem', 'enough-rated');
  end if;
  insert into private.challenges as c (sender, receiver, initial_ms, increment_ms, color, rated)
  values (me, them, p_initial, p_increment, p_color, p_rated)
  on conflict (sender, receiver) do update set
    id = gen_random_uuid(), initial_ms = excluded.initial_ms, increment_ms = excluded.increment_ms, color = excluded.color,
    rated = excluded.rated, created_at = now(), game = null, answered_at = null
  where c.created_at < now() - interval '2 seconds'
  returning id into made;
  if made is null then
    return jsonb_build_object('problem', 'too-soon');
  end if;
  perform private.tell(them, 'news', jsonb_build_object('kind', 'challenge'));
  return jsonb_build_object('id', made);
end $$;

create function public.answer_challenge(p_id uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  c private.challenges;
  g public.games;
  sender_plays text;
begin
  select * into c from private.challenges where id = p_id and receiver = me and game is null for update;
  if not found or c.created_at < now() - (case when c.initial_ms is null then interval '3 days' else interval '15 minutes' end) then
    return jsonb_build_object('problem', 'gone');
  end if;
  if not p_yes then
    delete from private.challenges where id = p_id;
    perform private.tell(c.sender, 'news', jsonb_build_object('kind', 'declined', 'who', (select username from public.players where id = me)));
    return jsonb_build_object('ok', true);
  end if;
  if c.initial_ms is not null then
    -- A clock needs both players at the board.
    if not exists (select 1 from private.online where player = c.sender and seen_at > now() - interval '90 seconds') then
      return jsonb_build_object('problem', 'away');
    end if;
    if exists (select 1 from public.games where status = 'active' and initial_ms is not null and c.sender in (white, black)) then
      return jsonb_build_object('problem', 'busy');
    end if;
    if exists (select 1 from public.games where status = 'active' and initial_ms is not null and me in (white, black)) then
      return jsonb_build_object('problem', 'playing');
    end if;
  end if;
  sender_plays := case c.color when 'random' then case when random() < 0.5 then 'w' else 'b' end else c.color end;
  g := private.insert_game(
    case when sender_plays = 'w' then c.sender else me end, case when sender_plays = 'w' then me else c.sender end,
    c.initial_ms, c.increment_ms, c.rated
  );
  update private.challenges set game = g.id, answered_at = now() where id = p_id;
  perform private.tell(c.sender, 'news', jsonb_build_object('kind', 'accepted', 'code', g.code));
  return jsonb_build_object('code', g.code);
end $$;

create function public.cancel_challenge(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.account();
  other uuid;
begin
  delete from private.challenges where id = p_id and sender = me and game is null returning receiver into other;
  if other is not null then
    perform private.tell(other, 'news', jsonb_build_object('kind', 'quiet'));
  end if;
  return jsonb_build_object('ok', other is not null);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------------------------

-- Every finished game between two players, from the first one's side.
create function private.versus(p_me uuid, p_them uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with together as (
    select g.*, case when g.white = p_me then 'w' else 'b' end as mine
    from public.games g
    where g.status = 'finished' and g.reason not in ('aborted', 'both-left')
      and ((g.white = p_me and g.black = p_them) or (g.white = p_them and g.black = p_me))
  ),
  tally as (
    select mine, count(*) filter (where winner = mine) as win, count(*) filter (where winner is null) as draw, count(*) filter (where winner <> mine) as loss
    from together group by mine
  )
  select jsonb_build_object(
    'white', (select jsonb_build_object('win', win, 'draw', draw, 'loss', loss) from tally where mine = 'w'),
    'black', (select jsonb_build_object('win', win, 'draw', draw, 'loss', loss) from tally where mine = 'b'),
    'games', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'color', t.mine, 'winner', t.winner, 'reason', t.reason, 'ply', t.ply, 'rated', t.rated,
        'initial_ms', t.initial_ms, 'increment_ms', t.increment_ms, 'at', private.ms(t.finished_at)
      ) order by t.finished_at desc), '[]')
      from (select * from together order by finished_at desc limit 50) t
    )
  )
$$;

-- One player's page. Works without an account too, as long as the player shows it to everyone.
create function public.player_profile(p_username text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select id from public.players where id = (select auth.uid()) and username is not null);
  p public.players;
  open boolean;
begin
  select * into p from public.players where id = private.find_account(p_username, me);
  if p.id is null then
    return null;
  end if;
  open := private.may_see(p, me);
  return private.card(p, me) || jsonb_build_object(
    'me', coalesce(p.id = me, false),
    'relation', case when me is not null then private.relation(p.id, me) else 'none' end,
    'open', open,
    'joined', case when open then private.ms(p.created_at) end,
    'stats', case when open then p.stats end,
    'history', case when open then (
      select coalesce(jsonb_agg(jsonb_build_array(private.ms(h.finished_at), h.after) order by h.finished_at), '[]')
      from (
        select g.finished_at, case when g.white = p.id then g.white_rating + g.white_change else g.black_rating + g.black_change end as after
        from public.games g
        where g.status = 'finished' and g.rated and g.white_change is not null and p.id in (g.white, g.black)
        order by g.finished_at desc limit 200
      ) h
    ) end,
    'record', case when open then (
      select jsonb_build_object(
        'win', count(*) filter (where g.winner = case when g.white = p.id then 'w' else 'b' end),
        'draw', count(*) filter (where g.winner is null),
        'loss', count(*) filter (where g.winner <> case when g.white = p.id then 'w' else 'b' end)
      )
      from public.games g where g.status = 'finished' and g.reason not in ('aborted', 'both-left') and p.id in (g.white, g.black)
    ) end,
    'versus', case when me <> p.id then private.versus(me, p.id) end
  );
end $$;

-- ---------------------------------------------------------------------------------------------
-- The leaderboard
-- ---------------------------------------------------------------------------------------------

-- A number out of a player's own summary, whatever they may have put there.
create function private.stat(p_stats jsonb, p_group text, p_name text) returns integer
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_stats -> p_group -> p_name) = 'number'
    then greatest(0, least(1000000, round((p_stats -> p_group ->> p_name)::numeric)))::integer end
$$;

-- For everyone: only what the server has seen itself. Among friends: also what their own devices say.
create function public.leaderboard(p_board text, p_friends boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select id from public.players where id = (select auth.uid()) and username is not null);
  days interval := case p_board when 'climbers' then interval '7 days' else interval '30 days' end;
  result jsonb;
begin
  if p_friends and me is null then
    return jsonb_build_object('problem', 'account-needed');
  elsif p_board not in ('rating', 'climbers', 'wins') and not (p_friends and p_board in ('puzzles', 'rush', 'brilliant', 'trophies')) then
    return jsonb_build_object('problem', 'bad-request');
  end if;
  with lately as (
    select s.player, sum(s.change)::integer as gained, sum(s.won)::integer as won
    from (
      select white as player, white_change as change, (winner = 'w')::integer as won from public.games
      where p_board in ('climbers', 'wins') and status = 'finished' and rated and finished_at > now() - days
      union all
      select black, black_change, (winner = 'b')::integer from public.games
      where p_board in ('climbers', 'wins') and status = 'finished' and rated and finished_at > now() - days
    ) s group by s.player
  ),
  scores as (
    select p.id, case p_board
      when 'rating' then case when p.rated_games > 0 then p.rating end
      when 'climbers' then case when l.gained > 0 then l.gained end
      when 'wins' then case when l.won > 0 then l.won end
      when 'puzzles' then nullif(private.stat(p.stats, 'puzzles', 'rating'), 0)
      when 'rush' then nullif(private.stat(p.stats, 'puzzles', 'rush'), 0)
      when 'brilliant' then nullif(private.stat(p.stats -> 'moves', 'labels', 'brilliant'), 0)
      when 'trophies' then nullif(private.stat(p.stats, 'trophies', 'steps'), 0)
    end as value
    from public.players p left join lately l on l.player = p.id
    where p.username is not null and case when p_friends
      then p.id = me or (p.visibility <> 'nobody' and private.are_friends(p.id, me))
      else p.visibility = 'everyone' and (me is null or not (private.has_blocked(p.id, me) or private.has_blocked(me, p.id))) end
  ),
  places as (
    select id, value, rank() over (order by value desc) as place from scores where value is not null
  )
  select jsonb_build_object(
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object('place', t.place, 'value', t.value, 'who', private.card(p, me)) order by t.place, p.username), '[]')
      from (select * from places order by place, id limit 100) t join public.players p on p.id = t.id
    ),
    'mine', (select jsonb_build_object('place', place, 'value', value) from places where id = me),
    'players', (select count(*) from places),
    'hidden', not p_friends and me is not null and (select visibility <> 'everyone' from public.players where id = me)
  ) into result;
  return result;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Changes to the first version: pictures go along with a game, and games without a clock may take their time
-- ---------------------------------------------------------------------------------------------

create or replace function private.insert_game(
  p_white uuid, p_black uuid, p_initial integer, p_increment integer, p_rated boolean
) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  w public.players;
  b public.players;
begin
  select * into w from public.players where id = p_white;
  select * into b from public.players where id = p_black;
  insert into public.games (
    code, status, rated, white, black, white_name, black_name, white_rating, black_rating, white_avatar, black_avatar,
    initial_ms, increment_ms, white_ms, black_ms
  )
  values (
    private.new_code(),
    case when p_white is null or p_black is null then 'waiting' else 'active' end,
    p_rated, p_white, p_black, w.name, b.name, w.rating, b.rating, w.avatar, b.avatar,
    p_initial, p_increment, p_initial, p_initial
  )
  returning * into g;
  insert into private.presence (game, player)
  select g.id, seat from unnest(array[p_white, p_black]) as seat where seat is not null;
  return g;
end $$;

create or replace function public.server_join_game(p_code text, p_player uuid) returns jsonb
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
    update public.games set white = p.id, white_name = p.name, white_rating = p.rating, white_avatar = p.avatar, status = 'active'
    where id = g.id returning * into g;
  else
    update public.games set black = p.id, black_name = p.name, black_rating = p.rating, black_avatar = p.avatar, status = 'active'
    where id = g.id returning * into g;
  end if;
  insert into private.presence (game, player) values (g.id, p.id) on conflict do nothing;
  return private.with_time(g);
end $$;

create or replace function private.close_left_games() returns integer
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

  -- The game never got going, or it has no clock and both players have been gone for two weeks.
  for g in
    select a.id, a.ply from public.games a
    where a.status = 'active'
      and a.updated_at < now() - (case when a.initial_ms is not null then interval '2 minutes' else interval '14 days' end)
      and (a.ply < 2 or a.initial_ms is null)
      and not exists (
        select 1 from private.presence p where p.game = a.id
          and p.seen_at > now() - (case when a.initial_ms is not null then interval '1 minute' else interval '14 days' end)
      )
  loop
    perform private.finish_game(g.id, null, case when g.ply < 2 then 'aborted' else 'both-left' end);
    closed := closed + 1;
  end loop;

  delete from public.games where status = 'waiting' and created_at < now() - interval '1 day';
  delete from private.seeks where seen_at < now() - interval '1 minute';
  delete from private.presence p using public.games f
    where f.id = p.game and f.status = 'finished' and f.finished_at < now() - interval '1 day';
  delete from private.challenges where created_at < now() - interval '3 days' or answered_at < now() - interval '5 minutes';
  delete from private.friends where declined_at < now() - interval '7 days';
  return closed;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Lock everything down: functions are callable by everyone unless told otherwise
-- ---------------------------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon;
grant execute on function private.are_friends(uuid, uuid) to authenticated;

revoke all on function
  public.social(),
  public.find_players(text),
  public.ask_friend(text),
  public.answer_friend(text, boolean),
  public.remove_friend(text),
  public.block_player(text, boolean),
  public.send_challenge(text, integer, integer, text, boolean),
  public.answer_challenge(uuid, boolean),
  public.cancel_challenge(uuid),
  public.player_profile(text),
  public.leaderboard(text, boolean)
from public, anon, authenticated;
grant execute on function
  public.social(),
  public.find_players(text),
  public.ask_friend(text),
  public.answer_friend(text, boolean),
  public.remove_friend(text),
  public.block_player(text, boolean),
  public.send_challenge(text, integer, integer, text, boolean),
  public.answer_challenge(uuid, boolean),
  public.cancel_challenge(uuid),
  public.player_profile(text),
  public.leaderboard(text, boolean)
to authenticated;
-- Reading a public profile or the leaderboard takes no account.
grant execute on function public.player_profile(text), public.leaderboard(text, boolean) to anon;
