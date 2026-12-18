// Edge Function "photos": Fotovorschläge von Pexels.
// Bereitstellen mit "Verify JWT" = AUS – die Funktion prüft selbst.
// Benötigte Secrets: PEXELS_API_KEY, CRON_SECRET
// (SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.)
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PEXELS_KEY = Deno.env.get("PEXELS_API_KEY") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

interface PexelsPhoto {
  id: number;
  url: string;
  alt: string | null;
  photographer: string;
  photographer_url: string;
  src: { large: string; medium: string };
}
interface PexelsResult { photos: PexelsPhoto[]; remaining: number | null; limited: boolean }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// Vergleich in konstanter Zeit (gegen Timing-Angriffe)
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && x.length > 0;
}

async function searchPexels(query: string, perPage: number): Promise<PexelsResult> {
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("locale", "de-DE");
  url.searchParams.set("orientation", "landscape");
  const res = await fetch(url, { headers: { Authorization: PEXELS_KEY } });
  const rem = res.headers.get("X-Ratelimit-Remaining");
  const remaining = rem === null ? null : Number(rem);
  if (res.status === 429) return { photos: [], remaining: 0, limited: true };
  if (!res.ok) throw new Error(`Pexels-Fehler ${res.status}`);
  const data = await res.json() as { photos?: PexelsPhoto[] };
  return { photos: data.photos ?? [], remaining, limited: false };
}

// Suchbegriffe aus dem Rezepttitel ableiten
function buildQueries(title: string): string[] {
  const cleaned = title
    .replace(/\([^)]*\)/g, " ")                       // Klammerinhalt
    .replace(/\b(nach\s+.+?\s+Art)\b/gi, " ")          // "nach Omas Art"
    .replace(/(^|\s)(à|a)\s+la\s.*$/i, " ")            // "à la Mama" (bis zum Ende)
    .replace(/\b(Omas?|Opas?|Mamas?|Papas?|Tante\s+\S+)(['’]s)?\b/gi, " ")
    .replace(/["„“”'’,;:!?\-–]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter((w) => w.length > 1);
  if (words.length === 0) return title.trim() ? [title.trim()] : [];
  const STOP = /^(mit|und|in|im|auf|an|am|aus|vom|von|zu|zum|zur|der|die|das|dem|den|des)$/i;
  const mainWords = words.slice(0, 4);
  while (mainWords.length > 1 && STOP.test(mainWords[mainWords.length - 1])) mainWords.pop();
  const main = mainWords.join(" ");
  // Ersatz: das Hauptwort vor "mit/und/…" – meist das letzte großgeschriebene Wort
  const cut = words.findIndex((w) => STOP.test(w));
  const head = cut > 0 ? words.slice(0, cut) : words;
  const last = [...head].reverse().find((w) => /^\p{Lu}/u.test(w)) ?? head[head.length - 1];
  return main.toLowerCase() === last.toLowerCase() ? [main] : [main, last];
}

async function handleSuggest(req: Request, query: string): Promise<Response> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Nicht angemeldet" }, 401);
  const { data: userData, error: userErr } = await db.auth.getUser(token);
  if (userErr || !userData?.user) return json({ error: "Nicht angemeldet" }, 401);
  const { data: admin, error: adminErr } = await db
    .from("admins").select("user_id").eq("user_id", userData.user.id).maybeSingle();
  if (adminErr) return json({ error: "Admin-Prüfung fehlgeschlagen" }, 500);
  if (!admin) return json({ error: "Keine Berechtigung" }, 403);

  const q = query.trim().slice(0, 100);
  if (!q) return json({ error: "Suchbegriff fehlt" }, 400);
  const result = await searchPexels(q, 8);
  if (result.limited) return json({ error: "Pexels-Limit erreicht, bitte später erneut versuchen" }, 429);
  return json({
    photos: result.photos.map((p) => ({
      id: p.id, src: p.src.large, thumb: p.src.medium, photographer: p.photographer,
      photographer_url: p.photographer_url, url: p.url, alt: p.alt ?? "",
    })),
  });
}

async function handleAuto(req: Request, rawLimit: unknown): Promise<Response> {
  if (!CRON_SECRET || !safeEqual(req.headers.get("x-cron-secret") ?? "", CRON_SECRET)) {
    return json({ error: "Nicht berechtigt" }, 401);
  }
  const limit = Math.min(15, Math.max(1, Math.floor(Number(rawLimit) || 8)));

  // Zuerst "Meine Rezepte" (collection_id null), danach Sammlungen
  const recipes: { id: number; title: string }[] = [];
  for (const mine of [true, false]) {
    if (recipes.length >= limit) break;
    let q = db.from("recipes").select("id, title")
      .is("image_url", null).is("image_path", null).is("photo_checked_at", null);
    q = mine ? q.is("collection_id", null) : q.not("collection_id", "is", null);
    const { data, error } = await q.order("id").limit(limit - recipes.length);
    if (error) return json({ error: error.message }, 500);
    recipes.push(...(data ?? []));
  }

  let processed = 0, withPhoto = 0, stoppedEarly = false;
  for (const recipe of recipes) {
    let photo: PexelsPhoto | null = null;
    let complete = true; // false = Suche abgebrochen, Rezept beim nächsten Lauf erneut versuchen
    const queries = buildQueries(recipe.title).slice(0, 2);
    for (let i = 0; i < queries.length; i++) {
      const result = await searchPexels(queries[i], 1);
      if (result.limited) { stoppedEarly = true; complete = false; break; }
      photo = result.photos[0] ?? null;
      const low = result.remaining !== null && result.remaining < 20;
      if (low) stoppedEarly = true;
      if (photo) break;
      if (low) { complete = i === queries.length - 1; break; }
    }
    if (!complete) break; // nicht als geprüft markieren
    const update: Record<string, unknown> = { photo_checked_at: new Date().toISOString() };
    if (photo) {
      update.image_url = photo.src.large;
      update.image_credit = {
        photographer: photo.photographer, photographer_url: photo.photographer_url,
        url: photo.url, source: "Pexels",
      };
      update.image_suggested = true;
      withPhoto++;
    }
    const { error } = await db.from("recipes").update(update).eq("id", recipe.id);
    if (error) return json({ error: error.message, processed, withPhoto }, 500);
    processed++;
    if (stoppedEarly) break;
  }
  return json({ processed, withPhoto, stoppedEarly });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt" }, 405);
  if (!PEXELS_KEY) return json({ error: "PEXELS_API_KEY fehlt" }, 500);
  try {
    const body = await req.json().catch(() => null) as
      { mode?: string; query?: unknown; limit?: unknown } | null;
    if (!body) return json({ error: "Ungültiges JSON" }, 400);
    if (body.mode === "suggest") return await handleSuggest(req, String(body.query ?? ""));
    if (body.mode === "auto") return await handleAuto(req, body.limit);
    return json({ error: "Unbekannter Modus" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});
