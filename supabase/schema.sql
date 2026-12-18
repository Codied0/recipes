-- =====================================================================
-- WICHTIG: Nach diesem Skript muss IMMER auch supabase/migration-002.sql
-- ausgeführt werden – bei neuen und bei bestehenden Projekten (auch wenn
-- dieses Skript erneut ausgeführt wurde). Erst sie setzt die aktuellen
-- Leseregeln, Sammlungen, Favoriten, Suche und den neuen Import.
-- =====================================================================

-- =====================================================================
-- Rezeptmanager – Supabase-Setup
-- Komplett im Supabase-Dashboard unter "SQL Editor" ausführen.
-- Das Skript kann gefahrlos mehrfach ausgeführt werden.
-- =====================================================================


-- ---------- Tabellen ----------

create table if not exists public.recipes (
    id                 bigint generated always as identity primary key,
    title              text not null check (char_length(title) between 1 and 120),
    description        text check (char_length(description) <= 500),
    category           text check (category in ('Frühstück', 'Vorspeise', 'Hauptgericht', 'Beilage', 'Salat',
                                                'Suppe', 'Dessert', 'Gebäck', 'Snack', 'Getränk', 'Sonstiges')),
    tags               text[] not null default '{}',
    servings           integer not null check (servings between 1 and 100),
    prep_time_minutes  integer check (prep_time_minutes >= 0),
    cook_time_minutes  integer check (cook_time_minutes >= 0),
    difficulty         text check (difficulty in ('einfach', 'mittel', 'schwer')),
    notes              text check (char_length(notes) <= 2000),
    source             text check (char_length(source) <= 300),
    image_url          text check (image_url ~ '^https?://'),
    image_path         text,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);

create table if not exists public.ingredients (
    id          bigint generated always as identity primary key,
    recipe_id   bigint not null references public.recipes (id) on delete cascade,
    position    integer not null,
    group_name  text check (char_length(group_name) <= 60),
    amount      numeric check (amount > 0),
    unit        text check (unit in ('g', 'kg', 'mg', 'ml', 'cl', 'l', 'TL', 'EL', 'Msp.', 'Prise', 'Tasse', 'Bund',
                                     'Zehe', 'Scheibe', 'Dose', 'Packung', 'Becher', 'Handvoll', 'Zweig', 'Blatt')),
    name        text not null check (char_length(name) between 1 and 100),
    note        text check (char_length(note) <= 100)
);

create table if not exists public.steps (
    id          bigint generated always as identity primary key,
    recipe_id   bigint not null references public.recipes (id) on delete cascade,
    position    integer not null,
    text        text not null check (char_length(text) between 1 and 1000)
);

create index if not exists ingredients_recipe_idx on public.ingredients (recipe_id, position);
create index if not exists steps_recipe_idx on public.steps (recipe_id, position);

-- Wer darf schreiben? (Einträge siehe ganz unten)
create table if not exists public.admins (
    user_id uuid primary key references auth.users (id) on delete cascade
);


-- ---------- Admin-Prüfung ----------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;


-- ---------- Tabellen für die Webseite freigeben ----------
-- (neue Supabase-Projekte geben Tabellen nicht mehr automatisch frei;
--  was genau erlaubt ist, regeln die Policies darunter)

grant usage on schema public to anon, authenticated;
grant select on public.recipes, public.ingredients, public.steps to anon, authenticated;
grant insert, update, delete on public.recipes, public.ingredients, public.steps to authenticated;


-- ---------- Zugriffsregeln (Row Level Security) ----------

alter table public.recipes     enable row level security;
alter table public.ingredients enable row level security;
alter table public.steps       enable row level security;
alter table public.admins      enable row level security;  -- keine Policy = von außen unsichtbar

do $$
declare
    t text;
begin
    foreach t in array array['recipes', 'ingredients', 'steps'] loop
        execute format('drop policy if exists "Alle dürfen lesen" on public.%I', t);
        execute format('drop policy if exists "Admins dürfen schreiben" on public.%I', t);

        execute format('create policy "Alle dürfen lesen" on public.%I
                        for select to anon, authenticated using (true)', t);
        execute format('create policy "Admins dürfen schreiben" on public.%I
                        for all to authenticated
                        using ((select public.is_admin()))
                        with check ((select public.is_admin()))', t);
    end loop;
end $$;


-- ---------- Import (eine Transaktion pro Aufruf) ----------

create or replace function public.import_recipes(payload jsonb, replace_existing boolean default true)
returns table (imported_id bigint, imported_title text, import_action text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    r            jsonb;
    rid          bigint;
    existing_id  bigint;
    t            text;
    tag_list     text[];
begin
    if not public.is_admin() then
        raise exception 'Keine Berechtigung' using errcode = '42501';
    end if;

    if payload->>'format' is distinct from 'rezeptmanager'
       or jsonb_typeof(payload->'recipes') is distinct from 'array' then
        raise exception 'Ungültige Importdatei' using errcode = '22023';
    end if;

    for r in select value from jsonb_array_elements(payload->'recipes') loop
        t := btrim(r->>'title');

        tag_list := case when jsonb_typeof(r->'tags') = 'array'
                         then array(select lower(btrim(x)) from jsonb_array_elements_text(r->'tags') as x)
                         else '{}'::text[] end;

        existing_id := null;
        if replace_existing then
            select p.id into existing_id
            from public.recipes p
            where lower(p.title) = lower(t)
            order by p.id
            limit 1;
        end if;

        if existing_id is null then
            insert into public.recipes (title, description, category, tags, servings, prep_time_minutes,
                                        cook_time_minutes, difficulty, notes, source, image_url)
            values (t, r->>'description', r->>'category', tag_list, (r->>'servings')::int,
                    (r->>'prepTimeMinutes')::int, (r->>'cookTimeMinutes')::int, r->>'difficulty',
                    r->>'notes', r->>'source', r->>'imageUrl')
            returning id into rid;
            import_action := 'created';
        else
            update public.recipes p set
                title             = t,
                description       = r->>'description',
                category          = r->>'category',
                tags              = tag_list,
                servings          = (r->>'servings')::int,
                prep_time_minutes = (r->>'prepTimeMinutes')::int,
                cook_time_minutes = (r->>'cookTimeMinutes')::int,
                difficulty        = r->>'difficulty',
                notes             = r->>'notes',
                source            = r->>'source',
                image_url         = coalesce(r->>'imageUrl', p.image_url),
                updated_at        = now()
            where p.id = existing_id;

            delete from public.ingredients i where i.recipe_id = existing_id;
            delete from public.steps s where s.recipe_id = existing_id;
            rid := existing_id;
            import_action := 'updated';
        end if;

        insert into public.ingredients (recipe_id, position, group_name, amount, unit, name, note)
        select rid, e.ord - 1, e.value->>'group', (e.value->>'amount')::numeric,
               e.value->>'unit', btrim(e.value->>'name'), e.value->>'note'
        from jsonb_array_elements(r->'ingredients') with ordinality as e(value, ord);

        insert into public.steps (recipe_id, position, text)
        select rid, e.ord - 1, btrim(e.value)
        from jsonb_array_elements_text(r->'steps') with ordinality as e(value, ord);

        imported_id := rid;
        imported_title := t;
        return next;
    end loop;
end;
$$;

revoke all on function public.import_recipes(jsonb, boolean) from public, anon;
grant execute on function public.import_recipes(jsonb, boolean) to authenticated;


-- ---------- Foto-Speicher ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins verwalten Rezeptfotos" on storage.objects;
create policy "Admins verwalten Rezeptfotos" on storage.objects
    for all to authenticated
    using (bucket_id = 'recipe-images' and (select public.is_admin()))
    with check (bucket_id = 'recipe-images' and (select public.is_admin()));


-- =====================================================================
-- ZUM SCHLUSS: dich selbst als Admin eintragen.
-- Vorher unter Authentication → Users → "Add user" deinen Account anlegen,
-- dann hier deine E-Mail-Adresse einsetzen und nur diese Zeile ausführen:
--
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'deine@email.de'
-- on conflict do nothing;
-- =====================================================================
