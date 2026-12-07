import React from 'react';
import { FileText } from 'lucide-react';

interface LoadingScreenProps {
  message: string;
  progress: number;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ message, progress }) => {
  const clamped = Math.max(8, Math.min(100, progress));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none">
      {/* Matching mobile top accent fill */}
      <div className="w-full bg-blue-600 pt-mobile-safe md:h-1 shrink-0" />

      <div className="flex-1 flex flex-col items-center justify-center px-6 relative overflow-hidden">
        {/* Subtle architectural blueprint grid backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.35] dark:opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10 w-full max-w-sm flex flex-col items-center text-center">
          {/* Layered Animated Document Illustration */}
          <div className="relative mb-8 animate-sheet-float">
            {/* Back offset sheet */}
            <div className="absolute -right-3 -bottom-3 w-28 h-36 rounded-xl bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 rotate-6" />
            {/* Front document sheet */}
            <div className="relative w-28 h-36 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 flex flex-col justify-between overflow-hidden">
              {/* Top corner emblem */}
              <div className="flex items-center justify-between">
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="w-6 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700" />
              </div>

              {/* Faux document skeleton lines */}
              <div className="space-y-2 my-auto pt-2">
                <div className="h-2 w-4/5 rounded bg-slate-800/80 dark:bg-slate-200/80" />
                <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-1.5 w-5/6 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-1.5 w-2/3 rounded bg-blue-200 dark:bg-blue-800/70" />
                <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-700" />
              </div>

              {/* Signature flourish bar */}
              <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="h-1.5 w-10 rounded bg-blue-600/70" />
                <div className="h-2 w-2 rounded-sm bg-emerald-500/80" />
              </div>

              {/* Animated scanning/rendering beam */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 h-8 bg-gradient-to-b from-transparent via-blue-500/20 to-blue-500/40 border-b-2 border-blue-500 animate-scan-beam pointer-events-none"
              />
            </div>
          </div>

          {/* Brand Wordmark */}
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            FolioPDF Studio
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Document Workspace & PDF Engine
          </p>

          {/* Progress Rail */}
          <div className="w-full mt-7 space-y-2">
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${clamped}%` }}
                className="h-full rounded-full bg-blue-600 transition-[width] duration-300 ease-out"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">{message}</span>
              <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300 shrink-0 ml-3">
                {Math.round(clamped)}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
