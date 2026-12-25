import { url, key } from "./notice-config.js";

export const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && key.startsWith("sb_publishable_");

export async function request(path, data, token) {
  if (!configured) throw new Error("Missing settings");
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(url + path, {
    method: "POST", headers, body: JSON.stringify(data),
    cache: "no-store", credentials: "omit", redirect: "error",
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Object.assign(new Error("Request failed"), { status: response.status });
  const result = await response.text();
  return result ? JSON.parse(result) : null;
}

export function watchNotice(show, onError) {
  let expiry, loading = false, pending = false;
  async function refresh() {
    if (loading) { pending = true; return; }
    loading = true;
    const started = performance.now();
    try {
      const [notice] = await request("/rest/v1/rpc/tindog_banner", {});
      const left = Number(notice?.remaining_ms) - (performance.now() - started);
      clearTimeout(expiry);
      if (left > 0) {
        show(notice);
        expiry = setTimeout(() => show(null), left);
      } else show(null);
    } catch {
      // Keep the existing expiry timer even during an outage.
      onError?.();
    } finally {
      loading = false;
      if (pending) { pending = false; refresh(); }
    }
  }
  if (configured) {
    refresh();
    setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  }
  return refresh;
}

export async function photoURL(id, token) {
  const data = await request("/rest/v1/rpc/tindog_photo", { notice_id: id }, token);
  return data ? "data:image/jpeg;base64," + data.replace(/\s/g, "") : null;
}

const banner = document.querySelector("#announcement");
if (banner) {
  const photo = document.querySelector("#notice-photo");
  let currentId;
  watchNotice(async notice => {
    if (notice && currentId === notice.id) return;
    currentId = notice?.id;
    banner.hidden = !notice;
    document.querySelector("#notice-text").textContent = notice?.message || "";
    photo.hidden = true;
    photo.removeAttribute("src");
    if (!notice?.has_photo) return;
    try {
      const src = await photoURL(notice.id);
      if (src && currentId === notice.id) {
        photo.src = src;
        photo.hidden = false;
      }
    } catch {
      if (currentId === notice.id) currentId = undefined;
    }
  });
}
