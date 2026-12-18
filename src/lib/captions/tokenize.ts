const segmenter = new Intl.Segmenter("en", { granularity: "word" });

export interface Token {
  w: string;
  s: number;
  e: number;
}

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const { segment, index, isWordLike } of segmenter.segment(text)) {
    if (isWordLike) out.push({ w: segment, s: index, e: index + segment.length });
  }
  return out;
}
