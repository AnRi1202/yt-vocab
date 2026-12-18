import fs from "fs";
import path from "path";
import { db } from "./db";
import { getSetting } from "./settings";

let cache: { set: Set<string>; key: string } | null = null;

export function invalidateKnown() {
  cache = null;
}

function loadFreq(n: number): Set<string> {
  const set = new Set<string>();
  const file = path.join(process.cwd(), "data", "freq", "en_50k.txt");
  if (!fs.existsSync(file)) return set;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (set.size >= n) break;
    const w = line.split(" ")[0];
    if (/^[a-z']+$/.test(w)) set.add(w);
  }
  return set;
}

let rankCache: Map<string, number> | null = null;

/** 頻出リスト全体での順位（1 が最頻出）。キーワードの重要度スコアリング用 */
export function freqRanks(): Map<string, number> {
  if (rankCache) return rankCache;
  const m = new Map<string, number>();
  const file = path.join(process.cwd(), "data", "freq", "en_50k.txt");
  if (fs.existsSync(file)) {
    let i = 0;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const w = line.split(" ")[0];
      if (/^[a-z']+$/.test(w) && !m.has(w)) m.set(w, ++i);
    }
  }
  rankCache = m;
  return m;
}

/** 既知語 = 頻出上位N ∪ deck.md前面 ∪ overrides(known) − overrides(unknown) */
export function knownSet(): Set<string> {
  const key = getSetting("freqThreshold") + "|" + getSetting("vaultPath");
  if (cache && cache.key === key) return cache.set;
  const set = loadFreq(Number(getSetting("freqThreshold")) || 5000);
  const vault = getSetting("vaultPath");
  if (vault) try {
    const deck = fs.readFileSync(
      path.join(vault, "english", "deck.md"),
      "utf8",
    );
    for (const line of deck.split("\n")) {
      if (line.includes(":::")) set.add(line.split(":::")[0].trim().toLowerCase());
    }
  } catch {
    // vault が読めなくても頻出語のみで動く
  }
  for (const r of db().prepare("select word,mode from knownOverrides").all() as {
    word: string;
    mode: string;
  }[]) {
    if (r.mode === "known") set.add(r.word);
    else set.delete(r.word);
  }
  cache = { set, key };
  return set;
}
