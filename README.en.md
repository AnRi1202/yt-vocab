# yt-vocab

[日本語](README.md) · **English** · [User guide](docs/guide.en.md)

yt-vocab is a local flashcard app for English you come across in everyday life and on YouTube. Use the Japanese interface to jot down a phrase from a conversation or a book, or save a line from a video with a link back to the scene. **Adding cards by hand, browsing your cards, and reviewing them require no AI, YouTube sign-in, or Obsidian setup.**

[Get started](#get-started) · [Add your first card](#add-your-first-card) · [Review due cards](#review-due-cards) · [Optional features](#optional-features)

![Adding take turns from the study home and finding the saved card in the word list](docs/images/add.gif)

*Both demos have Japanese and English captions. The flashcard deck contains fictional sample data.* [View the word list screenshot](docs/images/words.png)

## Get started

You’ll need Node.js 24, npm, and a shell. The app has been tested on Linux. If your environment builds the native SQLite module from source, install Python 3, make, and a C++ compiler as well.

```sh
git clone https://github.com/AnRi1202/yt-vocab.git
cd yt-vocab
npm ci
npm run build
npm start
```

Copy the full URL printed in the terminal and open it in your browser. To retrieve the URL, run `./scripts/serve.sh url` from the same folder in a second terminal. **The URL ends with a session token that changes each time the server starts. Keep it out of shared messages and screenshots.** Press Ctrl+C in the terminal where you started the app to stop it.

## Add your first card

1. On the study home, type `take turns` into **英単語・表現** (English word or phrase).
2. Expand **意味・見つけた場面をメモ** to add a meaning, source, or example. You can add the meaning during the first review if you leave it blank.
3. Select **単語帳に保存** (Save to deck), then open **単語リスト** (Word list) in the top bar. The search box matches expressions, meanings, and example sentences.

## Review due cards

Select **復習を始める** (Start review) on the study home. The queue includes new cards and cards that are due. Try to recall the answer, then select **答えを見る** (Show answer) and choose **覚えていた** (Remembered) or **忘れていた** (Forgot). Your rating sets the next review time.

![Revealing the answer on a due card and recording whether it was remembered](docs/images/review.gif)

[View the review screenshot](docs/images/review.png) · [Review directions and skipping cards](docs/guide.en.md#review-cards)

## Optional features

- **Save from YouTube captions.** Open **動画** (Video) to paste a URL or search by keyword. Save words or sentences from captions and return to the original scene from a saved card.
- **Import a LINE chat.** Open **LINEの履歴を取り込む** (Import LINE history) from the study home, then check the AI-generated suggestions and pick which expressions to save.
- **Translate, summarize, and chat.** Set an OpenAI-compatible **Gateway URL** and **Model** under **設定** (Settings).
- **Sync with Obsidian.** Append cards to `english/deck.md` in a Git-managed vault.

Video playback, search, and caption retrieval require network access. Depending on the feature, AI requests send captions, questions, attachments, or messages selected for import to your configured gateway. Obsidian sync connects to the vault’s Git remote. [Settings and data handling](docs/guide.en.md#settings-and-data-handling)

## Development

Use `npm run dev` to start the development server. Run `npm run build` and `npm run lint` after making changes.

- `src/app/` contains pages and API routes, `src/components/` contains the player and capture UI, and `src/lib/` contains storage, captions, AI, and sync logic.
- The server listens on `127.0.0.1`. API requests use the session token, with an exception for channel image GET requests. Keep the server off the public internet.
- Use fictional words and conversations in bug reports. Keep database files, cookies, sign-in URLs, and raw chat history out of attachments.

[MIT License](LICENSE)
