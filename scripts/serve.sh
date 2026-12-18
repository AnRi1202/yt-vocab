#!/bin/sh
# 起動ごとにセッショントークンを作り、トークン付き URL を 0600 のファイルに保存して Next を 127.0.0.1 で起動する。
#   serve.sh start|dev   本番 / 開発サーバー（端末から起動したときだけ URL を表示。サービスのログには出さない）
#   serve.sh url         起動中サーバーの URL を表示
# Mac 側など別ポートで転送して開く場合は YT_VOCAB_PUBLIC_PORTS="3010" のように許可ポートを足す。
set -eu
cd "$(dirname "$0")/.."
runtime="${XDG_RUNTIME_DIR:-$HOME/.cache}"
runtime="$runtime/yt-vocab"
mode="${1:-start}"
case "$mode" in
  url) cat "$runtime/url"; exit 0 ;;
  start|dev) ;;
  *) echo '使い方: scripts/serve.sh start|dev|url' >&2; exit 2 ;;
esac
umask 077
mkdir -p "$runtime"
chmod 700 "$runtime"
port="${PORT:-3000}"
YT_VOCAB_TOKEN=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))')
YT_VOCAB_PORTS="$port ${YT_VOCAB_PUBLIC_PORTS:-}"
export YT_VOCAB_TOKEN YT_VOCAB_PORTS
printf 'http://127.0.0.1:%s/#%s\n' "$port" "$YT_VOCAB_TOKEN" > "$runtime/url.tmp"
mv "$runtime/url.tmp" "$runtime/url"
if [ -t 1 ]; then printf 'yt-vocab: %s\n' "$(cat "$runtime/url")"; fi
exec node_modules/.bin/next "$mode" --hostname 127.0.0.1 --port "$port"
