import { describe, expect, it, beforeEach } from 'vitest';
import handler, {
  consumeRateLimit,
  getClientIp,
  isBlockedHostname,
  isPrivateOrReservedIp,
  resetRateLimitBuckets,
  validateTargetUrl,
} from '../../api/rss';

describe('SSRF protections in api/rss.ts', () => {
  it('blocks private, loopback, link-local, CGNAT, and reserved IPv4 addresses', () => {
    const blocked = [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '100.127.255.254',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.254',
      '192.0.0.1',
      '192.0.2.1',
      '192.88.99.1',
      '192.168.1.1',
      '198.51.100.1',
      '203.0.113.1',
      '224.0.0.1',
      '240.0.0.1',
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
  });

  it('blocks loopback, ULA, link-local, unspecified, and IPv4-mapped IPv6 addresses', () => {
    const blocked = [
      '::',
      '::1',
      '::93.184.216.34',
      'fe80::1',
      'fec0::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.1',
      '::ffff:0:127.0.0.1',
      '64:ff9b:1::1',
      '64:ff9b::127.0.0.1',
      '2002:7f00:1::',
      '2002:5db8:d822::1',
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
  });

  it('allows public IPv4 and IPv6 addresses', () => {
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('blocks local, internal, trailing-dot, and metadata hostnames', () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('localhost.')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);
    expect(isBlockedHostname('service.local')).toBe(true);
    expect(isBlockedHostname('[::ffff:7f00:1]')).toBe(true);
  });

  it('rejects disallowed ports, protocols, and credentials', async () => {
    expect((await validateTargetUrl('ftp://example.com/feed.xml')).ok).toBe(false);
    expect((await validateTargetUrl('http://example.com:8080/feed.xml')).ok).toBe(false);
    expect((await validateTargetUrl('https://user:pass@example.com/feed.xml')).ok).toBe(false);
    expect((await validateTargetUrl('http://localhost./rss')).ok).toBe(false);
    expect((await validateTargetUrl('http://[::ffff:7f00:1]/')).ok).toBe(false);
  });
});

describe('Rate limiting and client IP extraction in api/rss.ts', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it('prefers trusted proxy headers over leftmost x-forwarded-for', () => {
    expect(
      getClientIp({
        query: {},
        headers: {
          'x-real-ip': '203.0.113.10',
          'x-forwarded-for': '198.51.100.1, 203.0.113.10',
        },
      }),
    ).toBe('203.0.113.10');

    expect(
      getClientIp({
        query: {},
        headers: {
          'x-forwarded-for': '198.51.100.99, 203.0.113.20',
        },
      }),
    ).toBe('203.0.113.20');
  });

  it('enforces per-IP rate limits and returns 429 with headers', async () => {
    const now = Date.now();
    for (let i = 0; i < 30; i++) {
      expect(consumeRateLimit('rss:203.0.113.5', now).allowed).toBe(true);
    }
    const blocked = consumeRateLimit('rss:203.0.113.5', now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(60);

    const headers: Record<string, string> = {};
    let statusCode = 200;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      setHeader(k: string, v: string) {
        headers[k.toLowerCase()] = v;
      },
      json() {},
    };
    await handler(
      { method: 'GET', query: { url: 'https://example.com/feed.xml' }, headers: { 'x-real-ip': '203.0.113.5' } },
      res,
    );
    expect(statusCode).toBe(429);
    expect(headers['retry-after']).toBe('60');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-ratelimit-limit']).toBe('30');
    expect(headers['x-ratelimit-remaining']).toBe('0');
  });

  it('omits per-IP rate-limit headers on publicly cacheable 200 responses and cancels redirect streams', async () => {
    const cancelSpy = { called: false };
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes('redirect-start')) {
        const body = new ReadableStream({
          start() {},
          cancel() {
            cancelSpy.called = true;
          },
        });
        return new Response(body, {
          status: 302,
          headers: { Location: 'https://93.184.216.34/final.xml' },
        });
      }
      const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>OK Feed</title></channel></rss>`;
      return new Response(xml, {
        status: 200,
        headers: { 'Content-Type': 'application/rss+xml' },
      });
    };

    try {
      const headers: Record<string, string> = {};
      let statusCode = 0;
      let payload: unknown = null;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        setHeader(k: string, v: string) {
          headers[k.toLowerCase()] = v;
        },
        json(body: unknown) {
          payload = body;
        },
      };

      await handler(
        {
          method: 'GET',
          query: { url: 'https://93.184.216.34/redirect-start' },
          headers: { 'x-real-ip': '203.0.113.8' },
        },
        res,
      );

      expect(statusCode).toBe(200);
      expect(cancelSpy.called).toBe(true);
      expect(headers['cache-control']).toContain('public');
      expect(headers['x-ratelimit-limit']).toBeUndefined();
      expect(headers['x-ratelimit-remaining']).toBeUndefined();
      expect(headers['x-ratelimit-reset']).toBeUndefined();
      expect(payload).toEqual({ source: 'OK Feed', items: [] });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
