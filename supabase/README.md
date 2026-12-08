# Database (Supabase)

Run these in order in a new Supabase project (SQL editor, or `supabase db push`):

1. `migrations/20261126075412_init_schema.sql`: tables, row-level security (public read-only), realtime.
2. `migrations/20261126090200_functions.sql`: all PIN-checked server functions, the default-timer trigger,
   the soccer robot-collision column, and permissions.
3. `migrations/20261209000000_cr001_team_checkin.sql` (CR-001): adds `teams.checked_in_at`, the
   `admin_check_in` function, and makes `call_next` and `assign_match` skip teams that are not checked in.
   Teams that already played get checked in by the migration, so an event in progress keeps running.

Then set the crew PIN (pick your own, 8+ characters; never commit it):

```sql
insert into app_secrets(id, pin_hash)
values (1, extensions.crypt('YOUR-PIN-HERE', extensions.gen_salt('bf')))
on conflict (id) do update set pin_hash = excluded.pin_hash;
```

After that, the PIN can be changed from the app (Admin → Settings).

## Wipe all event data (keeps categories, stations and the PIN)

```sql
begin;
delete from matches; delete from groups; delete from team_members;
delete from teams; delete from registrations; delete from schools;
update categories set groups_drawn = false;
commit;
```
