import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getAllSettings, setSetting, ALLOWED_KEYS } from "@/lib/settings";
import { invalidateKnown } from "@/lib/known-words";

/** サーバー側実行に効く設定は受け取り時に形を検証する（SSRF・git -C 任意ディレクトリ対策） */
function valid(key: string, v: string): boolean {
  if (v === "") return ["gatewayUrl", "model", "vaultPath", "cookiesBrowser"].includes(key);
  if (key === "gatewayUrl") {
    try {
      return ["http:", "https:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }
  if (key === "vaultPath") return path.isAbsolute(v) && fs.existsSync(path.join(v, ".git"));
  return true;
}

export async function GET() {
  return NextResponse.json({ settings: getAllSettings() });
}

export async function PUT(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  for (const k of ALLOWED_KEYS) {
    if (typeof b[k] === "string" && valid(k, String(b[k]).trim()))
      setSetting(k, String(b[k]).trim());
  }
  invalidateKnown();
  return NextResponse.json({ settings: getAllSettings() });
}
