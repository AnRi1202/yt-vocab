"use client";

import { useEffect, useState } from "react";
import { captureToken, hasToken } from "@/lib/api";

// ハイドレーション前・最初の画面遷移前に URL の #token を取り込む
if (typeof window !== "undefined") captureToken();

/** トークンが無い／古い（サーバー再起動後）ときだけ帯を出す */
export function SessionToken() {
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    const check = () => setDenied(!hasToken());
    const onHash = () => {
      captureToken();
      check();
    };
    const onDenied = () => setDenied(true);
    check();
    // ハイドレーション時に Next のルーターが #token 付き URL を書き戻すので、その後にもう一度消す
    const strip = setTimeout(captureToken, 0);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("ytv-auth", onDenied);
    return () => {
      clearTimeout(strip);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("ytv-auth", onDenied);
    };
  }, []);
  if (!denied) return null;
  return (
    <div className="border-b border-red-900 bg-red-950 px-4 py-2 text-sm text-red-200">
      セッショントークンが無いか古くなっています。起動したフォルダで <code>./scripts/serve.sh url</code>{" "}
      が表示する URL を開き直してください。
    </div>
  );
}
