#!/usr/bin/env python3
"""ytsubs — Mac 側で字幕を取ってきて yt-vocab に取り込むヘルパー.

使い方:
    brew install yt-dlp   # 初回のみ
    export YTVOCAB="$(./scripts/serve.sh url)"   # プロジェクトのルートで実行
    python3 public/ytsubs.py <videoId または YouTube URL> [--browser chrome]

Mac のブラウザログイン情報（cookies-from-browser）を使うので、
サーバー IP に対する YouTube の bot 判定の影響を受けにくい。
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

APP, _, TOKEN = os.environ.get("YTVOCAB", "").partition("/#")
APP = APP.rstrip("/") or "http://127.0.0.1:3000"


def main() -> int:
    args = [a for a in sys.argv[1:]]
    browser = "chrome"
    if "--browser" in args:
        i = args.index("--browser")
        browser = args[i + 1]
        del args[i : i + 2]
    if not args:
        print(__doc__)
        return 1
    if not TOKEN:
        print("YTVOCAB にトークン付き URL（scripts/serve.sh url の出力）を設定してください")
        return 1
    m = re.search(r"[\w-]{11}", args[0])
    if not m:
        print("videoId が見つかりません")
        return 1
    vid = m.group(0)

    tmp = tempfile.mkdtemp(prefix="ytsubs-")
    r = subprocess.run(
        [
            "yt-dlp",
            "--cookies-from-browser",
            browser,
            "--skip-download",
            "--write-subs",
            "--write-auto-subs",
            "--sub-format",
            "json3",
            "--sub-langs",
            "en,en-orig,en-US,en-GB,ja,ja-orig,ja-JP",
            "-o",
            os.path.join(tmp, "%(id)s.%(ext)s"),
            f"https://www.youtube.com/watch?v={vid}",
        ],
        capture_output=True,
        text=True,
    )
    files = glob.glob(os.path.join(tmp, f"{vid}.*"))
    if not files:
        print("字幕がダウンロードできませんでした:")
        print((r.stderr or r.stdout)[-500:])
        return 2

    ok = 0
    for f in files:
        base = os.path.basename(f)  # <vid>.<lang>.<ext>
        parts = base.split(".")
        lang_part, ext = parts[-2], parts[-1]
        lang = "ja" if lang_part.startswith("ja") else "en" if lang_part.startswith("en") else None
        if not lang:
            continue
        with open(f, encoding="utf-8") as fh:
            raw = fh.read()
        body = json.dumps({"videoId": vid, "lang": lang, "format": "json3" if ext == "json3" else "vtt", "raw": raw}).encode()
        req = urllib.request.Request(
            f"{APP}/api/transcript/import", data=body, headers={"Content-Type": "application/json", "X-Session-Token": TOKEN}
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                j = json.load(res)
            print(f"  {lang} ({lang_part}): {j.get('count', 0)} 行 取り込み")
            ok += 1
        except Exception as e:  # noqa: BLE001
            print(f"  {lang} ({lang_part}): 送信失敗 {e}")
    print("done" if ok else "失敗: サーバーに送信できませんでした")
    return 0 if ok else 3


if __name__ == "__main__":
    sys.exit(main())
