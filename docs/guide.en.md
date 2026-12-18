# yt-vocab user guide

[日本語](guide.md) · **English** · [README](../README.en.md)

## Save an expression

Select **学習** (Study) in the top bar and type an expression into **英単語・表現** (English word or phrase). For example, enter `take turns`, expand **意味・見つけた場面をメモ** (Add meaning and context), then enter `交代でする` under **意味** (Meaning), `会話` under **出どころ** (Source), and `We take turns making coffee.` under **見かけた文・例文** (Original or example sentence). Select **単語帳に保存** (Save to deck). All you need to save a card is the expression.

In **単語リスト** (Word list), search by expression, meaning, or part of a sentence. Filter by source or sort by newest or by difficulty. Select **復習** or **▶** on a row to open the card details. On a video card, **↗** opens YouTube at the saved timestamp. [Word list screenshot](images/words.png)

## Review cards

1. Select **復習を始める** (Start review) on the study home or **復習** (Review) in the top bar. Use the word list to look up any saved card, and use the review queue to rate a due card and schedule its next review.
2. Under **出題方向** (Prompt direction), choose **英語 → 意味** (English → meaning) or **意味 → 英語** (Meaning → English). In the second mode, you can type your answer and compare it after revealing the card. You rate your own answer.
3. Select **答えを見る** (Show answer), then **覚えていた** (Remembered) or **忘れていた** (Forgot). If a card has no meaning, the prompt shows the English expression. Select **意味をメモする** (Add a meaning) and fill it in before rating the card.
4. Select **スキップ** (Skip) to move on without changing the card’s next review time. Each set contains up to 10 cards. Select **復習待ちを確認** (Check for due cards) to continue.

Choosing **覚えていた** increases the interval up to 60 days. Choosing **忘れていた** makes the card due again in 10 minutes. [Review screenshot](images/review.png)

## Save from YouTube captions

1. Open **動画** (Video), enter a YouTube URL or video ID, and select **開く** (Open). You can also search by keyword.
2. Select a caption line to jump to that scene. Use **★** on the right of the line to save the whole sentence.
3. With an AI gateway configured, select a word in the captions to see its translation, then select **★ お気に入り** (Favorite) to save it. Enable **複数選択** (Multi-select) to save several words at once or select **1つの表現として保存** (Save as one expression) to make a phrase card.

Video search, playback, and caption retrieval use the network. The app tries `yt-dlp` on your PATH or in `~/.local/bin/` first for captions. It may fetch supporting components from GitHub at runtime. Captions are unavailable for some videos.

## Import a LINE chat

1. Select **LINEの履歴を取り込む** (Import LINE history) on the study home to open **単語の取り込み** (Import words). You can also type expressions directly on this page.
2. To extract several expressions at once, choose **トーク履歴を送信** (Send chat history) in LINE and load the resulting text file, or paste the text into the box. Selecting **新しい発言を解析** (Analyze new messages) sends the messages selected for analysis to your configured AI gateway and skips messages you already imported. Use only excerpts you can share.
3. Check the entries you want to save. Review and edit the expressions, translations, and examples as needed, then select **選んだ … 語を保存** (Save selected words).

## Settings and data handling

### AI gateway

Under **設定** (Settings), enter a trusted OpenAI-compatible **Gateway URL** and **Model**, then select **保存** (Save). The app appends `/v1/chat/completions` to the base URL. It expects a gateway that accepts requests without an API key.

When a gateway is configured, opening a video can send its title and captions to generate a summary, extract key words, or translate captions when the video has no Japanese track. The video chat sends your question and the current video’s captions when available. It also sends recent entries and meanings if you include the deck, or text from a file if you attach one. Prefetching summaries by sending the titles and captions of the top 12 recommended videos is off by default.

### YouTube recommendations and cookies

To see your account’s recommendations on the home screen within **動画** (Video), open **設定** (Settings) and set **cookie を読むブラウザ** (Browser to read cookies from) to a browser where you are signed in to YouTube, using `yt-dlp` syntax. Save the setting, then select **ブラウザからログイン情報を読み込む** (Read sign-in information from browser). This writes YouTube cookies to `~/.config/yt-vocab/cookies.txt` by default. The app may refresh the cookies automatically if it detects that you are signed out. It fetches channel images anonymously. The helper script `public/ytsubs.py` also uses browser cookies when run.

### Words suggested from captions

To use a word frequency list, create `data/freq/en_50k.txt` with one lowercase English word per line, in descending frequency order. You can put a count after the word, separated by a space. The repository ships without a frequency list. You can use a linked deck or the **既知語の上書き** (Known-word overrides) section in Settings without a list. Choose `known` to hide a word from suggestions or `unknown` to make it eligible.

### Sync with Obsidian

1. Set up a dedicated private Git repository for your vault. Sync connects to its `origin/main`. Check the destination and any commits waiting to be pushed.
2. Create `english/deck.md` in the vault, add these three lines at the top, and commit the file.

   ```yaml
   ---
   tags: [english, flashcards]
   ---
   ```

3. In **設定** (Settings), enter the absolute path to the vault in **Vault パス** (Vault path) and save. Select **今すぐ同期** (Sync now).

Sync runs `pull` first. When it has new cards to append to `english/deck.md`, it commits only that file, pulls again, and pushes. Cards use the format `expression:::meaning / example`. Existing review schedule comments are preserved.

### Local storage and exports

The app stores cards, review progress, settings, and cached captions and summaries in `data/yt-vocab.db`. Under **バックアップ** (Backup) in Settings, you can export saved cards, known-word overrides, and saved settings as JSON. The export can include configured file paths and the AI gateway address. Keep your database, cookies, exports, and sign-in URL private.

## Troubleshooting

- **Cards fail to load after startup.** Reopen the full URL from the terminal, including the token at the end. Run `./scripts/serve.sh url` to retrieve the URL for the running server.
- **A saved card seems to be missing.** In **単語リスト** (Word list), clear the search and filters and sort by newest. The review queue shows new and due cards.
- **Captions are missing.** Check for English captions on YouTube and try another video with English captions. Use **字幕更新** (Refresh captions) when the button is available.
- **An AI feature fails.** Check the **Gateway URL** and **Model**, and make sure the gateway responds to OpenAI-compatible chat requests.
- **Vault sync fails.** Check the absolute path, the first three lines of `english/deck.md`, `git status`, and `origin/main`. The **Vault 同期** (Vault sync) section shows which step failed.

Use fictional examples in issue reports and keep credentials and personal data out of them. [MIT License](../LICENSE)
