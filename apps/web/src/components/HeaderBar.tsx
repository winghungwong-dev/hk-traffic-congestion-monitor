import { Languages, Moon, RefreshCw, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatHongKongDateShort,
  formatHongKongTime,
} from '../services/congestionEngine';
import type { DataSourceOrigin, Locale } from '../types/traffic';

interface HeaderBarProps {
  source: DataSourceOrigin;
  updatedAt: string;
  isRefreshing: boolean;
  locale: Locale;
  theme: 'light' | 'dark';
  onRefresh: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

export function HeaderBar({
  source,
  updatedAt,
  isRefreshing,
  locale,
  theme,
  onRefresh,
  onToggleLocale,
  onToggleTheme,
}: HeaderBarProps) {
  const [clockText, setClockText] = useState(() => formatHongKongTime(new Date(), true));
  const [dateText, setDateText] = useState(() => formatHongKongDateShort(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setClockText(formatHongKongTime(now, true));
      setDateText(formatHongKongDateShort(now));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const sourceLabel = (() => {
    if (source === 'live-tdas') {
      return locale === 'zh' ? 'TDAS 實時數據' : 'Live TDAS Feed';
    }
    if (source === 'mock') {
      return locale === 'zh' ? '模擬模式' : 'Mock Mode';
    }
    if (source === 'offline-cache') {
      return locale === 'zh' ? '離線示範數據' : 'Offline Fallback';
    }
    return locale === 'zh' ? 'TDAS 備援推算' : 'Simulated Fallback';
  })();

  const isLive = source === 'live-tdas';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-surface-dark/90">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src="/icons/icon.svg"
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg shadow-sm"
          />
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              {locale === 'zh'
                ? '香港主要幹道交通擠塞監察'
                : 'HK Major Roads Congestion Monitor'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isLive ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {sourceLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {locale === 'zh' ? '更新於 ' : 'Updated '}
                {formatHongKongTime(updatedAt)} HKT
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden flex-col items-end pr-2 text-right sm:flex">
            <span className="font-mono text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {clockText} HKT
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {dateText}
            </span>
          </div>

          <button
            id="btn-refresh-traffic"
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={locale === 'zh' ? '立即更新交通數據' : 'Refresh traffic data'}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-surface-dark-card dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">
              {locale === 'zh' ? '更新' : 'Refresh'}
            </span>
          </button>

          <button
            id="btn-toggle-locale"
            type="button"
            onClick={onToggleLocale}
            aria-label="Toggle language"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-surface-dark-card dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Languages className="h-4 w-4" />
            <span>{locale === 'zh' ? 'EN' : '繁'}</span>
          </button>

          <button
            id="btn-toggle-theme"
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-surface-dark-card dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
