import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { getSetting } from "../settings";
import { ytDlpPath } from "./ytdlp";

/**
 * Netscape 形式 cookies.txt（"Get cookies.txt LOCALLY" 等で書き出す形式）を解析し、
 * youtube.com / ytimg.com 向けの Cookie ヘッダ文字列を作る。ファイル無ければ null。
 */
export function cookieHeader(): string | null {
  const file = getSetting("cookiesPath");
  if (!file || !fs.existsSync(file)) return null;
  const pairs: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim() || (line.startsWith("#") && !line.startsWith("#HttpOnly_"))) continue;
    const f = line.split("\t");
    if (f.length < 7) continue;
    const domain = f[0].replace(/^#HttpOnly_/, "");
    if (!/(^|\.)youtube\.com$/.test(domain) && !/(^|\.)ytimg\.com$/.test(domain)) continue;
    pairs.push(`${f[5]}=${f[6]}`);
  }
  return pairs.length ? pairs.join("; ") : null;
}

export function cookiesFilePath(): string | null {
  const file = getSetting("cookiesPath");
  return file && fs.existsSync(file) ? file : null;
}

/**
 * 設定 cookiesBrowser（例 "chrome:Profile 1"）のブラウザから yt-dlp で cookie を読み、
 * youtube.com 分だけを cookiesPath に書き出す（0600・一時ファイルは削除）。
 * ブラウザの他サイトの cookie はファイルに残さない。
 */
export async function exportCookiesFromBrowser(): Promise<{ ok: boolean; count: number; error?: string }> {
  const spec = getSetting("cookiesBrowser").trim();
  const dest = getSetting("cookiesPath");
  if (!spec) return { ok: false, count: 0, error: "設定の「cookie を読むブラウザ」が空です" };
  const bin = ytDlpPath();
  if (!bin) return { ok: false, count: 0, error: "yt-dlp が見つかりません" };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ytv-ck-"));
  const tmpFile = path.join(tmp, "all.txt");
  try {
    const env = { ...process.env };
    // systemd から起動された場合でもキーリング（Chrome の cookie 暗号鍵）に届くように
    const bus = `/run/user/${process.getuid?.() ?? 1000}/bus`;
    if (!env.DBUS_SESSION_BUS_ADDRESS && fs.existsSync(bus)) env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${bus}`;
    const stderr = await new Promise<string>((resolve, reject) => {
      const p = spawn(
        bin,
        ["--cookies-from-browser", spec, "--cookies", tmpFile, "--skip-download", "--flat-playlist", "--playlist-end", "1", "-J", ":ytrec"],
        { stdio: ["ignore", "ignore", "pipe"], env },
      );
      let err = "";
      const t = setTimeout(() => {
        p.kill();
        reject(new Error("yt-dlp timeout"));
      }, 60000);
      p.stderr.on("data", (d) => (err += d));
      p.on("error", (e) => {
        clearTimeout(t);
        reject(e);
      });
      p.on("close", () => {
        clearTimeout(t);
        resolve(err);
      });
    });
    if (!fs.existsSync(tmpFile)) {
      const why = stderr.split("\n").filter((l) => /ERROR|WARNING/.test(l)).slice(-3).join(" / ");
      return { ok: false, count: 0, error: why || "cookie を書き出せませんでした" };
    }
    const keep = fs
      .readFileSync(tmpFile, "utf8")
      .split("\n")
      .filter((l) => {
        if (!l.trim() || (l.startsWith("#") && !l.startsWith("#HttpOnly_"))) return false;
        const domain = l.split("\t")[0].replace(/^#HttpOnly_/, "");
        return /(^|\.)youtube\.com$/.test(domain);
      });
    if (!keep.some((l) => /\t(SAPISID|__Secure-3PAPISID)\t/.test(l)))
      return { ok: false, count: 0, error: "YouTube のログイン cookie が見つかりません（そのプロファイルで YouTube にログインしてください）" };
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const part = dest + ".tmp";
    fs.writeFileSync(part, "# Netscape HTTP Cookie File\n" + keep.join("\n") + "\n", { mode: 0o600 });
    fs.chmodSync(part, 0o600); // 既存 tmp が古い権限のまま resurface するのを防ぐ
    fs.renameSync(part, dest);
    fs.chmodSync(dest, 0o600);
    return { ok: true, count: keep.length };
  } catch (e) {
    return { ok: false, count: 0, error: e instanceof Error ? e.message : String(e) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
