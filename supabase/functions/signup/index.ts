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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return answer(405, { error: "Только POST" });
  let body: { nick?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return answer(400, { error: "Пустой запрос" }); }
  const nick = String(body.nick ?? "").replace(/[\u0000-\u001f<>&"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  const password = String(body.password ?? "");
  if (nick.length < 2) return answer(400, { error: "Ник — от 2 до 16 букв" });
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
    return answer(busy ? 409 : 500, { error: busy ? "Такой ник уже занят. Придумай другой." : "Не получилось создать аккаунт" });
  }
  const { error: profileError } = await admin.from("profiles").insert({ id: data.user.id, nick });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return answer(409, { error: "Такой ник уже занят. Придумай другой." });
  }
  return answer(200, { ok: true });
});
