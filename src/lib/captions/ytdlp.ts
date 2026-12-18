import { spawn, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { parseJson3, parseVtt, type Segment } from "./normalize";
import { cookiesFilePath } from "./cookies";

export interface LangData {
  source: string;
  segments: Segment[];
}

// 字幕取得ごとに spawnSync すると（yt-dlp がハングすると）イベントループが最大10秒固まるので結果を固定する
let cachedPath: string | null | undefined;

export function ytDlpPath(): string | null {
  if (cachedPath !== undefined) return cachedPath;
  cachedPath = null;
  for (const cand of ["yt-dlp", path.join(os.homedir(), ".local", "bin", "yt-dlp")]) {
    try {
      const r = spawnSync(cand, ["--version"], { timeout: 10000 });
      if (r.status === 0) cachedPath = cand;
    } catch {
      // ignore
    }
    if (cachedPath) break;
  }
  return cachedPath;
}

export function ytDlpAvailable(): boolean {
  return ytDlpPath() !== null;
}

function run(bin: string, args: string[], timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    const t = setTimeout(() => {
      p.kill();
      reject(new Error("yt-dlp timeout"));
    }, timeoutMs);
    p.stderr.on("data", () => {});
    p.on("error", (e) => {
      clearTimeout(t);
      reject(e);
    });
    // 一部のトラックの 429 等で exit!=0 になっても、ファイルが出ていれば成功とする
    p.on("close", (code) => {
      clearTimeout(t);
      resolve(code ?? -1);
    });
  });
}

/** 言語コードの優先度: 完全一致 "en"/"ja" > "en-*" > "en-orig"(auto) */
function langPriority(lang: string, base: string): number {
  if (lang === base) return 0;
  if (lang.endsWith("-orig")) return 2;
  if (lang.startsWith(base)) return 1;
  return 99;
}

export async function fetchWithYtdlp(
  videoId: string,
): Promise<Partial<Record<"en" | "ja", LangData>>> {
  const bin = ytDlpPath();
  if (!bin) throw new Error("yt-dlp が見つかりません");
  // bot check 回避: ログイン済みブラウザの cookies.txt（設定の cookiesPath）
  const cookies = cookiesFilePath();
  if (cookies) {
    const out = await runYtdlp(bin, videoId, ["--cookies", cookies]).catch(() => null);
    if (out?.en || out?.ja) return out;
    // cookie 付きだけ "The page needs to be reloaded." で全滅することがある（YouTube 側の変更時）ので、無しでもう一度
  }
  return runYtdlp(bin, videoId, []);
}

async function runYtdlp(
  bin: string,
  videoId: string,
  cookieArgs: string[],
): Promise<Partial<Record<"en" | "ja", LangData>>> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ytv-"));
  try {
    const args = [
      "--skip-download",
      "--write-subs",
      "--write-auto-subs",
      "--sub-format",
      "json3",
      "--sub-langs",
      "en,en-orig,en-US,en-GB,ja,ja-orig,ja-JP",
      ...cookieArgs,
      "--js-runtimes",
      `node:${process.execPath}`,
      "--remote-components",
      "ejs:github",
      "-o",
      path.join(tmp, "%(id)s.%(ext)s"),
      `https://www.youtube.com/watch?v=${videoId}`,
    ];
    await run(bin, args, 90000);
    const best: Record<string, { prio: number; data: LangData }> = {};
    for (const f of fs.readdirSync(tmp)) {
      const m = f.match(/^[\w-]+\.(.+?)\.(json3|vtt)$/);
      if (!m) continue;
      const lang = m[1];
      const ext = m[2];
      let base: "en" | "ja" | null = null;
      let prio = 99;
      if (lang === "en" || lang.startsWith("en")) {
        base = "en";
        prio = langPriority(lang, "en");
      } else if (lang === "ja" || lang.startsWith("ja")) {
        base = "ja";
        prio = langPriority(lang, "ja");
      }
      if (!base || prio >= 99) continue;
      const raw = fs.readFileSync(path.join(tmp, f), "utf8");
      let segments: Segment[];
      try {
        segments = ext === "json3" ? parseJson3(JSON.parse(raw)) : parseVtt(raw);
      } catch {
        continue;
      }
      if (!segments.length) continue;
      if (!best[base] || prio < best[base].prio)
        best[base] = { prio, data: { source: "ytdlp:" + lang, segments } };
    }
    const out: Partial<Record<"en" | "ja", LangData>> = {};
    if (best.en) out.en = best.en.data;
    if (best.ja) out.ja = best.ja.data;
    return out;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
