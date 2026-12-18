"use client";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;
function loadAPI(): Promise<void> {
  if (!apiPromise) {
    apiPromise = new Promise((res) => {
      if (window.YT?.Player) return res();
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        res();
      };
      if (!document.getElementById("yt-iframe-api")) {
        const s = document.createElement("script");
        s.id = "yt-iframe-api";
        s.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(s);
      }
    });
  }
  return apiPromise;
}

export interface PlayerHandle {
  seekTo(t: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  setRate(r: number): void;
  getTime(): number;
}

interface Props {
  videoId: string;
  onTime?: (t: number) => void;
  handleRef: React.MutableRefObject<PlayerHandle | null>;
  overlay?: React.ReactNode; // プレーヤー画面中央に重ねるもの（重要語フラッシュ等）
}

export default function YouTubePlayer({ videoId, onTime, handleRef, overlay }: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const readyRef = useRef(false);
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;

  useEffect(() => {
    let dead = false;
    loadAPI().then(() => {
      if (dead || !divRef.current) return;
      if (playerRef.current && readyRef.current) {
        playerRef.current.loadVideoById(videoId);
        return;
      }
      playerRef.current = new window.YT.Player(divRef.current, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { origin: window.location.origin, playsinline: 1, rel: 0 },
        events: {
          onReady: (e: any) => {
            readyRef.current = true;
            handleRef.current = {
              seekTo: (t) => e.target.seekTo(t, true),
              play: () => e.target.playVideo(),
              pause: () => e.target.pauseVideo(),
              toggle: () => {
                const fn = e.target.getPlayerState?.() === 1 ? "pauseVideo" : "playVideo";
                e.target[fn]();
              },
              setRate: (r) => e.target.setPlaybackRate(r),
              getTime: () => e.target.getCurrentTime(),
            };
            if (videoIdRef.current !== videoId) e.target.loadVideoById(videoIdRef.current);
          },
        },
      });
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  useEffect(() => {
    if (!onTime) return;
    const iv = setInterval(() => {
      const p = playerRef.current;
      if (readyRef.current && p?.getCurrentTime) {
        try {
          onTime(p.getCurrentTime());
        } catch {
          // まだ準備できていない
        }
      }
    }, 250);
    return () => clearInterval(iv);
  }, [onTime]);

  // YT.Player が div を iframe に置換するので、コンテナで囲み iframe を強制的に親サイズにする
  return (
    <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:h-full [&>iframe]:w-full">
      <div ref={divRef} className="absolute inset-0" />
      {overlay}
    </div>
  );
}
