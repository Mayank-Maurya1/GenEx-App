// Email-OTP login + per-user cloud sync (Supabase). Local-first: the app keeps
// working offline and syncs when a connection is available.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

let client = null;
try {
  if (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase) {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (err) {
  console.error("Supabase init failed", err);
}
export const authEnabled = !!client;

const LAST_USER_KEY = "genex_last_user";

function cacheUser(u) {
  try { localStorage.setItem(LAST_USER_KEY, JSON.stringify(u)); } catch {}
}
function cachedUser() {
  try { return JSON.parse(localStorage.getItem(LAST_USER_KEY) || "null"); } catch { return null; }
}

export async function getUser() {
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    const u = data?.session?.user;
    if (u) {
      const user = { id: u.id, email: u.email };
      cacheUser(user);
      return user;
    }
  } catch {}
  // Offline with an expired token: keep the person inside the app with their local data.
  if (!navigator.onLine) return cachedUser();
  return null;
}

export async function sendOtp(email) {
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  return error;
}

export async function verifyOtp(email, token) {
  const { data, error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data?.user) return { error: error || new Error("Verification failed") };
  const user = { id: data.user.id, email: data.user.email };
  cacheUser(user);
  return { user };
}

export async function signOutUser() {
  try { await client.auth.signOut(); } catch {}
  try { localStorage.removeItem(LAST_USER_KEY); } catch {}
}

export async function deleteMyAccount() {
  const { error } = await client.rpc("delete_my_account");
  if (error) throw error;
  await signOutUser();
}

export async function pullCloud(userId) {
  const { data, error } = await client
    .from("user_data")
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// ---- push (debounced) ----
const listeners = [];
export function onSyncStatus(fn) { listeners.push(fn); }
function emit(status) { listeners.forEach((fn) => fn(status)); }

let pending = null;
let timer = null;

function snapshot(state) {
  // The personal AI API key never leaves the device.
  const { apiKey, ...rest } = state;
  return JSON.stringify(rest);
}

export function scheduleCloudPush(userId, state) {
  pending = { userId, json: snapshot(state) };
  clearTimeout(timer);
  timer = setTimeout(flushCloud, 1500);
}

export async function flushCloud() {
  clearTimeout(timer);
  if (!pending || !client) return true;
  if (!navigator.onLine) { emit("offline"); return false; }
  const { userId, json } = pending;
  pending = null;
  emit("saving");
  const { error } = await client.from("user_data").upsert({
    user_id: userId,
    data: JSON.parse(json),
    updated_at: new Date().toISOString(),
  });
  if (error) {
    pending = pending || { userId, json };
    emit("error");
    timer = setTimeout(flushCloud, 15000);
    return false;
  }
  emit("synced");
  return true;
}

window.addEventListener("online", () => { if (pending) flushCloud(); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && pending) flushCloud();
});
