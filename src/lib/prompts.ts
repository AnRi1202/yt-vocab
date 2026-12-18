import type { Msg } from "./gateway";

export function wordMessages(word: string, context?: string): Msg[] {
  return [
    { role: "system", content: "あなたは英日辞書です。簡潔に。出力はJSONのみ。" },
    {
      role: "user",
      content: `単語 "${word}" の和訳。${context ? `文脈: "${context}"` : ""}
JSON形式: {"jp":"短い和訳(意味)","note":"ニュアンス一言(不要なら空文字)"}`,
    },
  ];
}

export function sentencesMessages(lines: string[]): Msg[] {
  const numbered = lines.map((l, i) => `${i + 1}. ${l}`).join("\n");
  return [
    {
      role: "system",
      content:
        "あなたは英日翻訳者です。字幕として自然な口語の日本語にしてください。出力はJSONのみ。",
    },
    {
      role: "user",
      content: `次の番号付き英語の各行を日本語に訳しなさい。
${numbered}
JSON形式: {"jp":["1行目の訳","2行目の訳",...]}`,
    },
  ];
}

export function examplesMessages(word: string, context: string | undefined): Msg[] {
  return [
    { role: "system", content: "あなたは英語教師です。出力はJSONのみ。" },
    {
      role: "user",
      content: `"${word}" を使った自然な英語の例文を3つ作ってください。日常で使える10〜15語程度の文。${context ? `参考場面: "${context}"` : ""}
JSON形式: {"examples":["...","...","..."]}`,
    },
  ];
}

export function keywordsMessages(title: string, transcript: string): Msg[] {
  return [
    {
      role: "system",
      content:
        "あなたは上級日本の英語学習者に教える教師です。学習者が「あ、これ知らなかった」と思う語を好みます。字幕に実際に出てくる語だけを選びます。字幕にない語を推測で足しません。出力はJSONのみ。",
    },
    {
      role: "user",
      content: `${title ? `動画タイトル: ${title}\n` : ""}字幕:
${transcript}

この字幕から、上級者ですら見落としがちな英語の語・コロケーションを最大25個選んでください。
選ぶ基準（重要さ）:
- 最優先: スラング、くだけた口語表現、イディオム、句動詞（get around to, bail on, lowkey 之类）
- 次に: 教科書に出ない難しい単語（アカデミック、文学的、ニュースレベルの語）
- just / really / think など教科書の基礎語は必ず除く
- 動画の中で2回以上出る語、または主題に効いている語を優先
- 固有名詞・人名・ブランドは除く
- 意味は、くだけた語はくだけた日本語で（例: "bail" → 「ドタキャンする」）
JSON形式: {"items":[{"w":"英語の語または表現(字幕での表記)","jp":"短い日本語の意味"}]}`,
    },
  ];
}

export function wordsBatchMessages(words: string[]): Msg[] {
  const numbered = words.map((w, i) => `${i + 1}. ${w}`).join("\n");
  return [
    { role: "system", content: "あなたは英日辞書です。簡潔に。出力はJSONのみ。" },
    {
      role: "user",
      content: `次の番号付き英語の語・表現をそれぞれ短い日本語の意味に訳しなさい。
${numbered}
JSON形式: {"jp":["1番目の訳","2番目の訳",...]}`,
    },
  ];
}

export function summaryMessages(title: string, transcript: string): Msg[] {
  return [
    {
      role: "system",
      content:
        "あなたは動画の要約者です。字幕の内容だけに基づき、正確で簡潔な日本語で要約します。字幕にないことは推測で書きません。",
    },
    {
      role: "user",
      content: `${title ? `動画タイトル: ${title}\n` : ""}字幕（[mm:ss] はその行の開始時刻）:
${transcript}

次の形式だけで、日本語で出力してください（前置き不要）。
ひとこと: 動画の主題と結論を1〜2文で
要点:
- [mm:ss] 要点（字幕中の時刻を使う）
要点は動画の流れに沿って3〜7個。`,
    },
  ];
}

/** チャット履歴（LINE など）から、本人が覚えたい英語の語・表現を拾う */
export function chatVocabMessages(lines: string[]): Msg[] {
  return [
    {
      role: "system",
      content:
        "あなたは日本人の上級英語学習者を手伝う英語教師です。言語交換チャットのログから、学習者が覚えるべき英語の語・表現を拾います。ログに実際に出てくる英語だけを選び、ログにない語は足しません。出力はJSONのみ。",
    },
    {
      role: "user",
      content: `次は言語交換グループのチャットログ（各行「時刻 送信者 本文」、続きの行は同じ発言）です。日本語と英語が混ざっています。
${lines.join("\n")}

このログから、英語の語・イディオム・句動詞・スラング・定型表現を拾ってください。
- 「単語 + 日本語訳」のメモ、英語の言い換え・添削、英語の例文に出てくる表現を優先
- 添削がある場合は正しい側を使う（例: "each other day" → "every other day"）
- the / really / think など基礎語、固有名詞、人名、ドイツ語など英語以外は除く
- 日本語学習者向けの日本語の語（例: 「天職」「きびきび」）は、英語訳がログにない限り拾わない
- example はログ中の英語の文（添削後があればそちら）。無ければ空文字
- jp はログに訳があればそれを使い、無ければ短い日本語訳
JSON形式: {"items":[{"expr":"英語の語・表現(原形)","jp":"短い日本語の意味","example":"例文または空文字"}]}`,
    },
  ];
}
