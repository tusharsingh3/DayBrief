import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  Download,
  Keyboard,
  Link2,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  VolumeX,
  X,
} from 'lucide-react';
import { ArticleModal } from './components/ArticleModal';
import { ArticleRow } from './components/ArticleRow';
import { BriefCard, type BriefOption } from './components/BriefCard';
import { FieldPickerModal } from './components/FieldPickerModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MuteModal } from './components/MuteModal';
import { SourceHealthModal } from './components/SourceHealthModal';
import { SponsorCard, type SponsorItem } from './components/SponsorCard';
import { Toast } from './components/Toast';
import type {
  Article,
  CustomFeedStatus,
  FieldBrief,
  FieldFeed,
  MetaData,
  SortMode,
  WindowHoursOption,
} from './types';
import {
  compactSavedArticle,
  deferRevokeObjectUrl,
  escapeMarkdownText,
  escapeMarkdownUrl,
  formatRelativeTime,
  loadSavedArticles,
  loadStringArray,
  loadTheme,
  normalizeArticle,
  saveJsonStorage,
  toSafeExternalUrl,
} from './utils';

const STORAGE_FIELDS = 'daybrief:fields';
const STORAGE_READ = 'daybrief:read';
const STORAGE_SAVED = 'daybrief:saved';
const STORAGE_CUSTOM_FEEDS = 'daybrief:customFeeds';
const STORAGE_THEME = 'daybrief:theme';
const STORAGE_MUTED_SOURCES = 'daybrief:mutedSources';
const STORAGE_MUTED_KEYWORDS = 'daybrief:mutedKeywords';
const MAX_SAVED_ARTICLES = 200;
const MAX_CUSTOM_FEEDS = 30;
const CUSTOM_FETCH_CONCURRENCY = 4;
const MAX_BACKUP_FILE_BYTES = 2 * 1024 * 1024;
const VISIBILITY_CHECK_MIN_INTERVAL_MS = 2 * 60_000;
const WINDOW_OPTIONS: WindowHoursOption[] = [6, 12, 24, 48];
const POLL_INTERVAL_MS = 15 * 60_000;

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

function getInitialFields(meta: MetaData, hasCustomFeeds: boolean): string[] {
  const valid = new Set(meta.fields.map((f) => f.id));
  const urlParam = new URLSearchParams(window.location.search).get('fields');
  if (urlParam !== null) {
    const fromUrl = urlParam.split(',').map((s) => s.trim()).filter((id) => valid.has(id));
    if (fromUrl.length > 0 || hasCustomFeeds) return fromUrl;
  }
  const stored = loadStringArray(STORAGE_FIELDS).filter((id) => valid.has(id));
  if (stored.length > 0) return stored;
  return meta.defaultFields.filter((id) => valid.has(id));
}

function getInitialSort(): SortMode {
  const s = new URLSearchParams(window.location.search).get('sort');
  return s === 'latest' || s === 'top' || s === 'priority' ? s : 'latest';
}

function getInitialWindowHours(): WindowHoursOption {
  const w = Number(new URLSearchParams(window.location.search).get('window'));
  return w === 6 || w === 12 || w === 24 || w === 48 ? w : 24;
}

function withPublishedMs(item: Article): Article {
  if (typeof item.publishedMs === 'number' && Number.isFinite(item.publishedMs)) return item;
  const ms = Date.parse(item.publishedAt);
  return { ...item, publishedMs: Number.isFinite(ms) ? ms : 0 };
}

export function App() {
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [feeds, setFeeds] = useState<Record<string, Article[]>>({});
  const [briefs, setBriefs] = useState<Record<string, FieldBrief | undefined>>({});
  const [customFeeds, setCustomFeeds] = useState<string[]>(() =>
    loadStringArray(STORAGE_CUSTOM_FEEDS).filter((u) => toSafeExternalUrl(u) !== null)
  );
  const [customFeedStatuses, setCustomFeedStatuses] = useState<Record<string, CustomFeedStatus>>({});
  const [customArticles, setCustomArticles] = useState<Article[]>([]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [activeFilterField, setActiveFilterField] = useState<string>('all');
  const [search, setSearch] = useState<string>(
    () => new URLSearchParams(window.location.search).get('q') ?? ''
  );
  const [sort, setSort] = useState<SortMode>(getInitialSort);
  const [windowHours, setWindowHours] = useState<WindowHoursOption>(getInitialWindowHours);
  const [highOnly, setHighOnly] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('high') === '1'
  );
  const [unreadOnly, setUnreadOnly] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('unread') === '1'
  );
  const [savedOnly, setSavedOnly] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [openArticle, setOpenArticle] = useState<Article | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [muteOpen, setMuteOpen] = useState(false);
  const [mutedSources, setMutedSources] = useState<string[]>(() =>
    loadStringArray(STORAGE_MUTED_SOURCES)
  );
  const [mutedKeywords, setMutedKeywords] = useState<string[]>(() =>
    loadStringArray(STORAGE_MUTED_KEYWORDS)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [readIds, setReadIds] = useState<string[]>(() => loadStringArray(STORAGE_READ));
  const [savedArticles, setSavedArticles] = useState<Article[]>(() =>
    loadSavedArticles(STORAGE_SAVED)
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dark, setDark] = useState<boolean>(() => {
    const stored = loadTheme(STORAGE_THEME);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastIdRef = useRef(0);
  const customFeedsRef = useRef(customFeeds);
  useEffect(() => {
    customFeedsRef.current = customFeeds;
  }, [customFeeds]);

  const showToast = useCallback((message: string, actionLabel?: string, onAction?: () => void) => {
    const id = ++toastIdRef.current;
    setToast({ id, message, actionLabel, onAction });
  }, []);

  useEffect(() => {
    if (!toast || toast.actionLabel === 'Refresh') return;
    const timer = window.setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Keep relative timestamps and rolling cutoff fresh in long-lived tabs
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const interval = window.setInterval(tick, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    saveJsonStorage(STORAGE_MUTED_SOURCES, mutedSources);
  }, [mutedSources]);

  useEffect(() => {
    saveJsonStorage(STORAGE_MUTED_KEYWORDS, mutedKeywords);
  }, [mutedKeywords]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    saveJsonStorage(STORAGE_THEME, dark ? 'dark' : 'light');
  }, [dark]);

  // Fetch custom RSS feeds with AbortController, bounded concurrency, and per-feed status tracking
  useEffect(() => {
    saveJsonStorage(STORAGE_CUSTOM_FEEDS, customFeeds);
    if (customFeeds.length === 0) {
      let cleared = false;
      Promise.resolve().then(() => {
        if (cleared) return;
        setCustomArticles((prev) => (prev.length === 0 ? prev : []));
        setCustomFeedStatuses((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      });
      return () => {
        cleared = true;
      };
    }

    const controller = new AbortController();
    let cancelled = false;

    const loadAll = async () => {
      const results: PromiseSettledResult<{ url: string; source?: string; items: Article[] }>[] =
        new Array(customFeeds.length);
      let nextIdx = 0;
      const worker = async () => {
        while (nextIdx < customFeeds.length) {
          const idx = nextIdx++;
          const url = customFeeds[idx];
          try {
            const res = await fetch(`/api/rss?url=${encodeURIComponent(url)}`, {
              signal: controller.signal,
            });
            const contentType = res.headers.get('content-type') || '';
            if (!res.ok) {
              let errMsg = 'Failed to fetch feed';
              if (contentType.includes('application/json')) {
                const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
                if (errJson?.error) errMsg = errJson.error;
              }
              throw new Error(errMsg);
            }
            if (!contentType.includes('application/json')) {
              throw new Error('Invalid response from /api/rss proxy');
            }
            const json = (await res.json()) as { source?: string; items?: Article[] };
            const items = Array.isArray(json.items) ? json.items.map(withPublishedMs) : [];
            results[idx] = { status: 'fulfilled', value: { url, source: json.source, items } };
          } catch (reason) {
            results[idx] = { status: 'rejected', reason };
          }
        }
      };

      const workers = Array.from(
        { length: Math.min(CUSTOM_FETCH_CONCURRENCY, customFeeds.length) },
        () => worker()
      );
      await Promise.all(workers);

      if (cancelled) return;
      const merged: Article[] = [];
      const statuses: Record<string, CustomFeedStatus> = {};
      results.forEach((r, i) => {
        const url = customFeeds[i];
        if (r.status === 'fulfilled') {
          merged.push(...r.value.items);
          statuses[url] = {
            status: 'ok',
            count: r.value.items.length,
            source: r.value.source,
          };
        } else {
          statuses[url] = {
            status: 'error',
            error: r.reason instanceof Error ? r.reason.message : 'Unable to load feed',
          };
        }
      });
      setCustomArticles(merged);
      setCustomFeedStatuses(statuses);
    };

    void loadAll();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [customFeeds]);

  // Initial metadata + sponsors fetch
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    fetch('/data/meta.json', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load feed index (${res.status})`);
        return res.json() as Promise<MetaData>;
      })
      .then((data) => {
        if (cancelled) return;
        setError(null);
        setMeta(data);
        const initial = getInitialFields(data, customFeedsRef.current.length > 0);
        setSelectedFields(initial);
        if (initial.length === 0) setLoading(false);
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load feeds');
        setLoading(false);
      });

    fetch('/sponsors.json', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<SponsorItem[]>) : []))
      .then((items) => {
        if (!cancelled) setSponsors(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setSponsors([]);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [retryToken]);

  // Background meta.json polling for new stories toast (throttled on visibilitychange)
  useEffect(() => {
    if (!meta?.updatedAt) return;
    let lastCheckedMs = Date.now();
    const checkForUpdates = async (force = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (!force && now - lastCheckedMs < VISIBILITY_CHECK_MIN_INTERVAL_MS) return;
      lastCheckedMs = now;
      try {
        const res = await fetch('/data/meta.json', { cache: 'no-store' });
        if (!res.ok) return;
        const latest = (await res.json()) as MetaData;
        if (latest.updatedAt && latest.updatedAt !== meta.updatedAt) {
          showToast('New stories available', 'Refresh', () => {
            setFeeds({});
            setBriefs({});
            setRetryToken((t) => t + 1);
            setToast(null);
          });
        }
      } catch {
        // silent background check
      }
    };
    const id = window.setInterval(() => void checkForUpdates(true), POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkForUpdates(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [meta?.updatedAt, showToast]);

  // Sync URL query params & selected fields persistence cleanly
  useEffect(() => {
    if (!meta) return;
    saveJsonStorage(STORAGE_FIELDS, selectedFields);
    const params = new URLSearchParams(window.location.search);
    if (selectedFields.length > 0) {
      params.set('fields', selectedFields.join(','));
    } else {
      params.delete('fields');
    }
    if (sort !== 'latest') params.set('sort', sort);
    else params.delete('sort');
    if (highOnly) params.set('high', '1');
    else params.delete('high');
    if (unreadOnly) params.set('unread', '1');
    else params.delete('unread');
    if (search.trim()) params.set('q', search.trim());
    else params.delete('q');
    if (windowHours !== 24) params.set('window', String(windowHours));
    else params.delete('window');

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [meta, selectedFields, sort, highOnly, unreadOnly, search, windowHours]);

  const effectiveFilterField = useMemo(() => {
    if (selectedFields.length === 0 && customFeeds.length > 0) {
      return activeFilterField === 'all' ? 'all' : 'custom';
    }
    if (
      activeFilterField !== 'all' &&
      activeFilterField !== 'custom' &&
      !selectedFields.includes(activeFilterField)
    ) {
      return 'all';
    }
    if (activeFilterField === 'custom' && customFeeds.length === 0) {
      return 'all';
    }
    return activeFilterField;
  }, [selectedFields, customFeeds.length, activeFilterField]);

  // Fetch missing built-in feeds with AbortController and partial-failure tolerance
  useEffect(() => {
    if (!meta || selectedFields.length === 0) return;

    const missing = selectedFields.filter((id) => !(id in feeds));
    if (missing.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;

    Promise.allSettled(
      missing.map(async (id) => {
        const res = await fetch(`/data/feeds/${id}.json`, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`Feed ${id} failed (${res.status})`);
        }
        const json = (await res.json()) as FieldFeed;
        return {
          id,
          items: Array.isArray(json.items) ? json.items.map(withPublishedMs) : [],
          brief: json.brief,
        };
      })
    )
      .then((results) => {
        if (cancelled) return;
        const succeeded: Array<{ id: string; items: Article[]; brief?: FieldBrief }> = [];
        let hadFailure = false;
        for (const r of results) {
          if (r.status === 'fulfilled') {
            succeeded.push(r.value);
          } else if ((r.reason as Error)?.name !== 'AbortError') {
            hadFailure = true;
          }
        }
        if (succeeded.length > 0) {
          setFeeds((prev) => {
            const next = { ...prev };
            for (const r of succeeded) next[r.id] = r.items;
            return next;
          });
          setBriefs((prev) => {
            const next = { ...prev };
            for (const r of succeeded) next[r.id] = r.brief;
            return next;
          });
        }
        setError(hadFailure ? 'Some feeds could not be loaded.' : null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [meta, selectedFields, feeds, retryToken]);

  const fieldMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of meta?.fields ?? []) map.set(f.id, f.label);
    map.set('custom', 'Custom');
    return map;
  }, [meta]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const savedSet = useMemo(() => new Set(savedArticles.map((a) => a.id)), [savedArticles]);

  const sourceHealth = useMemo(() => {
    const all = meta?.fields.flatMap((f) => f.sources) ?? [];
    return {
      ok: all.filter((s) => s.ok && (s.count ?? 0) > 0).length,
      total: all.length,
    };
  }, [meta]);

  const { cutoff, isStaleSnapshot } = useMemo(() => {
    const windowMs = windowHours * 3600 * 1000;
    const baseWindowMs = (meta?.windowHours ?? 24) * 3600 * 1000;
    const updatedAtMs = meta?.updatedAt ? Date.parse(meta.updatedAt) : NaN;
    const stale = Number.isFinite(updatedAtMs) && nowMs - updatedAtMs >= baseWindowMs;
    const anchorMs = stale ? updatedAtMs : nowMs;
    return {
      cutoff: anchorMs - windowMs,
      isStaleSnapshot: stale,
    };
  }, [meta, windowHours, nowMs]);

  const fieldsWithStories = useMemo(() => {
    const set = new Set<string>();
    for (const fieldId of selectedFields) {
      const list = feeds[fieldId] ?? [];
      if (list.some((item) => (item.publishedMs ?? Date.parse(item.publishedAt)) >= cutoff)) {
        set.add(fieldId);
      }
    }
    return set;
  }, [selectedFields, feeds, cutoff]);

  // Pre-filter base pool (before unread/high/mute/search) for accurate empty-state diagnosis
  const baseArticles = useMemo(() => {
    const deduped = new Map<string, Article>();
    const includeCustom =
      customFeeds.length > 0 &&
      customArticles.length > 0 &&
      (effectiveFilterField === 'all' || effectiveFilterField === 'custom');

    const targets =
      effectiveFilterField === 'custom'
        ? []
        : effectiveFilterField === 'all'
          ? selectedFields
          : [effectiveFilterField];

    for (const fieldId of targets) {
      for (const item of feeds[fieldId] ?? []) {
        const ms = item.publishedMs ?? Date.parse(item.publishedAt);
        if (ms < cutoff) continue;
        const existing = deduped.get(item.url);
        if (!existing) {
          deduped.set(item.url, { ...item, publishedMs: ms, fields: [fieldId] });
        } else {
          const mergedFields = existing.fields.includes(fieldId)
            ? existing.fields
            : [...existing.fields, fieldId];
          const prioRank = (p?: Article['priority']) =>
            p === 'critical' ? 2 : p === 'high' ? 1 : 0;
          const keepItemPriority = prioRank(item.priority) > prioRank(existing.priority);
          const mergedAi = Boolean(existing.aiEnriched || item.aiEnriched);
          deduped.set(item.url, {
            ...existing,
            fields: mergedFields,
            score: Math.max(existing.score, item.score),
            priority: keepItemPriority ? item.priority : existing.priority,
            priorityScore: Math.max(existing.priorityScore ?? 0, item.priorityScore ?? 0),
            whyItMatters: existing.whyItMatters || item.whyItMatters,
            tldr:
              (existing.tldr && existing.tldr.length > 0 ? existing.tldr : item.tldr) ?? undefined,
            aiEnriched: mergedAi || undefined,
            commentsUrl: existing.commentsUrl || item.commentsUrl,
            relatedSources: existing.relatedSources ?? item.relatedSources,
          });
        }
      }
    }

    if (includeCustom) {
      for (const item of customArticles) {
        const ms = item.publishedMs ?? Date.parse(item.publishedAt);
        if (ms < cutoff) continue;
        if (!deduped.has(item.url)) {
          deduped.set(item.url, { ...item, publishedMs: ms, fields: ['custom'] });
        }
      }
    }

    return [...deduped.values()];
  }, [feeds, customFeeds.length, customArticles, selectedFields, effectiveFilterField, cutoff]);

  const articles = useMemo(() => {
    if (savedOnly) {
      let savedList = [...savedArticles];
      const q = search.trim().toLowerCase();
      if (q) {
        savedList = savedList.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.source.toLowerCase().includes(q) ||
            a.summary.toLowerCase().includes(q)
        );
      }
      return savedList;
    }

    let list = [...baseArticles];
    if (mutedSources.length > 0) {
      const mutedSet = new Set(mutedSources.map((s) => s.toLowerCase()));
      list = list.filter((a) => !mutedSet.has(a.source.toLowerCase()));
    }
    if (mutedKeywords.length > 0) {
      const kws = mutedKeywords.map((k) => k.toLowerCase());
      list = list.filter((a) => {
        const hay = `${a.title} ${a.summary} ${a.source}`.toLowerCase();
        return !kws.some((kw) => hay.includes(kw));
      });
    }
    if (highOnly) {
      list = list.filter((a) => a.priority === 'critical' || a.priority === 'high');
    }
    if (unreadOnly) {
      list = list.filter((a) => !readSet.has(a.id));
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q)
      );
    }

    if (sort === 'priority') {
      const rank = (p?: string) => (p === 'critical' ? 2 : p === 'high' ? 1 : 0);
      list.sort(
        (a, b) =>
          rank(b.priority) - rank(a.priority) ||
          (b.priorityScore ?? 0) - (a.priorityScore ?? 0) ||
          (b.publishedMs ?? 0) - (a.publishedMs ?? 0)
      );
    } else if (sort === 'top') {
      list.sort((a, b) => b.score - a.score || (b.publishedMs ?? 0) - (a.publishedMs ?? 0));
    } else {
      list.sort((a, b) => (b.publishedMs ?? 0) - (a.publishedMs ?? 0));
    }

    return list;
  }, [savedOnly, savedArticles, baseArticles, search, sort, highOnly, unreadOnly, readSet, mutedSources, mutedKeywords]);

  // Trim stale DOM refs when list shrinks; clamp focusedIndex on read
  useEffect(() => {
    itemRefs.current.length = articles.length;
  }, [articles.length]);

  const effectiveFocusedIndex =
    articles.length === 0 ? -1 : focusedIndex >= articles.length ? articles.length - 1 : focusedIndex;

  const unreadCount = useMemo(
    () => articles.filter((a) => !readSet.has(a.id)).length,
    [articles, readSet]
  );

  const muteCount = mutedSources.length + mutedKeywords.length;

  // Keep ArticleModal navigation list stable even when Unread mode marks the opened article read
  const modalList = useMemo(() => {
    if (!openArticle) return articles;
    if (articles.some((a) => a.id === openArticle.id)) return articles;
    return [openArticle, ...articles];
  }, [articles, openArticle]);

  const openIndex = useMemo(
    () => (openArticle ? modalList.findIndex((a) => a.id === openArticle.id) : -1),
    [openArticle, modalList]
  );

  const markRead = useCallback((id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev.slice(-499), id];
      saveJsonStorage(STORAGE_READ, next);
      return next;
    });
  }, []);

  const handleRowRef = useCallback((idx: number, el: HTMLLIElement | null) => {
    itemRefs.current[idx] = el;
  }, []);

  const handleOpenArticle = useCallback(
    (item: Article, idx: number) => {
      setFocusedIndex(idx);
      setOpenArticle(item);
      markRead(item.id);
    },
    [markRead]
  );

  const toggleSave = useCallback(
    (article: Article) => {
      setSavedArticles((prev) => {
        const exists = prev.some((a) => a.id === article.id);
        const next = exists
          ? prev.filter((a) => a.id !== article.id)
          : [compactSavedArticle(article), ...prev].slice(0, MAX_SAVED_ARTICLES);
        const ok = saveJsonStorage(STORAGE_SAVED, next);
        if (!ok) {
          showToast('Storage full — could not save bookmark.');
        }
        return next;
      });
    },
    [showToast]
  );

  const markAllRead = useCallback(() => {
    if (articles.length === 0) return;
    setReadIds((prev) => {
      const merged = new Set(prev);
      for (const a of articles) merged.add(a.id);
      const next = [...merged].slice(-1000);
      saveJsonStorage(STORAGE_READ, next);
      return next;
    });
  }, [articles]);

  const muteSource = useCallback(
    (source: string) => {
      setMutedSources((prev) =>
        prev.some((s) => s.toLowerCase() === source.toLowerCase()) ? prev : [...prev, source]
      );
      showToast(`Muted ${source}`, 'Undo', () => {
        setMutedSources((prev) => prev.filter((s) => s.toLowerCase() !== source.toLowerCase()));
        setToast(null);
      });
    },
    [showToast]
  );

  const exportOpml = () => {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const origin = window.location.origin;

    const fieldOutlines = selectedFields.map((id) => {
      const metaField = meta?.fields.find((f) => f.id === id);
      const label = metaField?.label ?? fieldMap.get(id) ?? id;
      const xmlUrl = `${origin}${metaField?.feedUrl ?? `/data/feeds/${encodeURIComponent(id)}.xml`}`;
      const htmlUrl = `${origin}/?fields=${encodeURIComponent(id)}`;
      return `      <outline text="${esc(label)}" title="${esc(label)}" type="rss" xmlUrl="${esc(xmlUrl)}" htmlUrl="${esc(htmlUrl)}" />`;
    });

    const sourceOutlines: string[] = [];
    for (const id of selectedFields) {
      const metaField = meta?.fields.find((f) => f.id === id);
      for (const src of metaField?.sources ?? []) {
        if (src.url && toSafeExternalUrl(src.url)) {
          sourceOutlines.push(
            `      <outline text="${esc(src.name)}" title="${esc(src.name)}" type="rss" xmlUrl="${esc(src.url)}" />`
          );
        }
      }
    }

    const customOutlines = customFeeds.map(
      (u) => `      <outline text="${esc(u)}" title="${esc(u)}" type="rss" xmlUrl="${esc(u)}" />`
    );

    const opml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<opml version="2.0">',
      '  <head>',
      `    <title>DayBrief Subscriptions (${new Date().toISOString().slice(0, 10)})</title>`,
      '  </head>',
      '  <body>',
      '    <outline text="DayBrief Curated Feeds" title="DayBrief Curated Feeds">',
      ...fieldOutlines,
      '    </outline>',
      ...(sourceOutlines.length > 0
        ? [
            '    <outline text="Underlying RSS Sources" title="Underlying RSS Sources">',
            ...sourceOutlines,
            '    </outline>',
          ]
        : []),
      ...(customOutlines.length > 0
        ? [
            '    <outline text="Custom RSS Feeds" title="Custom RSS Feeds">',
            ...customOutlines,
            '    </outline>',
          ]
        : []),
      '  </body>',
      '</opml>',
    ].join('\n');

    const blob = new Blob([opml], { type: 'text/x-opml+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'daybrief-feeds.opml';
    link.click();
    deferRevokeObjectUrl(url);
  };

  const exportSavedMarkdown = () => {
    const lines = [
      `# DayBrief Saved Stories (${new Date().toLocaleDateString()})`,
      '',
      ...savedArticles.map((a) => {
        const title = escapeMarkdownText(a.title);
        const safeUrl = escapeMarkdownUrl(toSafeExternalUrl(a.url) ?? '#');
        const source = escapeMarkdownText(a.source);
        return `- [${title}](${safeUrl}) — *${source}* (${(a.priority ?? 'normal').toUpperCase()})`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'daybrief-saved.md';
    link.click();
    deferRevokeObjectUrl(url);
  };

  const exportBackup = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      fields: selectedFields,
      customFeeds,
      mutedSources,
      mutedKeywords,
      savedArticles,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daybrief-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    deferRevokeObjectUrl(url);
    showToast('Backup exported.');
  };

  const importBackup = async (file: File): Promise<{ ok: boolean; message: string }> => {
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      return { ok: false, message: 'Backup file is too large (max 2 MB).' };
    }
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, message: 'Invalid backup file format.' };
      }
      if (Array.isArray(parsed.customFeeds)) {
        const urls = parsed.customFeeds.filter(
          (u): u is string => typeof u === 'string' && toSafeExternalUrl(u) !== null
        );
        setCustomFeeds([...new Set(urls)].slice(0, MAX_CUSTOM_FEEDS));
      }
      if (Array.isArray(parsed.mutedSources)) {
        setMutedSources(parsed.mutedSources.filter((s): s is string => typeof s === 'string'));
      }
      if (Array.isArray(parsed.mutedKeywords)) {
        setMutedKeywords(parsed.mutedKeywords.filter((s): s is string => typeof s === 'string'));
      }
      if (Array.isArray(parsed.fields) && meta) {
        const valid = new Set(meta.fields.map((f) => f.id));
        const nextFields = parsed.fields.filter((id): id is string => typeof id === 'string' && valid.has(id));
        if (nextFields.length > 0) setSelectedFields(nextFields);
      }
      if (Array.isArray(parsed.savedArticles)) {
        const validSaved: Article[] = [];
        for (const raw of parsed.savedArticles) {
          if (validSaved.length >= MAX_SAVED_ARTICLES) break;
          const normalized = normalizeArticle(raw);
          if (normalized) validSaved.push(compactSavedArticle(normalized));
        }
        setSavedArticles(validSaved);
        saveJsonStorage(STORAGE_SAVED, validSaved);
      }
      return { ok: true, message: 'Backup restored successfully.' };
    } catch {
      return { ok: false, message: 'Could not parse backup JSON file.' };
    }
  };

  // Global keyboard shortcuts (ignoring Cmd/Ctrl/Alt combos)
  useEffect(() => {
    if (openArticle || pickerOpen || healthOpen || shortcutsOpen || muteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setUnreadOnly((v) => !v);
        return;
      }

      if (articles.length === 0) return;

      if (e.key === 'j') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = Math.min(articles.length - 1, prev + 1);
          itemRefs.current[next]?.scrollIntoView({ block: 'nearest' });
          return next;
        });
      } else if (e.key === 'k') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = Math.max(0, prev - 1);
          itemRefs.current[next]?.scrollIntoView({ block: 'nearest' });
          return next;
        });
      } else if (e.key === 'Enter' && effectiveFocusedIndex >= 0 && articles[effectiveFocusedIndex]) {
        e.preventDefault();
        handleOpenArticle(articles[effectiveFocusedIndex], effectiveFocusedIndex);
      } else if (e.key.toLowerCase() === 'm' && effectiveFocusedIndex >= 0 && articles[effectiveFocusedIndex]) {
        markRead(articles[effectiveFocusedIndex].id);
      } else if (e.key.toLowerCase() === 's' && effectiveFocusedIndex >= 0 && articles[effectiveFocusedIndex]) {
        toggleSave(articles[effectiveFocusedIndex]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    articles,
    effectiveFocusedIndex,
    openArticle,
    pickerOpen,
    healthOpen,
    shortcutsOpen,
    muteOpen,
    markRead,
    toggleSave,
    handleOpenArticle,
  ]);

  const copyLink = useCallback(async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // clipboard unavailable
    }
  }, []);

  const copyShareView = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const removeSelectedField = (id: string) => {
    if (selectedFields.length <= 1 && customFeeds.length === 0) return;
    setSelectedFields((prev) => prev.filter((f) => f !== id));
  };

  const resetFilters = useCallback(() => {
    setSearch('');
    setHighOnly(false);
    setUnreadOnly(false);
    setActiveFilterField('all');
    setWindowHours((curr) => (curr < 48 ? 24 : curr));
  }, []);

  const briefOptions = useMemo<BriefOption[]>(() => {
    if (savedOnly) return [];
    const isFreshBrief = (id: string, b?: FieldBrief): b is FieldBrief => {
      if (!b || !fieldsWithStories.has(id)) return false;
      const genMs = Date.parse(b.generatedAt);
      return Number.isFinite(genMs) && genMs >= cutoff;
    };

    if (effectiveFilterField !== 'all' && effectiveFilterField !== 'custom') {
      const b = briefs[effectiveFilterField];
      return isFreshBrief(effectiveFilterField, b)
        ? [{ id: effectiveFilterField, label: fieldMap.get(effectiveFilterField) ?? effectiveFilterField, brief: b }]
        : [];
    }
    const list: BriefOption[] = [];
    for (const id of selectedFields) {
      const b = briefs[id];
      if (isFreshBrief(id, b)) {
        list.push({ id, label: fieldMap.get(id) ?? id, brief: b });
      }
    }
    return list;
  }, [savedOnly, effectiveFilterField, selectedFields, briefs, fieldMap, fieldsWithStories, cutoff]);

  const activeSponsor = useMemo(() => {
    if (savedOnly) return null;
    return (
      sponsors.find((s) => {
        if (!s.active) return false;
        if (!s.fields || s.fields.length === 0) return true;
        if (effectiveFilterField !== 'all' && effectiveFilterField !== 'custom') {
          return s.fields.includes(effectiveFilterField);
        }
        return s.fields.some((f) => selectedFields.includes(f));
      }) ?? null
    );
  }, [savedOnly, sponsors, effectiveFilterField, selectedFields]);

  const emptyState = useMemo(() => {
    if (savedOnly) {
      if (savedArticles.length > 0 && search.trim()) {
        return {
          message: `No saved stories matching "${search.trim()}".`,
          action: 'Clear search',
          onAction: () => setSearch(''),
        };
      }
      return {
        message: 'No saved stories yet.',
        action: 'Back to feed',
        onAction: () => setSavedOnly(false),
      };
    }
    if (baseArticles.length > 0) {
      if (search.trim()) {
        return {
          message: `No stories matching "${search.trim()}".`,
          action: 'Reset filters',
          onAction: resetFilters,
        };
      }
      if (unreadOnly && baseArticles.every((a) => readSet.has(a.id))) {
        return {
          message: 'All caught up! No unread stories left.',
          action: 'Show all stories',
          onAction: () => setUnreadOnly(false),
        };
      }
      if (highOnly || unreadOnly || muteCount > 0) {
        return {
          message: 'All stories are hidden by your active filters or mute rules.',
          action: 'Reset filters',
          onAction: resetFilters,
        };
      }
    }
    return {
      message: `No stories found in the last ${windowHours} hours.`,
      action: 'Adjust fields',
      onAction: () => {
        resetFilters();
        setPickerOpen(true);
      },
    };
  }, [savedOnly, savedArticles.length, search, baseArticles, unreadOnly, readSet, highOnly, muteCount, windowHours, resetFilters]);

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-md dark:border-stone-800/80 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
          <div className="flex items-baseline gap-2">
            <h1 className="font-display text-3xl leading-none tracking-tight">
              <a
                href="/"
                className="rounded focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none"
              >
                DayBrief
              </a>
            </h1>
            <select
              aria-label="Time window"
              value={windowHours}
              onChange={(e) => setWindowHours(Number(e.target.value) as WindowHoursOption)}
              className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:bg-amber-950 dark:text-amber-300"
            >
              {WINDOW_OPTIONS.map((w) => (
                <option key={w} value={w}>
                  {w}H
                </option>
              ))}
            </select>
            {meta?.updatedAt && (
              <span className="hidden text-xs text-stone-500 sm:inline dark:text-stone-400">
                Updated {formatRelativeTime(meta.updatedAt, nowMs)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-500 dark:text-stone-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter… (/)"
                aria-label="Filter stories"
                className="w-36 rounded-lg border border-stone-200 bg-white py-1.5 pr-2.5 pl-8 text-xs transition focus:w-48 focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:focus-visible:border-stone-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              aria-pressed={savedOnly}
              aria-label={`Saved stories (${savedArticles.length})`}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                savedOnly
                  ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
              title="Saved stories"
            >
              <Bookmark className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current' : ''}`} />
              <span className="hidden sm:inline">Saved</span>
              {savedArticles.length > 0 && (
                <span className="tabular-nums opacity-80">{savedArticles.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={copyShareView}
              aria-label={copiedShare ? 'Share link copied' : 'Copy shareable link'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              title="Copy shareable link for your selected view"
            >
              {copiedShare ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{copiedShare ? 'Copied' : 'Share'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Responsive secondary bar: stacks cleanly on < sm so field pills never collapse to 0px */}
        <div className="mx-auto flex max-w-4xl flex-col gap-2 border-t border-stone-200/60 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 dark:border-stone-800/60">
          <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto sm:flex-1">
            {savedOnly ? (
              <div className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                <span className="font-semibold">Saved stories</span>
                {savedArticles.length > 0 && (
                  <button
                    type="button"
                    onClick={exportSavedMarkdown}
                    className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
                  >
                    <Download className="h-3 w-3" />
                    Export .md
                  </button>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={effectiveFilterField === 'all'}
                  onClick={() => setActiveFilterField('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                    effectiveFilterField === 'all'
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                      : 'text-stone-700 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  All
                </button>

                {selectedFields.map((id) => {
                  const active = effectiveFilterField === id;
                  return (
                    <div
                      key={id}
                      className={`group flex shrink-0 items-center rounded-full text-xs font-medium transition ${
                        active
                          ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                          : 'bg-stone-200/70 text-stone-800 hover:bg-stone-200 dark:bg-stone-800/80 dark:text-stone-200 dark:hover:bg-stone-800'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setActiveFilterField(active ? 'all' : id)}
                        className="rounded-l-full py-1 pr-2 pl-3 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none"
                      >
                        {fieldMap.get(id) ?? id}
                      </button>
                      {(selectedFields.length > 1 || customFeeds.length > 0) && (
                        <button
                          type="button"
                          onClick={() => removeSelectedField(id)}
                          className={`rounded-r-full pr-2 opacity-70 transition hover:opacity-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                            active ? 'text-white dark:text-stone-900' : ''
                          }`}
                          aria-label={`Remove ${fieldMap.get(id) ?? id}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {customFeeds.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={effectiveFilterField === 'custom'}
                    onClick={() => setActiveFilterField(effectiveFilterField === 'custom' ? 'all' : 'custom')}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                      effectiveFilterField === 'custom'
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'bg-stone-200/70 text-stone-800 hover:bg-stone-200 dark:bg-stone-800/80 dark:text-stone-200 dark:hover:bg-stone-800'
                    }`}
                  >
                    Custom
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-stone-400 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-600 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-600 dark:text-stone-300 dark:hover:border-stone-400 dark:hover:text-stone-100"
                >
                  <Plus className="h-3 w-3" />
                  Fields
                </button>
              </>
            )}
          </div>

          {!savedOnly && (
            <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((v) => !v)}
                className={`shrink-0 rounded-lg border px-2 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                  unreadOnly
                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'border-stone-200 bg-white text-stone-700 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
                }`}
                title="Show only unread stories (u)"
              >
                Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </button>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  aria-label="Mark all visible stories as read"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-stone-100"
                  title="Mark all visible stories as read"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setMuteOpen(true)}
                aria-label={`Muted sources and keywords (${muteCount})`}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                  muteCount > 0
                    ? 'border-stone-400 bg-stone-200/70 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100'
                    : 'border-stone-200 bg-white text-stone-700 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
                }`}
                title="Muted sources and keywords"
              >
                <VolumeX className="h-3.5 w-3.5" />
                {muteCount > 0 && <span className="tabular-nums">{muteCount}</span>}
              </button>

              <button
                type="button"
                aria-pressed={highOnly}
                onClick={() => setHighOnly((v) => !v)}
                className={`shrink-0 rounded-lg border px-2 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                  highOnly
                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'border-stone-200 bg-white text-stone-700 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
                }`}
                title="Show only Critical and High priority stories"
              >
                High+
              </button>

              <div
                role="group"
                aria-label="Sort order"
                className="flex shrink-0 items-center rounded-lg border border-stone-200 bg-white p-0.5 text-xs dark:border-stone-800 dark:bg-stone-900"
              >
                {(['latest', 'top', 'priority'] as SortMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={sort === mode}
                    onClick={() => setSort(mode)}
                    className={`rounded-md px-2 py-1 font-medium capitalize transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                      sort === mode
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-4 sm:px-6">
        <div className="relative mb-3 sm:hidden">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-500 dark:text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter stories…"
            aria-label="Filter stories"
            className="w-full rounded-lg border border-stone-200 bg-white py-2 pr-3 pl-9 text-sm focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:focus-visible:border-stone-600"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setRetryToken((t) => t + 1);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 transition hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none dark:border-red-800 dark:bg-red-950 dark:text-red-200"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {isStaleSnapshot && meta?.updatedAt && !savedOnly && !loading && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              Feed updates are delayed (last updated {formatRelativeTime(meta.updatedAt, nowMs)}). Showing the latest
              available {windowHours}h snapshot.
            </span>
          </div>
        )}

        {briefOptions.length > 0 && !loading && (
          <BriefCard options={briefOptions} isStale={isStaleSnapshot} nowMs={nowMs} />
        )}

        {loading && !savedOnly ? (
          <div className="divide-y divide-stone-200/70 dark:divide-stone-800/70" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse py-4">
                <div className="mb-2 h-3 w-40 rounded bg-stone-200 dark:bg-stone-800" />
                <div className="mb-2 h-5 w-4/5 rounded bg-stone-200 dark:bg-stone-800" />
                <div className="h-3.5 w-3/5 rounded bg-stone-200/70 dark:bg-stone-800/70" />
              </div>
            ))}
          </div>
        ) : articles.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-stone-600 dark:text-stone-400">{emptyState.message}</p>
            <button
              type="button"
              onClick={emptyState.onAction}
              className="mt-3 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
            >
              {emptyState.action}
            </button>
          </div>
        ) : (
          <ol className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
            {articles.map((item, idx) => (
              <Fragment key={item.id}>
                <ArticleRow
                  item={item}
                  idx={idx}
                  isRead={readSet.has(item.id)}
                  isSaved={savedSet.has(item.id)}
                  isFocused={idx === effectiveFocusedIndex}
                  isCopied={copiedId === item.id}
                  nowMs={nowMs}
                  fieldMap={fieldMap}
                  onRef={handleRowRef}
                  onOpen={handleOpenArticle}
                  onMuteSource={muteSource}
                  onToggleSave={toggleSave}
                  onCopyLink={copyLink}
                />
                {activeSponsor && idx === Math.min(3, articles.length - 1) && (
                  <SponsorCard sponsor={activeSponsor} />
                )}
              </Fragment>
            ))}
          </ol>
        )}

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 py-6 text-xs text-stone-600 dark:border-stone-800/70 dark:text-stone-400">
          <span>
            {articles.length} stories · {selectedFields.length} fields ·{' '}
            {isStaleSnapshot ? `Snapshot ${windowHours}h` : `Rolling ${windowHours}h`}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={exportOpml}
              className="inline-flex items-center gap-1 rounded underline decoration-stone-400 underline-offset-2 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:decoration-stone-600 dark:hover:text-stone-200"
              title="Export selected fields & custom RSS feeds as OPML"
            >
              <Download className="h-3 w-3" />
              OPML
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden items-center gap-1 rounded underline decoration-stone-400 underline-offset-2 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none sm:inline-flex dark:decoration-stone-600 dark:hover:text-stone-200"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard className="h-3 w-3" />
              Shortcuts (?)
            </button>
            {sourceHealth.total > 0 && (
              <button
                type="button"
                onClick={() => setHealthOpen(true)}
                className="rounded underline decoration-stone-400 underline-offset-2 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:decoration-stone-600 dark:hover:text-stone-200"
              >
                {sourceHealth.ok}/{sourceHealth.total} active
              </button>
            )}
          </div>
        </footer>
      </main>

      <FieldPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        fields={meta?.fields ?? []}
        selected={selectedFields}
        customFeeds={customFeeds}
        customFeedStatuses={customFeedStatuses}
        onChange={setSelectedFields}
        onAddCustomFeed={(url) => {
          setCustomFeedStatuses((prev) => ({ ...prev, [url]: { status: 'loading' } }));
          setCustomFeeds((prev) => [...prev, url]);
        }}
        onRemoveCustomFeed={(url) => {
          setCustomFeedStatuses((prev) => {
            const next = { ...prev };
            delete next[url];
            return next;
          });
          setCustomFeeds((prev) => prev.filter((u) => u !== url));
        }}
        onImportCustomFeeds={(urls) => {
          setCustomFeedStatuses((prev) => {
            const next = { ...prev };
            for (const url of urls) {
              if (!next[url]) next[url] = { status: 'loading' };
            }
            return next;
          });
          setCustomFeeds((prev) => [...new Set([...prev, ...urls])]);
        }}
        onExportBackup={exportBackup}
        onImportBackup={importBackup}
      />

      <SourceHealthModal
        open={healthOpen}
        meta={meta}
        onClose={() => setHealthOpen(false)}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <MuteModal
        open={muteOpen}
        mutedSources={mutedSources}
        mutedKeywords={mutedKeywords}
        onUnmuteSource={(src) => setMutedSources((prev) => prev.filter((s) => s !== src))}
        onAddKeyword={(kw) =>
          setMutedKeywords((prev) =>
            prev.some((k) => k.toLowerCase() === kw.toLowerCase()) ? prev : [...prev, kw]
          )
        }
        onRemoveKeyword={(kw) => setMutedKeywords((prev) => prev.filter((k) => k !== kw))}
        onClearAll={() => {
          setMutedSources([]);
          setMutedKeywords([]);
        }}
        onClose={() => setMuteOpen(false)}
      />

      <ArticleModal
        article={openArticle}
        fieldMap={fieldMap}
        copied={openArticle !== null && copiedId === openArticle.id}
        saved={openArticle !== null && savedSet.has(openArticle.id)}
        hasPrev={openIndex > 0}
        hasNext={openIndex >= 0 && openIndex < modalList.length - 1}
        nowMs={nowMs}
        onPrev={() => {
          const next = modalList[openIndex - 1];
          if (next) {
            markRead(next.id);
            setOpenArticle(next);
          }
        }}
        onNext={() => {
          const next = modalList[openIndex + 1];
          if (next) {
            markRead(next.id);
            setOpenArticle(next);
          }
        }}
        onToggleSave={() => openArticle && toggleSave(openArticle)}
        onCopy={() => openArticle && copyLink(openArticle.id, openArticle.url)}
        onClose={() => setOpenArticle(null)}
      />

      {toast && (
        <Toast
          message={toast.message}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default App;
