import { spawn } from "child_process";
import { appendCards, type Card } from "./deck";

function git(
  vaultPath: string,
  args: string[],
  timeoutMs = 30000,
): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn("git", ["-C", vaultPath, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("error", (e) => {
      clearTimeout(t);
      resolve({ code: -1, out: String(e) });
    });
    p.on("close", (code) => {
      clearTimeout(t);
      resolve({ code: code ?? -1, out: out.trim() });
    });
  });
}

export interface SyncResult {
  added: number;
  skipped: number;
  ok: boolean;
  log: string[];
}

/**
 * 同期手順（Obsidian Git がツリーを常時 dirty にする前提）:
 * pull --rebase --autostash → deck.md 追記 → english/deck.md のみ staging →
 * commit → 再pull → push（1回リトライ）。コンフリクト時は rebase --abort して可視化。
 */
export async function syncVault(vaultPath: string, cards: Card[]): Promise<SyncResult> {
  const log: string[] = [];
  const push = (s: string) => log.push(s);
  try {
    let r = await git(vaultPath, ["pull", "--rebase", "--autostash", "origin", "main"]);
    push(`pull: ${r.code === 0 ? "ok" : "FAIL " + r.out.slice(0, 300)}`);
    if (r.code !== 0) {
      await git(vaultPath, ["rebase", "--abort"]);
      throw new Error("pull 失敗（rebase abort 済み）。git status を確認してください");
    }

    const { added, skipped } = appendCards(vaultPath, cards);
    push(`deck: +${added} / skip ${skipped}`);
    if (added === 0) return { added, skipped, ok: true, log };

    r = await git(vaultPath, ["add", "english/deck.md"]);
    if (r.code !== 0) throw new Error("git add 失敗: " + r.out.slice(0, 200));
    r = await git(vaultPath, ["commit", "--only", "-m", `yt-vocab: add ${added} cards`, "--", "english/deck.md"]);
    push(`commit: ${r.code === 0 ? "ok" : r.out.slice(0, 200)}`);
    if (r.code !== 0) throw new Error("commit 失敗: " + r.out.slice(0, 300));

    r = await git(vaultPath, ["pull", "--rebase", "--autostash", "origin", "main"]);
    if (r.code !== 0) {
      await git(vaultPath, ["rebase", "--abort"]);
      throw new Error("push前pull失敗（rebase abort 済み）: " + r.out.slice(0, 300));
    }
    r = await git(vaultPath, ["push", "origin", "main"]);
    if (r.code !== 0) r = await git(vaultPath, ["push", "origin", "main"]);
    push(`push: ${r.code === 0 ? "ok" : "FAIL " + r.out.slice(0, 300)}`);
    if (r.code !== 0) throw new Error("push 失敗。手動で git push してください");
    return { added, skipped, ok: true, log };
  } catch (err) {
    push("ERROR: " + (err instanceof Error ? err.message : String(err)));
    return { added: 0, skipped: 0, ok: false, log };
  }
}
