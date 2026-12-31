import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';

const NOW_ISO = new Date().toISOString();

const MOCK_META = {
  updatedAt: NOW_ISO,
  windowHours: 24,
  defaultFields: ['ai-ml'],
  totalItems: 1,
  fields: [
    {
      id: 'ai-ml',
      label: 'AI & ML',
      group: 'Engineering',
      count: 1,
      feedUrl: '/data/feeds/ai-ml.xml',
      sources: [{ name: 'Hacker News', ok: true, count: 1 }],
    },
  ],
};

const MOCK_FEED = {
  fieldId: 'ai-ml',
  updatedAt: NOW_ISO,
  items: [
    {
      id: 'story-1',
      title: 'Test Unread Story Opens Modal',
      url: 'https://example.com/story-1',
      source: 'Hacker News',
      publishedAt: NOW_ISO,
      summary: 'A concise summary for testing.',
      excerpt: 'Detailed excerpt content.',
      score: 42,
      fields: ['ai-ml'],
      priority: 'high',
      priorityScore: 5,
    },
  ],
};

describe('App core flows', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/data/meta.json')) {
          return new Response(JSON.stringify(MOCK_META), { status: 200 });
        }
        if (url.includes('/data/feeds/ai-ml.json')) {
          return new Response(JSON.stringify(MOCK_FEED), { status: 200 });
        }
        if (url.includes('/sponsors.json')) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response('Not found', { status: 404 });
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('recovers gracefully when localStorage contains corrupt JSON types', async () => {
    localStorage.setItem('daybrief:saved', '{}');
    localStorage.setItem('daybrief:fields', '"not-an-array"');
    render(<App />);
    expect(await screen.findByText('Test Unread Story Opens Modal')).toBeInTheDocument();
  });

  it('opens ArticleModal even when clicking a story in Unread mode', async () => {
    render(<App />);
    const storyBtn = await screen.findByRole('button', { name: 'Test Unread Story Opens Modal' });

    const unreadBtn = screen.getByRole('button', { name: /^Unread/i });
    fireEvent.click(unreadBtn);
    expect(unreadBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(storyBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Detailed excerpt content.')).toBeInTheDocument();
    });
  });

  it('closes KeyboardShortcutsModal when pressing ? again', async () => {
    render(<App />);
    await screen.findByText('Test Unread Story Opens Modal');

    fireEvent.keyDown(window, { key: '?' });
    expect(await screen.findByRole('dialog', { name: /Keyboard shortcuts/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '?' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Keyboard shortcuts/i })).not.toBeInTheDocument();
    });
  });

  it('ignores keyboard shortcuts when Cmd or Ctrl modifier is held', async () => {
    render(<App />);
    await screen.findByText('Test Unread Story Opens Modal');

    const unreadBtn = screen.getByRole('button', { name: /^Unread/i });
    fireEvent.keyDown(window, { key: 'u', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'u', metaKey: true });
    expect(unreadBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows Undo toast when muting a source and restores it on Undo', async () => {
    render(<App />);
    await screen.findByText('Test Unread Story Opens Modal');

    fireEvent.click(screen.getByRole('button', { name: 'Mute Hacker News' }));
    expect(await screen.findByText('Muted Hacker News')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Test Unread Story Opens Modal')).toBeInTheDocument();
  });
});
