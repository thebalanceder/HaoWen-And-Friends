"use client";

import { useState } from "react";

type Video = { slug: string; label: string };

/** Landing video player: one looping muted video at a time, tabs pick which. Files live in public/landing. */
export function LandingVideos({ videos, label }: { videos: readonly Video[]; label: string }) {
  const [active, setActive] = useState(videos[0].slug);
  const current = videos.find((v) => v.slug === active) ?? videos[0];
  return (
    <div className="grid gap-4">
      <div role="group" aria-label={label} className="grid grid-cols-3 gap-0.5 rounded-card border border-hairline p-0.5 sm:justify-self-start">
        {videos.map((v) => (
          <button
            key={v.slug}
            type="button"
            aria-pressed={v.slug === active}
            onClick={() => setActive(v.slug)}
            className={`min-h-11 cursor-pointer rounded-control px-2 text-sm leading-tight sm:px-3 font-semibold transition-colors duration-[120ms] ${
              v.slug === active ? "bg-raised text-text" : "text-muted hover:text-text"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-card border border-hairline bg-surface shadow-raised">
        {/* key remounts the element so the new source loads and autoplays */}
        <video
          key={current.slug}
          src={`/landing/${current.slug}.mp4`}
          poster={`/landing/${current.slug}.jpg`}
          aria-label={current.label}
          autoPlay
          muted
          loop
          playsInline
          controls
          preload="metadata"
          width={1280}
          height={720}
          className="block aspect-video h-auto w-full bg-raised"
        />
      </div>
    </div>
  );
}
