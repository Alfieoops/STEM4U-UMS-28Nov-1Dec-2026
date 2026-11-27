-- STEM4U server functions, trigger and permissions.
-- Exported from the live Supabase project (27 Nov 2026). Replaces the earlier
-- functions / station_active_check / default_timer_on_call / soccer_robot_collisions migrations.
-- Every write goes through these PIN-checked SECURITY DEFINER functions; tables are read-only to the public.

-- soccer: per-robot collision counters (a1..a3, b1..b3) -> { c: collisions since last penalty, n: penalties, until: timeout end }
alter table matches add column if not exists robots jsonb not null default '{}'::jsonb;

-- ================================================================ helpers

CREATE OR REPLACE FUNCTION public.check_pin(p_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  if p_pin is null or not exists (select 1 from app_secrets where pin_hash = crypt(p_pin, pin_hash)) then
    raise exception 'Wrong PIN';
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.verify_pin(p_pin text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  return p_pin is not null and exists (select 1 from app_secrets where pin_hash = crypt(p_pin, pin_hash));
end $function$
;

CREATE OR REPLACE FUNCTION public.server_now()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$ select now() $function$
;

CREATE OR REPLACE FUNCTION public.insert_matches(p_category text, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into matches(id, category, stage, group_id, round_level, slot, queue_order, team_a, team_b, next_slot, loser_next_slot)
  select coalesce((m->>'id')::uuid, gen_random_uuid()), p_category, m->>'stage', (m->>'group_id')::uuid,
         coalesce((m->>'round_level')::int,0), coalesce((m->>'slot')::int,0), coalesce((m->>'queue_order')::int,0),
         (m->>'team_a')::uuid, (m->>'team_b')::uuid, m->>'next_slot', m->>'loser_next_slot'
  from jsonb_array_elements(p) m;
  update matches x set next_match_id = (m->>'next_match_id')::uuid, loser_next_match_id = (m->>'loser_next_match_id')::uuid
  from jsonb_array_elements(p) m
  where m ? 'id' and x.id = (m->>'id')::uuid and (m ? 'next_match_id' or m ? 'loser_next_match_id');
end $function$
;

CREATE OR REPLACE FUNCTION public.propagate(r matches, p_clear boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_win uuid; v_lose uuid;
begin
  if r.winner not in ('a','b') then return; end if;
  v_win := case r.winner when 'a' then r.team_a else r.team_b end;
  v_lose := case r.winner when 'a' then r.team_b else r.team_a end;
  if r.next_match_id is not null then
    if p_clear then
      if exists (select 1 from matches where id = r.next_match_id and status <> 'pending') then
        raise exception 'The next match has already started. Cannot change this result.'; end if;
      update matches set team_a = case when r.next_slot = 'a' then null else team_a end,
                         team_b = case when r.next_slot = 'b' then null else team_b end where id = r.next_match_id;
    else
      update matches set team_a = case when r.next_slot = 'a' then v_win else team_a end,
                         team_b = case when r.next_slot = 'b' then v_win else team_b end where id = r.next_match_id;
    end if;
  end if;
  if r.loser_next_match_id is not null then
    if p_clear then
      if exists (select 1 from matches where id = r.loser_next_match_id and status <> 'pending') then
        raise exception 'The 3rd place match has already started. Cannot change this result.'; end if;
      update matches set team_a = case when r.loser_next_slot = 'a' then null else team_a end,
                         team_b = case when r.loser_next_slot = 'b' then null else team_b end where id = r.loser_next_match_id;
    else
      update matches set team_a = case when r.loser_next_slot = 'a' then v_lose else team_a end,
                         team_b = case when r.loser_next_slot = 'b' then v_lose else team_b end where id = r.loser_next_match_id;
    end if;
  end if;
end $function$
;

-- ================================================================ public registration

CREATE OR REPLACE FUNCTION public.register_teams(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_school_name text := btrim(coalesce(payload->>'school',''));
  v_school uuid; v_reg uuid; t jsonb; v_team uuid; v_name text; v_base text; v_count int; m text; i int;
  out_names text[] := '{}'; v_cat text;
begin
  if v_school_name = '' then raise exception 'School / club name is required'; end if;
  if length(v_school_name) > 120 then raise exception 'School name is too long'; end if;
  if btrim(coalesce(payload->>'coach_name','')) = '' then raise exception 'Teacher / guardian name is required'; end if;
  if btrim(coalesce(payload->>'coach_phone','')) = '' then raise exception 'Phone number is required'; end if;
  if jsonb_typeof(payload->'teams') is distinct from 'array' or jsonb_array_length(payload->'teams') = 0 then
    raise exception 'Add at least one team'; end if;
  if jsonb_array_length(payload->'teams') > 12 then raise exception 'Maximum 12 teams per form'; end if;

  select id into v_school from schools where lower(name) = lower(v_school_name);
  if v_school is null then insert into schools(name) values (v_school_name) returning id into v_school; end if;

  insert into registrations(school_id, coach_name, coach_role, coach_phone)
  values (v_school, left(btrim(payload->>'coach_name'),120),
          case when payload->>'coach_role' = 'Guardian' then 'Guardian' else 'Teacher' end,
          left(btrim(payload->>'coach_phone'),40))
  returning id into v_reg;

  for t in select * from jsonb_array_elements(payload->'teams') loop
    v_cat := t->>'category';
    if not exists (select 1 from categories where code = v_cat) then raise exception 'Pick a category for every team'; end if;
    v_name := left(btrim(coalesce(t->>'name','')), 80);
    if v_name = '' then
      select count(*) into v_count from teams where school_id = v_school;
      v_name := v_school_name || ' ' || chr(65 + (v_count % 26));
    end if;
    v_base := v_name; i := 2;
    while exists (select 1 from teams where lower(name) = lower(v_name)) loop
      v_name := v_base || ' ' || i; i := i + 1;
    end loop;
    insert into teams(school_id, registration_id, name, category) values (v_school, v_reg, v_name, v_cat) returning id into v_team;
    i := 0;
    for m in select btrim(value) from jsonb_array_elements_text(coalesce(t->'members','[]'::jsonb)) loop
      if m <> '' then i := i + 1; insert into team_members(team_id, name, sort) values (v_team, left(m,80), i); end if;
    end loop;
    if i = 0 then raise exception 'Each team needs at least one member'; end if;
    if i > 6 then raise exception 'Maximum 6 members per team'; end if;
    out_names := out_names || v_name;
  end loop;
  return to_jsonb(out_names);
end $function$
;

-- ================================================================ admin

CREATE OR REPLACE FUNCTION public.admin_data(p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  return jsonb_build_object(
    'registrations', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'school', s.name, 'coach_name', r.coach_name, 'coach_role', r.coach_role,
      'coach_phone', r.coach_phone, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
      from registrations r join schools s on s.id = r.school_id),
    'teams', (select coalesce(jsonb_object_agg(t.id, jsonb_build_object('registration_id', t.registration_id,
        'members', (select coalesce(jsonb_agg(tm.name order by tm.sort), '[]'::jsonb) from team_members tm where tm.team_id = t.id))), '{}'::jsonb)
      from teams t));
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_update_team(p_pin text, p_team uuid, p_name text, p_category text, p_status text, p_members jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r teams%rowtype; m text; i int := 0;
begin
  perform check_pin(p_pin);
  select * into r from teams where id = p_team for update;
  if not found then raise exception 'Team not found'; end if;
  if btrim(coalesce(p_name,'')) = '' then raise exception 'Team name is required'; end if;
  if exists (select 1 from teams where lower(name) = lower(btrim(p_name)) and id <> p_team) then raise exception 'Another team already has that name'; end if;
  if p_category <> r.category then
    if exists (select 1 from matches where status <> 'pending' and (team_a = p_team or team_b = p_team)) then
      raise exception 'This team has already played; cannot change category'; end if;
    delete from matches where status = 'pending' and stage = 'group' and (team_a = p_team or team_b = p_team);
    update teams set group_id = null where id = p_team;
  end if;
  update teams set name = btrim(p_name), category = p_category,
    status = case when p_status = 'withdrawn' then 'withdrawn' else 'active' end where id = p_team;
  if p_members is not null then
    delete from team_members where team_id = p_team;
    for m in select btrim(value) from jsonb_array_elements_text(p_members) loop
      if m <> '' then i := i + 1; insert into team_members(team_id, name, sort) values (p_team, m, i); end if;
    end loop;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_delete_team(p_pin text, p_team uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  if exists (select 1 from matches where team_a = p_team or team_b = p_team) then
    raise exception 'Team has matches. Withdraw it instead.'; end if;
  delete from teams where id = p_team;
end $function$
;

CREATE OR REPLACE FUNCTION public.save_draw(p_pin text, p_category text, p_groups jsonb, p_matches jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  if exists (select 1 from matches where category = p_category and status <> 'pending') then
    raise exception 'Matches in this category have already started. The draw is locked.'; end if;
  delete from matches where category = p_category;
  update teams set group_id = null where category = p_category;
  delete from groups where category = p_category;
  insert into groups(id, category, name, sort)
    select (g->>'id')::uuid, p_category, g->>'name', (g->>'sort')::int from jsonb_array_elements(p_groups) g;
  update teams t set group_id = (g->>'id')::uuid
    from jsonb_array_elements(p_groups) g, jsonb_array_elements_text(g->'team_ids') tid
    where t.id = tid::uuid and t.category = p_category;
  perform insert_matches(p_category, p_matches);
  update categories set groups_drawn = true where code = p_category;
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_add_to_group(p_pin text, p_team uuid, p_group uuid, p_matches jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cat text;
begin
  perform check_pin(p_pin);
  select category into v_cat from groups where id = p_group;
  if v_cat is null then raise exception 'Group not found'; end if;
  if (select category from teams where id = p_team) <> v_cat then raise exception 'Team is in a different category'; end if;
  if (select group_id from teams where id = p_team) is not null then raise exception 'Team is already in a group'; end if;
  update teams set group_id = p_group where id = p_team;
  perform insert_matches(v_cat, p_matches);
end $function$
;

CREATE OR REPLACE FUNCTION public.save_knockout(p_pin text, p_category text, p_matches jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  if exists (select 1 from matches where category = p_category and stage <> 'group' and status <> 'pending') then
    raise exception 'Knockout matches have already started. Cannot rebuild the bracket.'; end if;
  delete from matches where category = p_category and stage <> 'group';
  perform insert_matches(p_category, p_matches);
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_set_station(p_pin text, p_station integer, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  update stations set active = p_active where id = p_station;
end $function$
;

CREATE OR REPLACE FUNCTION public.change_pin(p_pin text, p_new text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  perform check_pin(p_pin);
  if length(coalesce(p_new,'')) < 8 then raise exception 'New PIN must be at least 8 characters'; end if;
  update app_secrets set pin_hash = crypt(p_new, gen_salt('bf')) where id = 1;
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_fix_result(p_pin text, p_match uuid, p_score_a integer, p_score_b integer, p_winner text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r matches%rowtype;
begin
  perform check_pin(p_pin);
  select * into r from matches where id = p_match for update;
  if r.status <> 'done' then raise exception 'Match is not finished'; end if;
  if p_winner not in ('a','b','draw') then raise exception 'Pick a winner'; end if;
  if p_winner = 'draw' and r.stage <> 'group' then raise exception 'Knockout matches need a winner'; end if;
  perform propagate(r, true);
  update matches set score_a = greatest(0,p_score_a), score_b = greatest(0,p_score_b), winner = p_winner,
    walkover = false, updated_at = now() where id = p_match returning * into r;
  perform propagate(r, false);
end $function$
;

-- ================================================================ referee

CREATE OR REPLACE FUNCTION public.call_next(p_pin text, p_station integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sport text; v_active boolean; v_id uuid;
begin
  perform check_pin(p_pin);
  select sport, active into v_sport, v_active from stations where id = p_station;
  if v_sport is null then raise exception 'Station not found'; end if;
  if not v_active then raise exception 'This station is switched off in Admin > Settings.'; end if;
  if exists (select 1 from matches where station_id = p_station and status in ('called','live')) then
    raise exception 'This station already has a match. Finish it first.'; end if;
  select m.id into v_id from matches m join categories c on c.code = m.category
  where m.status = 'pending' and c.sport = v_sport and m.team_a is not null and m.team_b is not null
    and not exists (select 1 from matches o where o.status in ('called','live')
        and (o.team_a in (m.team_a, m.team_b) or o.team_b in (m.team_a, m.team_b)))
  order by m.round_level, m.queue_order
  limit 1 for update of m skip locked;
  if v_id is null then raise exception 'No match is ready right now.'; end if;
  update matches set status = 'called', station_id = p_station, called_at = now(), updated_at = now() where id = v_id;
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.assign_match(p_pin text, p_match uuid, p_station integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r matches%rowtype; v_sport text; v_active boolean;
begin
  perform check_pin(p_pin);
  select sport, active into v_sport, v_active from stations where id = p_station;
  if not coalesce(v_active,false) then raise exception 'This station is switched off in Admin > Settings.'; end if;
  if exists (select 1 from matches where station_id = p_station and status in ('called','live')) then
    raise exception 'This station already has a match. Finish it first.'; end if;
  select * into r from matches where id = p_match for update;
  if r.status <> 'pending' then raise exception 'That match is not waiting in the queue'; end if;
  if (select sport from categories where code = r.category) <> v_sport then raise exception 'Wrong sport for this station'; end if;
  if r.team_a is null or r.team_b is null then raise exception 'Both teams are not known yet'; end if;
  if exists (select 1 from matches o where o.status in ('called','live')
        and (o.team_a in (r.team_a, r.team_b) or o.team_b in (r.team_a, r.team_b))) then
    raise exception 'One of these teams is playing on another station'; end if;
  update matches set status = 'called', station_id = p_station, called_at = now(), updated_at = now() where id = p_match;
end $function$
;

CREATE OR REPLACE FUNCTION public.unassign_match(p_pin text, p_match uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  update matches set status = 'pending', station_id = null, called_at = null, score_a = 0, score_b = 0,
    round_results = '{}', warnings_a = 0, warnings_b = 0, robots = '{}'::jsonb, timer_running = false, timer_started_at = null,
    timer_elapsed_ms = 0, timer_label = null, timer_target_ms = 0, updated_at = now()
  where id = p_match and status in ('called','live');
end $function$
;

CREATE OR REPLACE FUNCTION public.ref_set(p_pin text, p_match uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  update matches set
    score_a = greatest(0, coalesce((p->>'score_a')::int, score_a)),
    score_b = greatest(0, coalesce((p->>'score_b')::int, score_b)),
    round_results = case when p ? 'round_results' then array(select jsonb_array_elements_text(p->'round_results')) else round_results end,
    warnings_a = greatest(0, coalesce((p->>'warnings_a')::int, warnings_a)),
    warnings_b = greatest(0, coalesce((p->>'warnings_b')::int, warnings_b)),
    status = case when p->>'status' in ('called','live') then p->>'status' else status end,
    updated_at = now()
  where id = p_match and status <> 'done';
end $function$
;

CREATE OR REPLACE FUNCTION public.ref_timer(p_pin text, p_match uuid, p_action text, p_label text DEFAULT NULL::text, p_target_ms integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  if p_action = 'start' then
    update matches set timer_running = true, timer_started_at = now(),
      status = case when status = 'called' then 'live' else status end, updated_at = now()
    where id = p_match and not timer_running and status <> 'done';
  elsif p_action = 'pause' then
    update matches set timer_elapsed_ms = timer_elapsed_ms + (extract(epoch from now() - timer_started_at) * 1000)::int,
      timer_running = false, timer_started_at = null, updated_at = now()
    where id = p_match and timer_running;
  elsif p_action = 'reset' then
    update matches set timer_running = false, timer_started_at = null, timer_elapsed_ms = 0,
      timer_label = coalesce(p_label, timer_label), timer_target_ms = coalesce(p_target_ms, timer_target_ms), updated_at = now()
    where id = p_match;
  else raise exception 'Unknown timer action'; end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.ref_collision(p_pin text, p_match uuid, p_robot text, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; cur jsonb; c int; n int;
begin
  perform check_pin(p_pin);
  if p_robot not in ('a1','a2','a3','b1','b2','b3') then raise exception 'Unknown robot'; end if;
  select robots into r from matches where id = p_match and status <> 'done' for update;
  if r is null then raise exception 'Match is not running'; end if;
  cur := coalesce(r->p_robot, '{}'::jsonb);
  c := coalesce((cur->>'c')::int, 0);
  n := coalesce((cur->>'n')::int, 0);
  if p_action = 'add' then
    c := c + 1;
    if c >= 3 then
      -- 3rd collision: 1-minute timeout outside the field, counter starts again
      cur := jsonb_build_object('c', 0, 'n', n + 1, 'until', now() + interval '60 seconds');
    else
      cur := cur || jsonb_build_object('c', c, 'n', n);
    end if;
  elsif p_action = 'remove' then
    cur := cur || jsonb_build_object('c', greatest(c - 1, 0));
  elsif p_action = 'cancel_penalty' then
    -- undo the last penalty: back to 2 collisions, no timeout
    cur := jsonb_build_object('c', 2, 'n', greatest(n - 1, 0), 'until', null);
  elsif p_action = 'end_penalty' then
    -- robot returns early (penalty served)
    cur := cur || jsonb_build_object('until', null);
  else
    raise exception 'Unknown action';
  end if;
  update matches set robots = r || jsonb_build_object(p_robot, cur),
    status = case when status = 'called' then 'live' else status end, updated_at = now()
  where id = p_match;
end $function$
;

CREATE OR REPLACE FUNCTION public.finish_match(p_pin text, p_match uuid, p_winner text, p_walkover boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r matches%rowtype;
begin
  perform check_pin(p_pin);
  select * into r from matches where id = p_match for update;
  if not found then raise exception 'Match not found'; end if;
  if r.status = 'done' then raise exception 'Match is already finished'; end if;
  if r.team_a is null or r.team_b is null then raise exception 'Both teams are not known yet'; end if;
  if p_winner not in ('a','b','draw') then raise exception 'Pick a winner'; end if;
  if p_winner = 'draw' and r.stage <> 'group' then raise exception 'Knockout matches need a winner'; end if;
  update matches set status = 'done', winner = p_winner, walkover = coalesce(p_walkover,false),
    score_a = case when p_walkover then (case when p_winner = 'a' then 2 else 0 end) else score_a end,
    score_b = case when p_walkover then (case when p_winner = 'b' then 2 else 0 end) else score_b end,
    timer_elapsed_ms = case when timer_running then timer_elapsed_ms + (extract(epoch from now() - timer_started_at) * 1000)::int else timer_elapsed_ms end,
    timer_running = false, timer_started_at = null, finished_at = now(), updated_at = now()
  where id = p_match returning * into r;
  perform propagate(r, false);
end $function$
;

CREATE OR REPLACE FUNCTION public.reopen_match(p_pin text, p_match uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r matches%rowtype;
begin
  perform check_pin(p_pin);
  select * into r from matches where id = p_match for update;
  if r.status <> 'done' then raise exception 'Match is not finished'; end if;
  perform propagate(r, true);
  update matches set status = 'live', winner = null, walkover = false, finished_at = null, updated_at = now() where id = p_match;
end $function$
;

-- ================================================================ trigger: default timer when a match is called

CREATE OR REPLACE FUNCTION public.set_default_timer()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.status = 'called' and old.status = 'pending' then
    if (select sport from categories where code = new.category) = 'sumo' then
      new.timer_label := 'Round 1'; new.timer_target_ms := 150000;
    else
      new.timer_label := 'Match'; new.timer_target_ms := 600000;
    end if;
    new.timer_elapsed_ms := 0; new.timer_running := false; new.timer_started_at := null;
  end if;
  return new;
end $function$
;

drop trigger if exists matches_default_timer on matches;
create trigger matches_default_timer before update on matches for each row execute function set_default_timer();

-- ================================================================ permissions
-- Internal helpers (check_pin, insert_matches, propagate, set_default_timer) stay private.

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function server_now(), verify_pin(text), register_teams(jsonb),
  admin_data(text), admin_update_team(text,uuid,text,text,text,jsonb), admin_delete_team(text,uuid),
  save_draw(text,text,jsonb,jsonb), admin_add_to_group(text,uuid,uuid,jsonb), save_knockout(text,text,jsonb),
  admin_set_station(text,int,boolean), change_pin(text,text), call_next(text,int), assign_match(text,uuid,int),
  unassign_match(text,uuid), ref_set(text,uuid,jsonb), ref_timer(text,uuid,text,text,int),
  ref_collision(text,uuid,text,text), finish_match(text,uuid,text,boolean), reopen_match(text,uuid),
  admin_fix_result(text,uuid,int,int,text)
  to anon, authenticated;
