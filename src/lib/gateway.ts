import { getSetting } from "./settings";

// gateway の負荷を抑えるため、同時実行数は 2 に抑える
// low = 要約の先読み。ユーザー操作（high）が来たら先に通す
type Priority = "high" | "low";
let active = 0;
const queue: { res: () => void; prio: Priority }[] = [];
async function acquire(prio: Priority = "high") {
  if (active < 2) {
    active++;
    return;
  }
  await new Promise<void>((res) => {
    const item = { res, prio };
    const i = prio === "high" ? queue.findIndex((q) => q.prio === "low") : -1;
    if (i === -1) queue.push(item);
    else queue.splice(i, 0, item);
  });
  active++;
}
function release() {
  active--;
  const next = queue.shift();
  if (next) next.res();
}

function extractJSON(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const s = t.indexOf("{");
  const a = t.indexOf("[");
  if (s !== -1 && (a === -1 || s < a)) t = t.slice(s, t.lastIndexOf("}") + 1);
  else if (a !== -1) t = t.slice(a, t.lastIndexOf("]") + 1);
  return JSON.parse(t);
}

export interface Msg {
  role: string;
  content: string;
}

function gatewayConfig() {
  const base = getSetting("gatewayUrl");
  const model = getSetting("model");
  if (!base || !model) throw new Error("設定で Gateway URL と Model を指定してください");
  return { url: base.replace(/\/$/, "") + "/v1/chat/completions", model };
}

export async function chatJSON<T>(
  messages: Msg[],
  opts?: { maxTokens?: number; timeoutMs?: number },
): Promise<T> {
  const { url, model } = gatewayConfig();
  let msgs = messages;
  let lastErr: unknown = new Error("gateway: 不明なエラー");
  for (let attempt = 0; attempt < 3; attempt++) {
    await acquire();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: msgs,
          temperature: 0.3,
          max_tokens: opts?.maxTokens ?? 1200,
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(opts?.timeoutMs ?? 45000),
      });
      if (!res.ok)
        throw new Error(`gateway ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = await res.json();
      const content: string = data.choices?.[0]?.message?.content ?? "";
      try {
        return extractJSON(content) as T;
      } catch {
        msgs = [...msgs, { role: "user", content: "Return ONLY valid JSON, no prose." }];
        lastErr = new Error("gateway がJSON以外を返した: " + content.slice(0, 120));
      }
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    } finally {
      release();
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** ストリーミングで本文を生成し、差分ごとに onDelta を呼ぶ。全文を返す */
export async function chatStream(
  messages: Msg[],
  onDelta: (d: string) => void,
  opts?: { priority?: Priority; maxTokens?: number },
): Promise<string> {
  const { url, model } = gatewayConfig();
  await acquire(opts?.priority ?? "high");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: opts?.maxTokens ?? 1500,
        stream: true,
      }),
      signal: AbortSignal.timeout(180000),
    });
    if (!res.ok || !res.body)
      throw new Error(`gateway ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let full = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const d: string = JSON.parse(payload).choices?.[0]?.delta?.content ?? "";
          if (d) {
            full += d;
            onDelta(d);
          }
        } catch {
          // 途中行は無視
        }
      }
    }
    return full;
  } finally {
    release();
  }
}
