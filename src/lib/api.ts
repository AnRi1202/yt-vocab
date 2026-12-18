/**
 * ブラウザ側の /api 呼び出し。起動 URL の #以降で渡されたセッショントークンを sessionStorage に保持し、
 * X-Session-Token ヘッダで送る（検証は src/proxy.ts）。403 は "ytv-auth" イベントで画面に知らせる。
 */
const KEY = "ytv-token";

export function captureToken() {
  const t = location.hash.slice(1);
  if (!t) return;
  sessionStorage.setItem(KEY, t);
  // Next のルーター状態（history.state）は残してハッシュだけ消す
  history.replaceState(history.state, "", location.pathname + location.search);
}

export function hasToken() {
  return !!sessionStorage.getItem(KEY);
}

export async function apiFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("X-Session-Token", sessionStorage.getItem(KEY) || "");
  const r = await fetch(input, { ...init, headers });
  if (r.status === 403) window.dispatchEvent(new Event("ytv-auth"));
  return r;
}
