import fs from "fs";
import path from "path";

const HEADER = "---\ntags: [english, flashcards]\n---";

export interface Card {
  word: string;
  meaning: string;
  example: string;
}

export function deckPath(vaultPath: string): string {
  return path.join(vaultPath, "english", "deck.md");
}

/** 既存カードの前面（大文字小文字無視）Set */
export function existingFronts(file: string): Set<string> {
  const out = new Set<string>();
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (line.includes(":::")) out.add(line.split(":::")[0].trim().toLowerCase());
  }
  return out;
}

function sanitize(s: string): string {
  return s
    .replace(/<!--/g, "")
    .replace(/-->/g, "")
    .replace(/:::/g, "・")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildLine(c: Card): string {
  return `${sanitize(c.word)}:::${sanitize(c.meaning)} / ${sanitize(c.example)}`;
}

/**
 * deck.md への追記専用ライター（最重要不変条件）:
 * - 先頭が規約 frontmatter でなければ拒否
 * - 既存行は一切書き換えない → 行末の <!--SR:...--> は構造的に不変
 * - 前面の大文字小文字無視で重複 skip
 * - 追記は appendFileSync 1発（read→rename だと Obsidian の同時書き込みを上書きしてしまう）
 */
export function appendCards(
  vaultPath: string,
  cards: Card[],
): { added: number; skipped: number } {
  const file = deckPath(vaultPath);
  const text = fs.readFileSync(file, "utf8");
  if (!text.startsWith(HEADER))
    throw new Error(
      `deck.md の先頭が規約 frontmatter と異なります。手で確認してください: ${file}`,
    );
  const existing = existingFronts(file);
  const newLines: string[] = [];
  let skipped = 0;
  for (const c of cards) {
    const front = sanitize(c.word).toLowerCase();
    if (!front || existing.has(front)) {
      skipped++;
      continue;
    }
    existing.add(front);
    newLines.push(buildLine(c));
  }
  if (newLines.length)
    fs.appendFileSync(file, (text.endsWith("\n") ? "" : "\n") + newLines.join("\n") + "\n", "utf8");
  return { added: newLines.length, skipped };
}
