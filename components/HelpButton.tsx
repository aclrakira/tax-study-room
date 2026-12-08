'use client';

import React, { useState } from 'react';

interface HelpButtonProps {
  title: string;
  description: string;
}

export default function HelpButton({ title, description }: HelpButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block text-left z-20">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        title="機能の解説を見る"
        aria-label={`${title}の解説`}
        className="w-6 h-6 rounded-full bg-slate-700/90 hover:bg-blue-600 border border-slate-500/60 text-slate-200 hover:text-white text-xs font-extrabold flex items-center justify-center transition shadow-sm"
      >
        ？
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 mt-2 w-72 sm:w-80 p-3.5 rounded-xl bg-slate-800 border border-blue-400/50 shadow-2xl text-xs text-slate-200 space-y-1.5 z-30"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
            <span className="font-bold text-blue-300">💡 {title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-white px-1 font-bold"
            >
              ×
            </button>
          </div>
          <p className="leading-relaxed text-slate-300 whitespace-pre-line">{description}</p>
        </div>
      )}
    </div>
  );
}
