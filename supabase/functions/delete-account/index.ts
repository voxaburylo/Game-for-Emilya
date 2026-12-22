// Deletes the caller's own player account for good.
// Called from the game (walk/safety.js) and from the web page voxel-field/delete-account.html.
// The caller must be signed in (JWT) and must repeat the password. Deleting the auth user
// cascades to profiles, friendships, blocks, family membership, home plots, shops,
// saved progress, wallet and reports. Rows without a foreign key are removed here.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return answer(405, { error: "Только POST" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return answer(401, { error: "Сначала войди в аккаунт" });
  let body: { password?: unknown };
  try { body = await req.json(); } catch { return answer(400, { error: "Пустой запрос" }); }
  const password = String(body.password ?? "");
  if (password.length < 6 || password.length > 72) return answer(400, { error: "Введи пароль" });

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: whoError } = await admin.auth.getUser(token);
  const user = who?.user;
  if (whoError || !user?.email) return answer(401, { error: "Сначала войди в аккаунт" });

  // The password is checked with a separate client that keeps no session.
  const check = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signed, error: passError } = await check.auth.signInWithPassword({ email: user.email, password });
  // The password limit of Supabase Auth counts this function's address, not the player's.
  if (passError?.status === 429 || (passError?.status ?? 0) >= 500) return answer(503, { error: "Сейчас заходит очень много игроков. Подожди минутку и нажми ещё раз." });
  if (passError || signed.user?.id !== user.id) return answer(403, { error: "Пароль не подходит" });

  // Tables without a foreign key to auth.users.
  const { error: logError } = await admin.from("wallet_log").delete().eq("user_id", user.id);
  if (logError) console.error("delete-account wallet_log", logError.message);

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("delete-account", error.message);
    return answer(500, { error: "Не получилось удалить аккаунт. Попробуй позже." });
  }
  return answer(200, { ok: true });
});
