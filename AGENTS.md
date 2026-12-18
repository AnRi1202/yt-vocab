# yt-vocab

- セットアップとオプションの設定は README.md、ソースの利用条件は LICENSE を参照する。
- Next.js の変更前にインストール済みの `node_modules/next/dist/docs/` で該当するガイドを読む。
- `src/lib/deck.ts` は追記専用。規定外の frontmatter を拒否し、既存行と復習日程を保持する。同期は `english/deck.md` だけをステージし、コミットする。
- `scripts/serve.sh` のループバック限定、`src/proxy.ts` の Host、Origin、セッショントークン検査を維持する。ブラウザからの API 呼び出しには `src/lib/api.ts` を使う。
- 既定の AI 接続先と Vault は未設定にする。テストには空の DB と架空のデータを使用する。実際の Cookie、トークン、履歴、DB、エクスポート、個人の接続設定はコミットしない。
- 変更後は `npm run build` と `npm run lint` を実行する。起動確認は別ポート、専用の XDG_RUNTIME_DIR で行う。
