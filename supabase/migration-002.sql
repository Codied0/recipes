-- =====================================================================
-- Rezeptmanager – Migration 002: Sammlungen, Favoriten, Suche, Auto-Fotos
-- Nach schema.sql im Supabase-Dashboard unter "SQL Editor" ausführen
-- (bei neuen UND bestehenden Projekten).
-- Das Skript kann gefahrlos mehrfach ausgeführt werden.
-- =====================================================================


-- ---------- Erweiterungen ----------

create extension if not exists pg_trgm with schema extensions;


-- ---------- Sammlungen ----------

create table if not exists public.collections (
    id            bigint generated always as identity primary key,
    name          text not null check (char_length(name) between 1 and 60),
    source_name   text check (char_length(source_name) <= 100),
    source_url    text check (source_url ~ '^https?://'),
    license_note  text check (char_length(license_note) <= 500),
    is_public     boolean not null default false,
    created_at    timestamptz default now()
);


-- ---------- Neue Spalten an den Rezepten ----------
-- collection_id = null bedeutet "Meine Rezepte"

alter table public.recipes add column if not exists collection_id    bigint references public.collections (id) on delete cascade;
alter table public.recipes add column if not exists external_id      text;
alter table public.recipes add column if not exists search_text      text;
alter table public.recipes add column if not exists image_credit     jsonb;   -- {photographer, photographer_url, url, source}
alter table public.recipes add column if not exists image_suggested  boolean not null default false;
alter table public.recipes add column if not exists photo_checked_at timestamptz;


-- ---------- Favoriten ----------

create table if not exists public.favorites (
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    recipe_id   bigint not null references public.recipes (id) on delete cascade,
    created_at  timestamptz default now(),
    primary key (user_id, recipe_id)
);

create index if not exists favorites_recipe_idx on public.favorites (recipe_id);


-- ---------- Indizes ----------

-- Volltext-artige Suche (like '%wort%') über einen Trigramm-Index.
-- Das Schema von pg_trgm wird ermittelt, falls die Erweiterung schon
-- früher in einem anderen Schema installiert wurde.
do $$
declare
    s text;
begin
    select n.nspname into s
    from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_trgm';

    execute format('create index if not exists recipes_search_text_trgm_idx
                    on public.recipes using gin (search_text %I.gin_trgm_ops)', s);
end $$;

create unique index if not exists recipes_collection_external_idx
    on public.recipes (collection_id, external_id) where external_id is not null;
create index if not exists recipes_collection_title_idx
    on public.recipes (collection_id, title);
create index if not exists recipes_collection_updated_idx
    on public.recipes (collection_id, updated_at desc);
-- Rezepte, für die noch ein Foto gesucht werden soll (Edge Function "photos")
create index if not exists recipes_needs_photo_idx
    on public.recipes ((collection_id is not null), id)
    where image_url is null and image_path is null and photo_checked_at is null;


-- ---------- Suchtext (search_text) automatisch pflegen ----------
-- search_text = Titel + Tags + Zutatennamen, kleingeschrieben.
-- Trigger halten ihn aktuell – egal ob per Import oder im Editor gespeichert wird.

create or replace function public.recipe_search_text(p_recipe_id bigint, p_title text, p_tags text[])
returns text
language sql
stable
set search_path = ''
as $$
    select lower(concat_ws(' ', p_title, array_to_string(p_tags, ' '),
                 (select string_agg(i.name, ' ' order by i.position)
                  from public.ingredients i
                  where i.recipe_id = p_recipe_id)));
$$;

create or replace function public.recipes_set_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.search_text := public.recipe_search_text(new.id, new.title, new.tags);
    return new;
end;
$$;

drop trigger if exists recipes_search_text on public.recipes;
create trigger recipes_search_text
    before insert or update of title, tags on public.recipes
    for each row execute function public.recipes_set_search_text();

create or replace function public.ingredients_refresh_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op in ('INSERT', 'UPDATE') then
        update public.recipes p
        set search_text = public.recipe_search_text(p.id, p.title, p.tags)
        where p.id in (select n.recipe_id from new_rows n);
    end if;
    if tg_op in ('DELETE', 'UPDATE') then
        update public.recipes p
        set search_text = public.recipe_search_text(p.id, p.title, p.tags)
        where p.id in (select o.recipe_id from old_rows o);
    end if;
    return null;
end;
$$;

drop trigger if exists ingredients_search_text_ins on public.ingredients;
drop trigger if exists ingredients_search_text_upd on public.ingredients;
drop trigger if exists ingredients_search_text_del on public.ingredients;
create trigger ingredients_search_text_ins
    after insert on public.ingredients
    referencing new table as new_rows
    for each statement execute function public.ingredients_refresh_search_text();
create trigger ingredients_search_text_upd
    after update on public.ingredients
    referencing old table as old_rows new table as new_rows
    for each statement execute function public.ingredients_refresh_search_text();
create trigger ingredients_search_text_del
    after delete on public.ingredients
    referencing old table as old_rows
    for each statement execute function public.ingredients_refresh_search_text();

-- Bestehende Rezepte nachtragen
update public.recipes p
set search_text = public.recipe_search_text(p.id, p.title, p.tags);


-- ---------- Sichtbarkeit ----------

create or replace function public.can_see_collection(cid bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select cid is null
        or (select auth.uid()) is not null
        or exists (select 1 from public.collections c where c.id = cid and c.is_public);
$$;

revoke all on function public.can_see_collection(bigint) from public;
grant execute on function public.can_see_collection(bigint) to anon, authenticated;


-- ---------- Tabellen freigeben ----------
-- (neue Supabase-Projekte geben Tabellen nicht automatisch frei)

grant usage on schema public to anon, authenticated;
grant select on public.recipes, public.ingredients, public.steps to anon, authenticated;
grant insert, update, delete on public.recipes, public.ingredients, public.steps to authenticated;
grant select on public.collections to anon, authenticated;
grant insert, update, delete on public.collections to authenticated;
grant select, insert, delete on public.favorites to authenticated;
-- anon braucht Leserecht, weil search_recipes() die Tabelle erwähnt;
-- ohne Policy für anon sieht anon trotzdem keine einzige Zeile.
grant select on public.favorites to anon;


-- ---------- Zugriffsregeln (Row Level Security) ----------

alter table public.collections enable row level security;
alter table public.favorites   enable row level security;

-- Alte Leseregel "jeder sieht alles" ersetzen
drop policy if exists "Alle dürfen lesen" on public.recipes;
drop policy if exists "Alle dürfen lesen" on public.ingredients;
drop policy if exists "Alle dürfen lesen" on public.steps;

drop policy if exists "Lesen je nach Sichtbarkeit" on public.recipes;
create policy "Lesen je nach Sichtbarkeit" on public.recipes
    for select to anon, authenticated
    using (public.can_see_collection(collection_id));

drop policy if exists "Lesen je nach Sichtbarkeit" on public.ingredients;
create policy "Lesen je nach Sichtbarkeit" on public.ingredients
    for select to anon, authenticated
    using (exists (select 1 from public.recipes r where r.id = ingredients.recipe_id));

drop policy if exists "Lesen je nach Sichtbarkeit" on public.steps;
create policy "Lesen je nach Sichtbarkeit" on public.steps
    for select to anon, authenticated
    using (exists (select 1 from public.recipes r where r.id = steps.recipe_id));

-- Die Policies "Admins dürfen schreiben" aus schema.sql bleiben unverändert.

drop policy if exists "Sammlungen lesen" on public.collections;
create policy "Sammlungen lesen" on public.collections
    for select to anon, authenticated
    using (is_public or (select auth.uid()) is not null);

drop policy if exists "Admins dürfen schreiben" on public.collections;
create policy "Admins dürfen schreiben" on public.collections
    for all to authenticated
    using ((select public.is_admin()))
    with check ((select public.is_admin()));

drop policy if exists "Eigene Favoriten" on public.favorites;
create policy "Eigene Favoriten" on public.favorites
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));


-- ---------- Import (eine Transaktion pro Aufruf) ----------

drop function if exists public.import_recipes(jsonb, boolean);

create or replace function public.import_recipes(payload jsonb,
                                                 replace_existing boolean default true,
                                                 target_collection bigint default null)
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
    ext_id       text;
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
        ext_id := nullif(btrim(r->>'externalId'), '');

        tag_list := case when jsonb_typeof(r->'tags') = 'array'
                         then array(select lower(btrim(x)) from jsonb_array_elements_text(r->'tags') as x)
                         else '{}'::text[] end;

        -- Vorhandenes Rezept suchen – immer nur innerhalb derselben Sammlung
        existing_id := null;
        if ext_id is not null then
            select p.id into existing_id
            from public.recipes p
            where p.collection_id is not distinct from target_collection
              and p.external_id = ext_id
            order by p.id
            limit 1;
        elsif replace_existing then
            select p.id into existing_id
            from public.recipes p
            where p.collection_id is not distinct from target_collection
              and lower(p.title) = lower(t)
            order by p.id
            limit 1;
        end if;

        if existing_id is null then
            insert into public.recipes (title, description, category, tags, servings, prep_time_minutes,
                                        cook_time_minutes, difficulty, notes, source, image_url,
                                        collection_id, external_id)
            values (t, r->>'description', r->>'category', tag_list, (r->>'servings')::int,
                    (r->>'prepTimeMinutes')::int, (r->>'cookTimeMinutes')::int, r->>'difficulty',
                    r->>'notes', r->>'source', r->>'imageUrl',
                    target_collection, ext_id)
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
                external_id       = coalesce(ext_id, p.external_id),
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

        -- Suchtext setzen (der Trigger auf ingredients tut das ebenfalls; hier zur Sicherheit explizit)
        update public.recipes p
        set search_text = public.recipe_search_text(p.id, p.title, p.tags)
        where p.id = rid;

        imported_id := rid;
        imported_title := t;
        return next;
    end loop;
end;
$$;

revoke all on function public.import_recipes(jsonb, boolean, bigint) from public, anon;
grant execute on function public.import_recipes(jsonb, boolean, bigint) to authenticated;


-- ---------- Suche (per GET aufrufbar, RLS gilt) ----------

create or replace function public.search_recipes(q text default null,
                                                 p_collection bigint default null,
                                                 p_scope text default 'mine',
                                                 p_category text default null,
                                                 p_limit int default 48,
                                                 p_offset int default 0)
returns table (id bigint, title text, category text, tags text[], servings int,
               prep_time_minutes int, cook_time_minutes int, difficulty text,
               image_url text, image_path text, collection_id bigint, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
    with w as (
        -- Suchwörter; % _ und \ werden für LIKE maskiert
        select array(
            select replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_')
            from regexp_split_to_table(lower(btrim(coalesce(q, ''))), '\s+') as x
            where x <> ''
        ) as words
    )
    select r.id, r.title, r.category, r.tags, r.servings,
           r.prep_time_minutes, r.cook_time_minutes, r.difficulty,
           r.image_url, r.image_path, r.collection_id,
           count(*) over () as total_count
    from public.recipes r
    cross join w
    where case p_scope
              when 'mine'       then r.collection_id is null
              when 'collection' then r.collection_id = p_collection
              when 'favorites'  then exists (select 1 from public.favorites f
                                             where f.recipe_id = r.id
                                               and f.user_id = (select auth.uid()))
              else false
          end
      and (p_category is null or r.category = p_category)
      and not exists (select 1 from unnest(w.words) as u(word)
                      where coalesce(r.search_text, '') not like '%' || u.word || '%')
    order by case when p_scope = 'collection' then r.title end asc,
             case when p_scope = 'collection' then r.id end asc,
             case when p_scope is distinct from 'collection' then r.updated_at end desc,
             r.id desc
    limit greatest(1, least(coalesce(p_limit, 48), 100))
    offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_recipes(text, bigint, text, text, int, int) from public;
grant execute on function public.search_recipes(text, bigint, text, text, int, int) to anon, authenticated;


create or replace function public.recipe_categories(p_scope text default 'mine',
                                                    p_collection bigint default null)
returns setof text
language sql
stable
security invoker
set search_path = ''
as $$
    select distinct r.category
    from public.recipes r
    where r.category is not null
      and case p_scope
              when 'mine'       then r.collection_id is null
              when 'collection' then r.collection_id = p_collection
              when 'favorites'  then exists (select 1 from public.favorites f
                                             where f.recipe_id = r.id
                                               and f.user_id = (select auth.uid()))
              else false
          end
    order by 1;
$$;

revoke all on function public.recipe_categories(text, bigint) from public;
grant execute on function public.recipe_categories(text, bigint) to anon, authenticated;
