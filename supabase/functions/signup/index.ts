// Makes a player account from a nick and a password.
// Supabase signs people in by e-mail, so the nick becomes a made-up address that is
// never used for mail (the same rule is in voxel-field/walk/account.js).
import { createClient } from "npm:@supabase/supabase-js@2";

const MAIL = "players.riverside-game.app";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function mailFor(nick: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nick.toLowerCase())));
  return "p" + [...hash].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32) + "@" + MAIL;
}

// The same rule as SafetyWords.bad in voxel-field/walk/safety.js: rude words and long numbers.
const BAD_RU = ["хуй","хуе","хуя","хуи","пизд","пізд","ебат","ебан","ебал","ебуч","еблан","ибат","йоб","бляд","блят","сука","сучк","сучар",
  "мудак","мудил","гандон","гондон","пидор","пидар","підор","підар","педик","шлюх","залуп","дроч","говн","срак","жоп",
  "сиськ","письк","пенис","вагин","секс","порн","курва","лайно","наркот","убью","убей","сдохни","здохни","гитлер","гітлер","нацист","фашист"];
const BAD_EN = ["fuck","fuk","shit","bitch","cunt","dick","pusy","niga","niger","porn","sex","rape","nazi","hitler","whore","slut","penis","vagina","asshole","ashole"];
const LOOK: Record<string, string> = { a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у", "0": "о", "3": "з", "4": "ч", "6": "б" };
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", "$": "s" };
function badName(text: string) {
  const raw = text.toLowerCase().replace(/ё/g, "е");
  if ((raw.match(/\d/g) ?? []).length >= 6) return true;
  const base = raw.replace(/[^\p{L}\p{N}@$]/gu, "");
  const squeeze = (s: string) => s.replace(/(.)\1+/gu, "$1");
  const cyr = squeeze([...base].map((c) => LOOK[c] ?? c).join("")).replace(/барсук/g, "");
  const lat = squeeze([...base].map((c) => LEET[c] ?? c).join(""));
  return BAD_RU.some((w) => cyr.includes(w)) || BAD_EN.some((w) => lat.includes(w));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return answer(405, { error: "Только POST" });
  let body: { nick?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return answer(400, { error: "Пустой запрос" }); }
  const nick = String(body.nick ?? "").replace(/[\u0000-\u001f<>&"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  const password = String(body.password ?? "");
  if (nick.length < 2) return answer(400, { error: "Ник — от 2 до 16 букв" });
  if (badName(nick)) return answer(400, { error: "Этот ник не подходит. Придумай другой: без грубых слов, фамилии и номеров." });
  if (password.length < 6 || password.length > 72) return answer(400, { error: "Пароль — от 6 до 72 знаков" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: taken } = await admin.from("profiles").select("id").eq("nick_key", nick.toLowerCase()).maybeSingle();
  if (taken) return answer(409, { error: "Такой ник уже занят. Придумай другой." });

  const { data, error } = await admin.auth.admin.createUser({
    email: await mailFor(nick), password, email_confirm: true, user_metadata: { nick },
  });
  if (error || !data.user) {
    const busy = /already|registered|exists/i.test(error?.message ?? "");
    console.error("signup", error?.message);
    // Many children at once: the game waits a little and repeats the same request by itself.
    if (error?.status === 429 || (error?.status ?? 0) >= 500 && !busy) return answer(503, { error: "Сейчас заходит очень много игроков. Подожди минутку и нажми ещё раз." });
    return answer(busy ? 409 : 500, { error: busy ? "Такой ник уже занят. Придумай другой." : "Не получилось создать аккаунт" });
  }
  const { error: profileError } = await admin.from("profiles").insert({ id: data.user.id, nick });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return answer(409, { error: "Такой ник уже занят. Придумай другой." });
  }
  return answer(200, { ok: true });
});
