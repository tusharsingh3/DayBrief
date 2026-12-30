import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  Download,
  EyeOff,
  Keyboard,
  Layers,
  Link2,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sun,
  VolumeX,
  X,
} from 'lucide-react';
import { ArticleModal } from './components/ArticleModal';
import { BriefCard, type BriefOption } from './components/BriefCard';
import { FieldPickerModal } from './components/FieldPickerModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MuteModal } from './components/MuteModal';
import { PriorityBadge } from './components/PriorityBadge';
import { SourceHealthModal } from './components/SourceHealthModal';
import { SponsorCard, type SponsorItem } from './components/SponsorCard';
import type { Article, FieldBrief, FieldFeed, MetaData, SortMode } from './types';
import {
  formatRelativeTime,
  loadJsonStorage,
  saveJsonStorage,
} from './utils';

const STORAGE_FIELDS = 'daybrief:fields';
const STORAGE_READ = 'daybrief:read';
const STORAGE_SAVED = 'daybrief:saved';
const STORAGE_CUSTOM_FEEDS = 'daybrief:customFeeds';
const STORAGE_THEME = 'daybrief:theme';
const STORAGE_MUTED_SOURCES = 'daybrief:mutedSources';
const STORAGE_MUTED_KEYWORDS = 'daybrief:mutedKeywords';

function getInitialFields(meta: MetaData): string[] {
  const valid = new Set(meta.fields.map((f) => f.id));
  const urlParam = new URLSearchParams(window.location.search).get('fields');
  if (urlParam) {
    const fromUrl = urlParam.split(',').map((s) => s.trim()).filter((id) => valid.has(id));
    if (fromUrl.length > 0) return fromUrl;
  }
  const stored = loadJsonStorage<string[]>(STORAGE_FIELDS, []).filter((id) => valid.has(id));
  if (stored.length > 0) return stored;
  return meta.defaultFields.filter((id) => valid.has(id));
}

export function App() {
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [feeds, setFeeds] = useState<Record<string, Article[]>>({});
  const [briefs, setBriefs] = useState<Record<string, FieldBrief | undefined>>({});
  const [customFeeds, setCustomFeeds] = useState<string[]>(() =>
    loadJsonStorage<string[]>(STORAGE_CUSTOM_FEEDS, [])
  );
  const [customArticles, setCustomArticles] = useState<Article[]>([]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [activeFilterField, setActiveFilterField] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('latest');
  const [highOnly, setHighOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [muteOpen, setMuteOpen] = useState(false);
  const [mutedSources, setMutedSources] = useState<string[]>(() =>
    loadJsonStorage<string[]>(STORAGE_MUTED_SOURCES, [])
  );
  const [mutedKeywords, setMutedKeywords] = useState<string[]>(() =>
    loadJsonStorage<string[]>(STORAGE_MUTED_KEYWORDS, [])
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readIds, setReadIds] = useState<string[]>(() => loadJsonStorage<string[]>(STORAGE_READ, []));
  const [savedArticles, setSavedArticles] = useState<Article[]>(() =>
    loadJsonStorage<Article[]>(STORAGE_SAVED, [])
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [dark, setDark] = useState<boolean>(() => {
    const stored = loadJsonStorage<string | null>(STORAGE_THEME, null);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    saveJsonStorage(STORAGE_CUSTOM_FEEDS, customFeeds);
    if (customFeeds.length === 0) {
      setCustomArticles([]);
      return;
    }
    Promise.allSettled(
      customFeeds.map(async (url) => {
        const res = await fetch(`/api/rss?url=${encodeURIComponent(url)}`);
        if (!res.ok) return [] as Article[];
        const json = (await res.json()) as { items?: Article[] };
        return json.items ?? [];
      })
    ).then((results) => {
      const merged: Article[] = [];
      for (const r of results) {
        if (r.status === 'fulfilled') merged.push(...r.value);
      }
      setCustomArticles(merged);
    });
  }, [customFeeds]);

  useEffect(() => {
    fetch('/data/meta.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load feed index (${res.status})`);
        return res.json() as Promise<MetaData>;
      })
      .then((data) => {
        setMeta(data);
        setSelectedFields(getInitialFields(data));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load feeds');
        setLoading(false);
      });

    fetch('/sponsors.json')
      .then((res) => (res.ok ? (res.json() as Promise<SponsorItem[]>) : []))
      .then((items) => setSponsors(Array.isArray(items) ? items : []))
      .catch(() => setSponsors([]));
  }, []);

  useEffect(() => {
    if (!meta || selectedFields.length === 0) return;

    saveJsonStorage(STORAGE_FIELDS, selectedFields);
    const params = new URLSearchParams(window.location.search);
    params.set('fields', selectedFields.join(','));
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', nextUrl);

    if (
      activeFilterField !== 'all' &&
      activeFilterField !== 'custom' &&
      !selectedFields.includes(activeFilterField)
    ) {
      setActiveFilterField('all');
    }

    const missing = selectedFields.filter((id) => !(id in feeds));
    if (missing.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all(
      missing.map(async (id) => {
        const res = await fetch(`/data/feeds/${id}.json`);
        if (!res.ok) return { id, items: [] as Article[], brief: undefined as FieldBrief | undefined };
        const json = (await res.json()) as FieldFeed;
        return { id, items: json.items, brief: json.brief };
      })
    )
      .then((results) => {
        setFeeds((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.id] = r.items;
          return next;
        });
        setBriefs((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.id] = r.brief;
          return next;
        });
      })
      .catch(() => {
        setError('Some feeds could not be loaded.');
      })
      .finally(() => setLoading(false));
  }, [meta, selectedFields, activeFilterField, feeds]);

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
      ok: all.filter((s) => s.ok).length,
      total: all.length,
    };
  }, [meta]);

  const { cutoff, isStaleSnapshot } = useMemo(() => {
    const windowMs = (meta?.windowHours ?? 24) * 3600 * 1000;
    const nowMs = Date.now();
    const updatedAtMs = meta?.updatedAt ? Date.parse(meta.updatedAt) : NaN;
    const stale = Number.isFinite(updatedAtMs) && nowMs - updatedAtMs >= windowMs;
    const anchorMs = stale ? updatedAtMs : nowMs;
    return {
      cutoff: anchorMs - windowMs,
      isStaleSnapshot: stale,
    };
  }, [meta?.updatedAt, meta?.windowHours]);

  const fieldsWithStories = useMemo(() => {
    const set = new Set<string>();
    for (const fieldId of selectedFields) {
      const list = feeds[fieldId] ?? [];
      if (list.some((item) => Date.parse(item.publishedAt) >= cutoff)) {
        set.add(fieldId);
      }
    }
    return set;
  }, [selectedFields, feeds, cutoff]);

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

    const deduped = new Map<string, Article>();

    const includeCustom =
      customArticles.length > 0 &&
      (activeFilterField === 'all' || activeFilterField === 'custom');

    const targets =
      activeFilterField === 'custom'
        ? []
        : activeFilterField === 'all'
          ? selectedFields
          : [activeFilterField];

    for (const fieldId of targets) {
      for (const item of feeds[fieldId] ?? []) {
        if (Date.parse(item.publishedAt) < cutoff) continue;
        const existing = deduped.get(item.url);
        if (!existing) {
          deduped.set(item.url, { ...item, fields: [fieldId] });
        } else {
          const mergedFields = existing.fields.includes(fieldId)
            ? existing.fields
            : [...existing.fields, fieldId];
          deduped.set(item.url, {
            ...existing,
            fields: mergedFields,
            score: Math.max(existing.score, item.score),
            commentsUrl: existing.commentsUrl || item.commentsUrl,
            relatedSources: existing.relatedSources ?? item.relatedSources,
          });
        }
      }
    }

    if (includeCustom) {
      for (const item of customArticles) {
        if (Date.parse(item.publishedAt) < cutoff) continue;
        if (!deduped.has(item.url)) {
          deduped.set(item.url, { ...item, fields: ['custom'] });
        }
      }
    }

    let list = [...deduped.values()];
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
          Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      );
    } else if (sort === 'top') {
      list.sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    } else {
      list.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    }

    return list;
  }, [
    savedOnly,
    savedArticles,
    feeds,
    customArticles,
    selectedFields,
    activeFilterField,
    search,
    sort,
    highOnly,
    unreadOnly,
    readSet,
    mutedSources,
    mutedKeywords,
    cutoff,
  ]);

  const unreadCount = useMemo(
    () => articles.filter((a) => !readSet.has(a.id)).length,
    [articles, readSet]
  );

  const muteCount = mutedSources.length + mutedKeywords.length;

  const openIndex = useMemo(
    () => (openArticleId ? articles.findIndex((a) => a.id === openArticleId) : -1),
    [openArticleId, articles]
  );
  const openArticle = openIndex >= 0 ? articles[openIndex] : null;

  const markRead = useCallback(
    (id: string) => {
      setReadIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev.slice(-499), id];
        saveJsonStorage(STORAGE_READ, next);
        return next;
      });
    },
    []
  );

  const toggleSave = useCallback((article: Article) => {
    setSavedArticles((prev) => {
      const exists = prev.some((a) => a.id === article.id);
      const next = exists ? prev.filter((a) => a.id !== article.id) : [article, ...prev];
      saveJsonStorage(STORAGE_SAVED, next);
      return next;
    });
  }, []);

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

  const muteSource = useCallback((source: string) => {
    setMutedSources((prev) =>
      prev.some((s) => s.toLowerCase() === source.toLowerCase()) ? prev : [...prev, source]
    );
  }, []);

  const exportOpml = () => {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const fieldOutlines = selectedFields.map((id) => {
      const label = fieldMap.get(id) ?? id;
      const htmlUrl = `${window.location.origin}/?fields=${encodeURIComponent(id)}`;
      return `      <outline text="${esc(label)}" title="${esc(label)}" type="link" htmlUrl="${esc(htmlUrl)}" />`;
    });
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
      '    <outline text="DayBrief Fields" title="DayBrief Fields">',
      ...fieldOutlines,
      '    </outline>',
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
    URL.revokeObjectURL(url);
  };

  const exportSavedMarkdown = () => {
    const lines = [
      `# DayBrief Saved Stories (${new Date().toLocaleDateString()})`,
      '',
      ...savedArticles.map(
        (a) => `- [${a.title}](${a.url}) — *${a.source}* (${(a.priority ?? 'normal').toUpperCase()})`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'daybrief-saved.md';
    link.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (openArticle || pickerOpen || healthOpen || shortcutsOpen || muteOpen) return;
    const onKey = (e: KeyboardEvent) => {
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
      } else if (e.key === 'Enter' && focusedIndex >= 0 && articles[focusedIndex]) {
        e.preventDefault();
        const item = articles[focusedIndex];
        markRead(item.id);
        setOpenArticleId(item.id);
      } else if (e.key.toLowerCase() === 'm' && focusedIndex >= 0 && articles[focusedIndex]) {
        markRead(articles[focusedIndex].id);
      } else if (e.key.toLowerCase() === 's' && focusedIndex >= 0 && articles[focusedIndex]) {
        toggleSave(articles[focusedIndex]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [articles, focusedIndex, openArticle, pickerOpen, healthOpen, shortcutsOpen, muteOpen, markRead, toggleSave]);

  const copyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // clipboard unavailable
    }
  };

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

  const briefOptions = useMemo<BriefOption[]>(() => {
    if (savedOnly) return [];
    const isFreshBrief = (id: string, b?: FieldBrief): b is FieldBrief => {
      if (!b || !fieldsWithStories.has(id)) return false;
      const genMs = Date.parse(b.generatedAt);
      return Number.isFinite(genMs) && genMs >= cutoff;
    };

    if (activeFilterField !== 'all' && activeFilterField !== 'custom') {
      const b = briefs[activeFilterField];
      return isFreshBrief(activeFilterField, b)
        ? [{ id: activeFilterField, label: fieldMap.get(activeFilterField) ?? activeFilterField, brief: b }]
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
  }, [savedOnly, activeFilterField, selectedFields, briefs, fieldMap, fieldsWithStories, cutoff]);

  const activeSponsor = useMemo(() => {
    if (savedOnly) return null;
    return sponsors.find((s) => {
      if (!s.active) return false;
      if (!s.fields || s.fields.length === 0) return true;
      if (activeFilterField !== 'all' && activeFilterField !== 'custom') {
        return s.fields.includes(activeFilterField);
      }
      return s.fields.some((f) => selectedFields.includes(f));
    }) ?? null;
  }, [savedOnly, sponsors, activeFilterField, selectedFields]);

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-md dark:border-stone-800/80 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-2.5">
            <a href="/" className="font-display text-3xl leading-none tracking-tight">
              DayBrief
            </a>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              {meta?.windowHours ?? 24}H
            </span>
            {meta?.updatedAt && (
              <span className="hidden text-xs text-stone-400 sm:inline dark:text-stone-500">
                Updated {formatRelativeTime(meta.updatedAt)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter… (/)"
                className="w-36 rounded-lg border border-stone-200 bg-white py-1.5 pr-2.5 pl-8 text-xs transition outline-none focus:w-48 focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:focus:border-stone-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                savedOnly
                  ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
              title="Saved stories"
            >
              <Bookmark className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current' : ''}`} />
              <span className="hidden sm:inline">Saved</span>
              {savedArticles.length > 0 && (
                <span className="tabular-nums opacity-70">{savedArticles.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={copyShareView}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              title="Copy shareable link for your selected fields"
            >
              {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copiedShare ? 'Copied' : 'Share'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 border-t border-stone-200/60 px-4 py-2 sm:px-6 dark:border-stone-800/60">
          <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto">
            {savedOnly ? (
              <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                <span className="font-semibold">Saved stories</span>
                {savedArticles.length > 0 && (
                  <button
                    type="button"
                    onClick={exportSavedMarkdown}
                    className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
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
                  onClick={() => setActiveFilterField('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                    activeFilterField === 'all'
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                      : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
                  }`}
                >
                  All
                </button>

                {selectedFields.map((id) => {
                  const active = activeFilterField === id;
                  return (
                    <div
                      key={id}
                      className={`group flex shrink-0 items-center rounded-full text-xs font-medium transition ${
                        active
                          ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                          : 'bg-stone-200/60 text-stone-700 hover:bg-stone-200 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveFilterField(active ? 'all' : id)}
                        className="py-1 pr-2 pl-3"
                      >
                        {fieldMap.get(id) ?? id}
                      </button>
                      {(selectedFields.length > 1 || customFeeds.length > 0) && (
                        <button
                          type="button"
                          onClick={() => removeSelectedField(id)}
                          className={`pr-2 opacity-50 transition hover:opacity-100 ${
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
                    onClick={() => setActiveFilterField(activeFilterField === 'custom' ? 'all' : 'custom')}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                      activeFilterField === 'custom'
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'bg-stone-200/60 text-stone-700 hover:bg-stone-200 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    Custom
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-500 hover:text-stone-900 dark:border-stone-700 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-100"
                >
                  <Plus className="h-3 w-3" />
                  Fields
                </button>
              </>
            )}
          </div>

          {!savedOnly && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  unreadOnly
                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
                title="Show only unread stories (u)"
              >
                Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </button>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="hidden items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-500 transition hover:text-stone-900 sm:inline-flex dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                  title="Mark all visible stories as read"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setMuteOpen(true)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  muteCount > 0
                    ? 'border-stone-400 bg-stone-200/70 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100'
                    : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
                title="Muted sources and keywords"
              >
                <VolumeX className="h-3.5 w-3.5" />
                {muteCount > 0 && <span className="tabular-nums">{muteCount}</span>}
              </button>

              <button
                type="button"
                onClick={() => setHighOnly((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  highOnly
                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
                title="Show only Critical and High priority stories"
              >
                High+
              </button>

              <div className="flex items-center rounded-lg border border-stone-200 bg-white p-0.5 text-xs dark:border-stone-800 dark:bg-stone-900">
                {(['latest', 'top', 'priority'] as SortMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSort(mode)}
                    className={`rounded-md px-2 py-1 font-medium capitalize transition ${
                      sort === mode
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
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
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter stories…"
            className="w-full rounded-lg border border-stone-200 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:focus:border-stone-600"
          />
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {isStaleSnapshot && meta?.updatedAt && !savedOnly && !loading && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Feed updates are delayed (last updated {formatRelativeTime(meta.updatedAt)}). Showing the latest
              available {meta.windowHours}h snapshot.
            </span>
          </div>
        )}

        {briefOptions.length > 0 && !loading && (
          <BriefCard options={briefOptions} isStale={isStaleSnapshot} />
        )}

        {loading && !savedOnly ? (
          <div className="divide-y divide-stone-200/70 dark:divide-stone-800/70">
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
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {savedOnly
                ? 'No saved stories yet.'
                : `No stories found in the last ${meta?.windowHours ?? 24} hours.`}
            </p>
            {savedOnly ? (
              <button
                type="button"
                onClick={() => setSavedOnly(false)}
                className="mt-3 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-stone-100 dark:text-stone-900"
              >
                Back to feed
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setHighOnly(false);
                  setPickerOpen(true);
                }}
                className="mt-3 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-stone-100 dark:text-stone-900"
              >
                Adjust fields
              </button>
            )}
          </div>
        ) : (
          <ol className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
            {articles.map((item, idx) => {
              const isRead = readSet.has(item.id);
              const isSaved = savedSet.has(item.id);
              const isFocused = idx === focusedIndex;
              return (
                <Fragment key={item.id}>
                <li
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  className={`group -mx-2 rounded-lg px-2 py-4 transition ${
                    isFocused ? 'bg-stone-200/45 dark:bg-stone-800/40' : ''
                  } ${isRead ? 'opacity-55' : ''}`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      {item.source}
                    </span>
                    <span className="text-stone-300 dark:text-stone-700">·</span>
                    <time dateTime={item.publishedAt} title={new Date(item.publishedAt).toLocaleString()}>
                      {formatRelativeTime(item.publishedAt)}
                    </time>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFocusedIndex(idx);
                      markRead(item.id);
                      setOpenArticleId(item.id);
                    }}
                    className="text-left text-[16px] leading-snug font-semibold tracking-[-0.01em] text-stone-900 decoration-stone-300 underline-offset-4 transition hover:underline dark:text-stone-100 dark:decoration-stone-600"
                  >
                    {item.title}
                  </button>

                  {(item.whyItMatters || item.summary) && (
                    <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                      {item.whyItMatters || item.summary}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
                    <PriorityBadge priority={item.priority} />

                    {item.fields.map((fid) => (
                      <span
                        key={fid}
                        className="rounded-md bg-stone-200/70 px-1.5 py-0.5 font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-400"
                      >
                        {fieldMap.get(fid) ?? fid}
                      </span>
                    ))}

                    {item.relatedSources && item.relatedSources.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          markRead(item.id);
                          setOpenArticleId(item.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                      >
                        <Layers className="h-3 w-3" />
                        +{item.relatedSources.length} source{item.relatedSources.length > 1 ? 's' : ''}
                      </button>
                    )}

                    {item.score > 0 && (
                      <span className="text-stone-400 tabular-nums dark:text-stone-500">
                        {item.score} pts
                      </span>
                    )}

                    {item.commentsUrl && (
                      <a
                        href={item.commentsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-stone-400 transition hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300"
                      >
                        <MessageSquare className="h-3 w-3" />
                        Thread
                      </a>
                    )}

                    <div className="ml-auto flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => muteSource(item.source)}
                        className="inline-flex items-center gap-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300"
                        aria-label={`Mute ${item.source}`}
                        title={`Mute source: ${item.source}`}
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSave(item)}
                        className={`inline-flex items-center gap-1 transition ${
                          isSaved
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-stone-400 opacity-0 group-hover:opacity-100 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300'
                        }`}
                        aria-label={isSaved ? 'Remove bookmark' : 'Save story'}
                        title="Save (s)"
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => copyLink(item.id, item.url)}
                        className="inline-flex items-center gap-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300"
                        aria-label="Copy link"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </li>
                {activeSponsor && idx === Math.min(3, articles.length - 1) && (
                  <SponsorCard sponsor={activeSponsor} />
                )}
                </Fragment>
              );
            })}
          </ol>
        )}

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 py-6 text-xs text-stone-400 dark:border-stone-800/70 dark:text-stone-600">
          <span>
            {articles.length} stories · {selectedFields.length} fields ·{' '}
            {isStaleSnapshot ? `Snapshot ${meta?.windowHours ?? 24}h` : `Rolling ${meta?.windowHours ?? 24}h`}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={exportOpml}
              className="inline-flex items-center gap-1 underline decoration-stone-300 underline-offset-2 transition hover:text-stone-700 dark:decoration-stone-700 dark:hover:text-stone-300"
              title="Export selected fields & custom RSS feeds as OPML"
            >
              <Download className="h-3 w-3" />
              OPML
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden items-center gap-1 underline decoration-stone-300 underline-offset-2 transition hover:text-stone-700 sm:inline-flex dark:decoration-stone-700 dark:hover:text-stone-300"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard className="h-3 w-3" />
              Shortcuts (?)
            </button>
            {sourceHealth.total > 0 && (
              <button
                type="button"
                onClick={() => setHealthOpen(true)}
                className="underline decoration-stone-300 underline-offset-2 transition hover:text-stone-700 dark:decoration-stone-700 dark:hover:text-stone-300"
              >
                {sourceHealth.ok}/{sourceHealth.total} live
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
        onChange={setSelectedFields}
        onAddCustomFeed={(url) => setCustomFeeds((prev) => [...prev, url])}
        onRemoveCustomFeed={(url) => setCustomFeeds((prev) => prev.filter((u) => u !== url))}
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
        hasNext={openIndex >= 0 && openIndex < articles.length - 1}
        onPrev={() => {
          const next = articles[openIndex - 1];
          if (next) {
            markRead(next.id);
            setOpenArticleId(next.id);
          }
        }}
        onNext={() => {
          const next = articles[openIndex + 1];
          if (next) {
            markRead(next.id);
            setOpenArticleId(next.id);
          }
        }}
        onToggleSave={() => openArticle && toggleSave(openArticle)}
        onCopy={() => openArticle && copyLink(openArticle.id, openArticle.url)}
        onClose={() => setOpenArticleId(null)}
      />
    </div>
  );
}
export default App;
