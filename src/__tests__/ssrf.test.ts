import { describe, expect, it } from 'vitest';
import {
  isBlockedHostname,
  isPrivateOrReservedIp,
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
      '192.168.1.1',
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
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.1',
      '2002:7f00:1::',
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
