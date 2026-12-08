-- CR-001: team check-in before matches are called.
-- A match is only called (call_next) or assigned (assign_match) when both teams have checked in.
-- Rollback: re-run call_next and assign_match from 20261126090200_functions.sql,
--   drop function admin_check_in(text,uuid,boolean); alter table teams drop column checked_in_at;

alter table teams add column if not exists checked_in_at timestamptz;

-- Teams that have already played are treated as present, so running this
-- migration during an event does not stop the queue.
update teams t set checked_in_at = now()
where checked_in_at is null and exists (
  select 1 from matches m
  where m.status <> 'pending' and (m.team_a = t.id or m.team_b = t.id));

-- ================================================================ admin: check a team in or out

CREATE OR REPLACE FUNCTION public.admin_check_in(p_pin text, p_team uuid, p_in boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform check_pin(p_pin);
  update teams set checked_in_at = case when p_in then now() else null end where id = p_team;
  if not found then raise exception 'Team not found'; end if;
end $function$
;

-- ================================================================ referee: only call checked-in teams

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
    and exists (select 1 from teams x where x.id = m.team_a and x.checked_in_at is not null)
    and exists (select 1 from teams x where x.id = m.team_b and x.checked_in_at is not null)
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
  if exists (select 1 from teams where id in (r.team_a, r.team_b) and checked_in_at is null) then
    raise exception 'Both teams must check in first'; end if;
  if exists (select 1 from matches o where o.status in ('called','live')
        and (o.team_a in (r.team_a, r.team_b) or o.team_b in (r.team_a, r.team_b))) then
    raise exception 'One of these teams is playing on another station'; end if;
  update matches set status = 'called', station_id = p_station, called_at = now(), updated_at = now() where id = p_match;
end $function$
;

-- ================================================================ permissions

revoke execute on function admin_check_in(text,uuid,boolean) from public, anon, authenticated;
grant execute on function admin_check_in(text,uuid,boolean) to anon, authenticated;
