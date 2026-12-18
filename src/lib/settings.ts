import os from "os";
import path from "path";
import { db } from "./db";

export const DEFAULTS: Record<string, string> = {
  vaultPath: "",
  freqThreshold: "5000",
  loopPre: "3",
  loopPost: "5",
  gatewayUrl: "",
  model: "",
  cookiesPath: path.join(os.homedir(), ".config", "yt-vocab", "cookies.txt"),
  // ホーム（おすすめ）用ログイン cookie を読むブラウザ（yt-dlp --cookies-from-browser 形式）
  cookiesBrowser: "",
  // 1 = 一度手動で読み込んだ後、ログアウト状態になったら自動で読み直す
  cookiesAuto: "0",
  prefetchSummaries: "0",
};

export const ALLOWED_KEYS = Object.keys(DEFAULTS);

export function getSetting(key: string): string {
  const row = db()
    .prepare("select value from settings where key=?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? DEFAULTS[key] ?? "";
}

export function getAllSettings(): Record<string, string> {
  const out: Record<string, string> = { ...DEFAULTS };
  for (const r of db().prepare("select key,value from settings").all() as {
    key: string;
    value: string;
  }[]) {
    out[r.key] = r.value;
  }
  return out;
}

export function setSetting(key: string, value: string) {
  if (!ALLOWED_KEYS.includes(key)) return;
  db()
    .prepare(
      "insert into settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value",
    )
    .run(key, value);
}
