"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import YouTubePlayer, { type PlayerHandle } from "@/components/YouTubePlayer";
import Transcript from "@/components/Transcript";
import ChipBar from "@/components/ChipBar";
import WordPopup from "@/components/WordPopup";
import WordFlash from "@/components/WordFlash";
import type { KeywordItem } from "@/lib/keywords";
import HomeFeed from "@/components/HomeFeed";
import SummaryPanel from "@/components/SummaryPanel";
import ChatPanel from "@/components/ChatPanel";
import NextUp from "@/components/NextUp";
import { alignByOverlap, type Segment } from "@/lib/captions/normalize";

interface LangData {
  source: string;
  segments: Segment[];
}

function parseVideoId(url: string): string | null {
  const m = url.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const YT_URL_RE = /^https:\/\/([a-z0-9-]+\.)*youtube\.com\//;
const isBrowse = (q: string) => YT_URL_RE.test(q);

interface VRes {
  id: string;
  title: string;
  channel: string;
  channelUrl?: string;
  channelId?: string;
  duration: number | null;
  views?: number | null;
}
interface PRes {
  id: string;
  title: string;
  channel: string;
  videoCount: number | null;
  url: string;
  thumb: string;
}
interface VInfo {
  channel?: string;
  description?: string;
  views?: number | null;
  uploadDate?: string;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [videoId, setVideoId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [resume, setResume] = useState<{ url: string; title?: string; t: number } | null>(null);
  const [en, setEn] = useState<LangData | null>(null);
  const [jaLines, setJaLines] = useState<(string | null)[]>([]);
  const [knownMap, setKnownMap] = useState<Record<string, boolean>>({});
  const [time, setTime] = useState(0);
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState("");
  const [popup, setPopup] = useState<{ word: string; seg: Segment } | null>(null);
  const [kw, setKw] = useState<KeywordItem[] | null>(null);
  const [flash, setFlash] = useState<KeywordItem | null>(null);
  const [flashOn, setFlashOn] = useState(() =>
    typeof window === "undefined" ? true : localStorage.getItem("ytv-flash") !== "0",
  );
  const shownRef = useRef<Set<string>>(new Set());
  const lastFlashAtRef = useRef(0);
  // プレーヤー列の幅（%）。狭すぎると字幕列が詰まるので 25〜60%
  const [pw, setPw] = useState(() => {
    const v = Number(typeof window === "undefined" ? "" : localStorage.getItem("ytv-pw"));
    return v >= 25 && v <= 60 ? v : 42;
  });
  // AIチャット列の幅（rem）。字幕列が残りを取る
  const [cw, setCw] = useState(() => {
    const v = Number(typeof window === "undefined" ? "" : localStorage.getItem("ytv-cw"));
    return v >= 14 && v <= 36 ? v : 20;
  });
  // 英語の先生列は閉じると細い帯だけ残す
  const [chatOpen, setChatOpen] = useState(() => {
    try {
      return typeof window === "undefined" ? true : localStorage.getItem("ytv-chat-open") !== "0";
    } catch {
      return true;
    }
  });
  function toggleChat() {
    setChatOpen((o) => {
      try {
        localStorage.setItem("ytv-chat-open", o ? "0" : "1");
      } catch {
        // ignore
      }
      return !o;
    });
  }
  const gridRef = useRef<HTMLDivElement>(null);

  // ペイン境界のドラッグで列幅を変える（pointer 押下中だけグローバルに追従）
  function startDrag(e: React.PointerEvent, fn: (ev: PointerEvent) => void) {
    e.preventDefault();
    const move = (ev: PointerEvent) => fn(ev);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function dragPw(ev: PointerEvent) {
    const r = gridRef.current?.getBoundingClientRect();
    if (!r) return;
    const v = Math.max(25, Math.min(60, ((ev.clientX - r.left) / r.width) * 100));
    setPw(v);
    try {
      localStorage.setItem("ytv-pw", String(v));
    } catch {
      // ignore
    }
  }
  function dragCw(ev: PointerEvent) {
    const r = gridRef.current?.getBoundingClientRect();
    if (!r) return;
    const v = Math.max(14, Math.min(36, (r.right - ev.clientX) / 16));
    setCw(v);
    try {
      localStorage.setItem("ytv-cw", String(v));
    } catch {
      // ignore
    }
  }
  const [toast, setToast] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Map<string, { word: string; seg: Segment }>>(new Map());
  const [saving, setSaving] = useState("");
  const [dueCount, setDueCount] = useState(0);
  const handleRef = useRef<PlayerHandle | null>(null);

  useEffect(() => {
    apiFetch("/api/test?limit=1")
      .then((r) => r.json())
      .then((j) => setDueCount(j.dueCount || 0))
      .catch(() => {});
  }, [selected.size, toast]);

  const pendingSeekRef = useRef<number | null>(null);
  const lastSavedRef = useRef(0);

  const onTime = useCallback(
    (t: number) => {
      setTime(t);
      // 視聴位置を 2 秒間隔で localStorage に保存（ページを戻ったら続きから）
      if (t - lastSavedRef.current > 2) {
        lastSavedRef.current = t;
        try {
          localStorage.setItem(
            "ytv-last",
            JSON.stringify({ videoId: parseVideoId(url) || null, url, title, t }),
          );
        } catch {
          // ignore
        }
      }
    },
    [url, title],
  );

  // 起動時はホーム（おすすめ）。前回の視聴は「続きから」で再開
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("ytv-last") || "null");
      if (s?.videoId && s?.url) setResume({ url: s.url, title: s.title, t: Number(s.t) || 0 });
    } catch {
      // ignore
    }
  }, []);

  function openVideo(u: string, t: string) {
    setSearchResults(null);
    setUrl(u);
    setTitle(t);
    load(u);
    if (resume && u === resume.url) pendingSeekRef.current = resume.t; // load() 後に設定（load 内のクリア後）
  }

  // /watch?v=<ID>&t=<秒>&title=… で直接開く（Mac の Brave 拡張「yt-vocab で見る」の入口）
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const id = p.get("v") || "";
    if (!/^[\w-]{11}$/.test(id)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL から一度だけ開く
    openVideo(`https://www.youtube.com/watch?v=${id}`, p.get("title") || "");
    const t = Number(p.get("t"));
    if (t > 0) pendingSeekRef.current = t; // load() 内のクリア後に設定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function goHome() {
    setVideoId(null);
    setEn(null);
    setJaLines([]);
    setKw(null);
    setFlash(null);
    setError("");
    setSearchResults(null);
    setUrl("");
    try {
      const s = JSON.parse(localStorage.getItem("ytv-last") || "null");
      if (s?.videoId && s?.url) setResume({ url: s.url, title: s.title, t: Number(s.t) || 0 });
    } catch {
      // ignore
    }
  }

  // プレイヤー準備完了後に一度だけ seek
  useEffect(() => {
    if (!videoId) return;
    const iv = setInterval(() => {
      if (pendingSeekRef.current != null && handleRef.current) {
        try {
          handleRef.current.seekTo(pendingSeekRef.current);
        } catch {
          // ignore
        }
        pendingSeekRef.current = null;
        clearInterval(iv);
      }
    }, 400);
    return () => clearInterval(iv);
  }, [videoId]);

  // space=再生/停止, ←→=5秒, ↓↑=速度
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const h = handleRef.current;
      if (!h) return;
      if (e.code === "Space") {
        e.preventDefault();
        h.toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        try {
          h.seekTo(h.getTime() - 5);
        } catch {
          // ignore
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        try {
          h.seekTo(h.getTime() + 5);
        } catch {
          // ignore
        }
      } else if (e.key === "ArrowDown") {
        h.setRate(0.75);
      } else if (e.key === "ArrowUp") {
        h.setRate(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<{ videos: VRes[]; lists: PRes[] } | null>(null);
  const [searchTab, setSearchTab] = useState<"video" | "playlist">("video");
  const [searching, setSearching] = useState(false);
  const [sugg, setSugg] = useState<string[]>([]);
  const [infos, setInfos] = useState<Record<string, VInfo | "loading">>({});
  const suggTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggSeq = useRef(0);

  async function doSearch(q: string, tab?: "video" | "playlist") {
    if (!q.trim() || searching) return;
    const t = tab ?? searchTab;
    const browse = isBrowse(q);
    setSearching(true);
    setError("");
    setSearchResults({ videos: [], lists: [] });
    setSearchQ(q);
    setSugg([]);
    try {
      const r = await apiFetch(
        t === "playlist" && !browse
          ? `/api/search?q=${encodeURIComponent(q)}&type=playlist`
          : `/api/search?q=${encodeURIComponent(q)}`,
      );
      const j = await r.json();
      if (!r.ok) {
        setError(`検索失敗: ${j.error || r.status}`);
        setSearchResults(null);
      } else if (t === "playlist" && !browse) {
        setSearchResults({ videos: [], lists: j.results || [] });
      } else {
        setSearchResults({ videos: j.results || [], lists: [] });
      }
    } catch (e) {
      setError(`検索失敗: ${e instanceof Error ? e.message : String(e)}`);
      setSearchResults(null);
    } finally {
      setSearching(false);
    }
  }

  // キーワード入力中は検索予測（URL/ID 入力時は出さない）
  function onUrlChange(v: string) {
    setUrl(v);
    if (suggTimer.current) clearTimeout(suggTimer.current);
    const seq = ++suggSeq.current;
    const q = v.trim();
    if (!q || parseVideoId(q) || /^https?:\/\//.test(q)) {
      setSugg([]);
      return;
    }
    suggTimer.current = setTimeout(async () => {
      try {
        const r = await apiFetch(`/api/suggest?q=${encodeURIComponent(q)}`);
        const j = await r.json();
        if (seq === suggSeq.current) setSugg(j.suggestions || []);
      } catch {
        if (seq === suggSeq.current) setSugg([]);
      }
    }, 250);
  }

  function toggleInfo(id: string) {
    if (infos[id]) {
      setInfos((m) => {
        const n = { ...m };
        delete n[id];
        return n;
      });
      return;
    }
    setInfos((m) => ({ ...m, [id]: "loading" }));
    apiFetch(`/api/videoinfo?videoId=${id}`)
      .then((r) => r.json())
      .then((j) =>
        setInfos((m) => ({ ...m, [id]: j.error ? { description: `取得失敗: ${j.error}` } : j })),
      )
      .catch((e) =>
        setInfos((m) => ({
          ...m,
          [id]: { description: `取得失敗: ${e instanceof Error ? e.message : String(e)}` },
        })),
      );
  }

  function openResult(id: string, t: string) {
    openVideo(`https://www.youtube.com/watch?v=${id}`, t);
  }

  async function load(rawUrl?: string, refresh?: boolean) {
    const src = rawUrl ?? url;
    const id = parseVideoId(src);
    if (!id) {
      setError("YouTube の URL / ID を貼り付けてください");
      return;
    }
    if (rawUrl) pendingSeekRef.current = null; // 明示的な開き直しなら復元 seek を取り消し
    else setTitle(""); // URL 欄から直接開いたときはタイトル不明
    setVideoId(id);
    setEn(null);
    setJaLines([]);
    setError("");
    setLoading(true);
    setTime(0);
    setKw(null);
    setFlash(null);
    shownRef.current = new Set();
    try {
      const r = await apiFetch(`/api/transcript?videoId=${id}${refresh ? "&refresh=1" : ""}`);
      const j = await r.json();
      if (!r.ok || !j.en) {
        setError(
          j.ja ? "英語字幕がありません（要約は表示できます）" : j.error || "字幕を取得できませんでした",
        );
        return;
      }
      setEn(j.en);
      // 重要語リスト（キャッシュ済みなら即、未生成なら字幕を gateway で解析して生成）
      apiFetch(`/api/keywords?videoId=${id}`)
        .then((kr) => kr.json())
        .then((kj) => setKw(kj.items || []))
        .catch(() => {});
      const allWords = [
        ...new Set(
          (j.en.segments as Segment[]).flatMap((s) => s.tokens.map((t) => t.w.toLowerCase())),
        ),
      ];
      apiFetch(`/api/known?words=${encodeURIComponent(allWords.join(","))}`)
        .then((kr) => kr.json())
        .then((kj) => setKnownMap(kj.known || {}))
        .catch(() => {});
      if (j.ja?.segments?.length) {
        setJaLines(alignByOverlap(j.en.segments, j.ja.segments));
      } else {
        setJaLines(new Array(j.en.segments.length).fill(null));
        setTranslating(true);
        const texts = (j.en.segments as Segment[]).map((s) => s.text);
        apiFetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "sentence", items: texts.map((t) => ({ text: t })) }),
        })
          .then((tr) => tr.json())
          .then((tj) => {
            const map = new Map<string, string>(
              (tj.results || []).map((x: { text: string; jp: string }) => [
                x.text.toLowerCase(),
                x.jp,
              ]),
            );
            setJaLines(texts.map((t) => map.get(t.toLowerCase()) ?? null));
          })
          .catch(() => {})
          .finally(() => setTranslating(false));
      }
    } finally {
      setLoading(false);
    }
  }

  // 再生位置が重要語の初出時刻を跨いだら画面中央に表示（1語1回・最低8秒間隔・ポップアップ中は出さない）
  useEffect(() => {
    if (!flashOn || !kw || popup || flash) return;
    const now = Date.now();
    if (now - lastFlashAtRef.current < 8000) return;
    const next = kw.find(
      (k) => !shownRef.current.has(k.w.toLowerCase()) && k.t <= time && k.t > time - 3,
    );
    if (!next) return;
    shownRef.current.add(next.w.toLowerCase());
    lastFlashAtRef.current = now;
    setFlash(next);
    setTimeout(() => setFlash(null), 4200);
  }, [time, flashOn, kw, popup, flash]);

  const activeIndex = useMemo(() => {
    if (!en) return 0;
    let idx = 0;
    for (let i = 0; i < en.segments.length; i++) {
      if (en.segments[i].start <= time + 0.25) idx = i;
      else break;
    }
    return idx;
  }, [en, time]);

  const chips = useMemo(() => {
    if (!en) return [];
    const out: string[] = [];
    for (let i = activeIndex; i < Math.min(activeIndex + 3, en.segments.length); i++) {
      for (const t of en.segments[i].tokens) {
        const w = t.w.toLowerCase();
        if (w.replace(/[^a-z']/g, "").length > 2 && !knownMap[w] && !out.includes(w)) out.push(w);
      }
    }
    return out.slice(0, 12);
  }, [en, activeIndex, knownMap]);

  const selKeys = useMemo(() => new Set(selected.keys()), [selected]);

  async function saveSentence(seg: Segment) {
    if (!videoId) return;
    const idx = en?.segments.indexOf(seg) ?? -1;
    const jp = (idx >= 0 ? jaLines[idx] : null) || "";
    await apiFetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "sentence",
        word: seg.text,
        videoId,
        videoTitle: url,
        tStart: seg.start,
        tEnd: seg.end,
        contextSentence: seg.text,
        jpMeaning: jp,
        examplesJson: "[]",
      }),
    });
    setToast(`✓ 文を保存: ${seg.text.slice(0, 40)}${seg.text.length > 40 ? "…" : ""}`);
    setTimeout(() => setToast(""), 2500);
  }

  function toggleWord(word: string, seg: Segment) {
    const key = word.toLowerCase();
    setSelected((m) => {
      const n = new Map(m);
      if (n.has(key)) n.delete(key);
      else n.set(key, { word, seg });
      return n;
    });
  }

  function onWordClick(word: string, seg: Segment) {
    if (selectMode) toggleWord(word, seg);
    else setPopup({ word, seg });
  }

  function onChipClick(word: string) {
    const seg =
      en?.segments.slice(activeIndex, activeIndex + 3).find((s) =>
        s.tokens.some((t) => t.w.toLowerCase() === word),
      ) ??
      en?.segments[activeIndex];
    if (!seg) return;
    if (selectMode) toggleWord(word, seg);
    else setPopup({ word, seg });
  }

  async function saveSelected() {
    const entries = [...selected.values()];
    if (!videoId || !entries.length || saving) return;
    setSaving("翻訳中…");
    const jpMap = new Map<string, { jp: string; note?: string }>();
    try {
      const r = await apiFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "word",
          items: entries.map((e) => ({ text: e.word, context: e.seg.text })),
        }),
      });
      const j = await r.json();
      for (const it of j.results || [])
        jpMap.set(String(it.text).toLowerCase(), { jp: it.jp, note: it.note });
    } catch {
      // 訳なしでも保存は続行
    }
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      setSaving(`${i + 1}/${entries.length} 保存中…`);
      const m = jpMap.get(e.word.toLowerCase());
      await apiFetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: e.word,
          videoId,
          videoTitle: url,
          tStart: e.seg.start,
          tEnd: e.seg.end,
          contextSentence: e.seg.text,
          jpMeaning: (m?.jp || "") + (m?.note ? ` (${m.note})` : ""),
          examplesJson: "[]",
        }),
      });
    }
    setSaving("");
    setSelected(new Map());
    setToast(`✓ ${entries.length} 語を単語帳に保存`);
    setTimeout(() => setToast(""), 2500);
  }

  async function saveAsPhrase() {
    const entries = [...selected.values()];
    if (!videoId || entries.length < 2 || saving) return;
    // 出現順に並べて1つの表現に結合
    const ordered = [...entries].sort((a, b) => {
      if (a.seg.start !== b.seg.start) return a.seg.start - b.seg.start;
      return a.seg.text.toLowerCase().indexOf(a.word.toLowerCase()) -
        b.seg.text.toLowerCase().indexOf(b.word.toLowerCase());
    });
    const phrase = ordered.map((e) => e.word).join(" ");
    const seg = ordered[0].seg;
    setSaving("翻訳中…");
    let jp = "";
    let note = "";
    try {
      const r = await apiFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "word", items: [{ text: phrase, context: seg.text }] }),
      });
      const j = await r.json();
      const it = (j.results || [])[0];
      jp = it?.jp || "";
      note = it?.note || "";
    } catch {
      // 訳なしでも保存は続行
    }
    setSaving("保存中…");
    await apiFetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: phrase,
        videoId,
        videoTitle: url,
        tStart: seg.start,
        tEnd: ordered[ordered.length - 1].seg.end,
        contextSentence: seg.text,
        jpMeaning: jp + (note ? ` (${note})` : ""),
        examplesJson: "[]",
      }),
    });
    setSaving("");
    setSelected(new Map());
    setToast(`✓ 表現を保存: ${phrase}`);
    setTimeout(() => setToast(""), 2500);
  }

  // 1つの窓で URL/ID とキーワード検索を兼ねる（URL に見えたら開く、違えば検索）
  function submit() {
    const q = url.trim();
    if (!q) return;
    if (parseVideoId(q)) load(q);
    else doSearch(q);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!(e.target instanceof HTMLInputElement)) return;
    if (e.key === "Enter") submit();
    if (e.key === "Escape") setSugg([]);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4" onKeyDown={onKeyDown}>
      <div className="flex gap-2">
        <button
          onClick={goHome}
          title="ホーム（おすすめ）"
          className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-amber-500 hover:text-amber-300"
        >
          🏠
        </button>
        <div className="relative flex-1">
          <input
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            onBlur={() => setSugg([])} // 候補クリックは onMouseDown なので blur より先に発火する
            placeholder="YouTube URL / ID を貼り付け、またはキーワードで検索 → Enter"
            className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 outline-none focus:border-amber-500"
          />
          {sugg.length > 0 && (
            <div className="absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-xl">
              {sugg.map((s) => (
                <button
                  key={s}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setUrl(s);
                    doSearch(s);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-sm text-neutral-200 hover:bg-neutral-800"
                >
                  🔍 {s}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={submit}
          disabled={searching || !url.trim()}
          className="rounded-lg bg-amber-500 px-4 py-1.5 font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
        >
          {searching ? "検索中…" : parseVideoId(url.trim()) ? "開く" : "🔍 検索"}
        </button>
        <label
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${
            selectMode
              ? "border-amber-500 bg-amber-500/20 text-amber-300"
              : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
          }`}
          title="ON にすると単語クリックで複数選択、まとめて単語帳に保存"
        >
          <input
            type="checkbox"
            checked={selectMode}
            onChange={(e) => {
              setSelectMode(e.target.checked);
              if (!e.target.checked) setSelected(new Map());
            }}
            className="accent-amber-500"
          />
          複数選択
        </label>
        <label
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${
            flashOn
              ? "border-amber-500 bg-amber-500/20 text-amber-300"
              : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
          }`}
          title="再生中、重要語を画面中央に数秒表示します"
        >
          <input
            type="checkbox"
            checked={flashOn}
            onChange={(e) => {
              setFlashOn(e.target.checked);
              if (!e.target.checked) setFlash(null);
              try {
                localStorage.setItem("ytv-flash", e.target.checked ? "1" : "0");
              } catch {
                // ignore
              }
            }}
            className="accent-amber-500"
          />
          🔔 重要語
        </label>
        <Link
          href="/test"
          className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-sky-500 hover:text-sky-300"
          title="保存した単語の復習テスト"
        >
          ✍️ テスト{dueCount > 0 && (
            <span className="rounded-full bg-sky-500 px-1.5 text-xs font-bold text-black">
              {dueCount}
            </span>
          )}
        </Link>
      </div>
      {error && (
        <div className="text-sm">
          <p className="text-red-400">{error}</p>
          {error.includes("字幕を取得") && videoId && (
            <p className="text-neutral-400">
              対処: Mac のターミナルで{" "}
              <code className="rounded bg-neutral-800 px-1">python3 ytsubs.py {videoId}</code>
              {" "}（初回のみ{" "}
              <code className="rounded bg-neutral-800 px-1">
                curl -O {typeof window !== "undefined" ? window.location.origin : ""}/ytsubs.py && brew install
                yt-dlp
              </code>
              ）→ 実行後に再読み込み
            </p>
          )}
        </div>
      )}
      {loading && <p className="animate-pulse text-sm text-neutral-400">字幕取得中…</p>}
      {!videoId && searchResults === null && <HomeFeed onOpen={openVideo} resume={resume} />}
      {searchResults !== null && (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm text-neutral-400">
              検索結果: <span className="text-neutral-100">{searchQ}</span>
            </span>
            <button
              onClick={() => setSearchResults(null)}
              className="text-sm text-neutral-500 hover:text-neutral-200"
            >
              ✕ 閉じる
            </button>
          </div>
          {!isBrowse(searchQ) && !parseVideoId(searchQ) && (
            <div className="mb-2 flex gap-1">
              {(["video", "playlist"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setSearchTab(t);
                    doSearch(searchQ, t);
                  }}
                  className={`rounded-lg border px-3 py-1 text-sm ${
                    searchTab === t
                      ? "border-amber-500 bg-amber-500/20 text-amber-300"
                      : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                  }`}
                >
                  {t === "video" ? "🎬 動画" : "📃 プレイリスト"}
                </button>
              ))}
            </div>
          )}
          {!searching && !searchResults.videos.length && !searchResults.lists.length && (
            <p className="p-4 text-sm text-neutral-500">結果なし</p>
          )}
          {searchResults.lists.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.lists.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setUrl(p.url);
                    doSearch(p.url);
                  }}
                  className="group overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950 text-left hover:border-amber-500"
                >
                  <div className="relative aspect-video bg-neutral-800">
                    {p.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                    )}
                    {p.videoCount != null && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-xs text-white">
                        ▶ {p.videoCount} 本
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="line-clamp-2 text-sm font-medium text-neutral-100 group-hover:text-amber-300">
                      📃 {p.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-neutral-500">{p.channel}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
          {searchResults.videos.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.videos.map((r) => {
                const info = infos[r.id];
                return (
                  <div key={r.id} className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                    <button onClick={() => openResult(r.id, r.title)} className="group block w-full text-left">
                      <div className="relative aspect-video bg-neutral-800">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://i.ytimg.com/vi/${r.id}/mqdefault.jpg`}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                        {r.duration != null && (
                          <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-xs text-white">
                            {Math.floor(r.duration / 60)}:{String(Math.floor(r.duration % 60)).padStart(2, "0")}
                          </span>
                        )}
                        {r.views != null && (
                          <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-neutral-300">
                            {r.views.toLocaleString()} 回視聴
                          </span>
                        )}
                      </div>
                      <div className="p-2">
                        <p className="line-clamp-2 text-sm font-medium text-neutral-100 group-hover:text-amber-300">
                          {r.title}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 px-2 pb-2 text-xs text-neutral-500">
                      {r.channelId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/channelpic?channelId=${r.channelId}`}
                          alt=""
                          loading="lazy"
                          className="h-5 w-5 shrink-0 rounded-full bg-neutral-800 object-cover"
                        />
                      ) : (
                        <span className="shrink-0">👤</span>
                      )}
                      {r.channelUrl && YT_URL_RE.test(r.channelUrl) ? (
                        <a
                          href={r.channelUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-neutral-400 hover:text-sky-300"
                          title="YouTube でチャンネルを開く（別タブ）"
                        >
                          {r.channel} ↗
                        </a>
                      ) : (
                        <span className="truncate">{r.channel}</span>
                      )}
                      <span className="flex-1" />
                      <button
                        onClick={() => toggleInfo(r.id)}
                        className="shrink-0 text-neutral-500 hover:text-amber-300"
                        title="概要欄を開く/閉じる"
                      >
                        {info ? "▲ 概要" : "📄 概要"}
                      </button>
                    </div>
                    {info && (
                      <div className="border-t border-neutral-800 px-2 py-2 text-xs text-neutral-400">
                        {info === "loading" ? (
                          <p className="animate-pulse">概要欄を取得中…（数秒）</p>
                        ) : (
                          <>
                            {(info.channel || info.uploadDate || info.views != null) && (
                              <p className="mb-1 text-neutral-500">
                                {[
                                  info.channel,
                                  info.uploadDate &&
                                    info.uploadDate.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3"),
                                  info.views != null && `${info.views.toLocaleString()} 回視聴`,
                                ]
                                  .filter(Boolean)
                                  .join(" ・ ")}
                              </p>
                            )}
                            <p className="max-h-40 overflow-y-auto whitespace-pre-line">
                              {info.description || "（概要欄なし）"}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {videoId && searchResults === null && (
        <div
          ref={gridRef}
          className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,var(--pw))_minmax(0,1fr)_var(--cw)]"
          style={{ ["--pw" as string]: `${pw}%`, ["--cw" as string]: `${chatOpen ? cw : 2.5}rem` }}
        >
          <div className="relative flex min-h-0 flex-col gap-3 overflow-y-auto">
            <div
              onPointerDown={(e) => startDrag(e, dragPw)}
              title="ドラッグでプレーヤー列の幅を変更"
              className="absolute -right-2 top-0 z-10 hidden h-full w-3 cursor-col-resize rounded hover:bg-amber-500/30 lg:block"
            />
            <YouTubePlayer
              videoId={videoId}
              onTime={onTime}
              handleRef={handleRef}
              overlay={flash ? <WordFlash item={flash} /> : null}
            />
            <SummaryPanel
              videoId={videoId}
              title={title}
              onSeek={(t) => handleRef.current?.seekTo(t)}
            />
            <ChipBar chips={chips} selected={selKeys} onWordClick={onChipClick} />
            <NextUp videoId={videoId} onOpen={openResult} />
            {selectMode && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-500/50 bg-neutral-900 p-2">
                <span className="self-center text-xs text-neutral-500">
                  選択中 {selected.size} 語:
                </span>
                {[...selected.entries()].map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => toggleWord(v.word, v.seg)}
                    title="クリックで解除"
                    className="rounded-full bg-amber-500 px-2.5 py-0.5 text-sm text-black hover:bg-red-400"
                  >
                    {v.word} ×
                  </button>
                ))}
                {!selected.size && <span className="text-xs text-neutral-500">字幕/候補の単語をクリック</span>}
                <span className="flex-1" />
                <button
                  onClick={() => setSelected(new Map())}
                  disabled={!selected.size || !!saving}
                  className="rounded-lg border border-neutral-600 px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-400 disabled:opacity-40"
                >
                  クリア
                </button>
                <button
                  onClick={saveAsPhrase}
                  disabled={selected.size < 2 || !!saving}
                  title="選んだ語を1つの表現（フレーズ）として保存"
                  className="rounded-lg border border-amber-500 px-3 py-1 text-sm font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                >
                  ★ 1つの表現として保存
                </button>
                <button
                  onClick={saveSelected}
                  disabled={!selected.size || !!saving}
                  className="rounded-lg bg-amber-500 px-3 py-1 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
                >
                  {saving || `★ ${selected.size} 語を保存`}
                </button>
              </div>
            )}
          </div>
          <div className="flex min-h-0 flex-col">
            <div className="mb-1 flex justify-between text-xs text-neutral-500">
              <span>
                {en?.source ?? ""}
                {en && (
                  <button
                    onClick={() => load(url, true)}
                    disabled={loading}
                    title="YouTube から字幕を取り直す（自動字幕の更新反映用）"
                    className="ml-2 rounded border border-neutral-700 px-1.5 py-0.5 text-neutral-400 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40"
                  >
                    🔄 字幕更新
                  </button>
                )}
              </span>
              {translating && <span className="animate-pulse">JP 翻訳中…</span>}
            </div>
            <div className="min-h-0 flex-1">
              <Transcript
                segments={en?.segments ?? []}
                jaLines={jaLines}
                activeIndex={activeIndex}
                knownMap={knownMap}
                selectedWords={selKeys}
                onSeek={(t) => handleRef.current?.seekTo(t)}
                onWordClick={onWordClick}
                onSaveSentence={saveSentence}
              />
            </div>
          </div>
          <div className="relative flex min-h-0 flex-col">
            {chatOpen && (
              <div
                onPointerDown={(e) => startDrag(e, dragCw)}
                title="ドラッグでチャット列の幅を変更"
                className="absolute -left-2 top-0 z-10 hidden h-full w-3 cursor-col-resize rounded hover:bg-emerald-500/30 lg:block"
              />
            )}
            <ChatPanel videoId={videoId} open={chatOpen} onToggle={toggleChat} />
          </div>
        </div>
      )}
      {popup && videoId && en && (
        <WordPopup
          word={popup.word}
          context={popup.seg.text}
          videoId={videoId}
          videoTitle={url}
          tStart={popup.seg.start}
          tEnd={popup.seg.end}
          onClose={() => setPopup(null)}
          onSaveSentence={() => saveSentence(popup.seg)}
        />
      )}
      {toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-black shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
