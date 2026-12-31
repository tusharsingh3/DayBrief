export function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateFieldRssXml({ fieldId, label, items, updatedAt, siteUrl = 'https://daybrief.tushar-singh.com' }) {
  const safeSite = siteUrl.replace(/\/$/, '');
  const feedUrl = `${safeSite}/data/feeds/${encodeURIComponent(fieldId)}.xml`;
  const channelLink = `${safeSite}/?fields=${encodeURIComponent(fieldId)}`;
  const buildDate = Number.isFinite(Date.parse(updatedAt))
    ? new Date(updatedAt).toUTCString()
    : new Date().toUTCString();

  const itemXml = items.map((item) => {
    const pubMs = Date.parse(item.publishedAt);
    const pubDate = Number.isFinite(pubMs) ? new Date(pubMs).toUTCString() : buildDate;
    const desc = item.whyItMatters || item.summary || '';
    const prioPrefix =
      item.priority === 'critical'
        ? '[CRITICAL] '
        : item.priority === 'high'
          ? '[HIGH] '
          : '';
    return [
      '    <item>',
      `      <title>${escapeXml(prioPrefix + item.title)}</title>`,
      `      <link>${escapeXml(item.url)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(item.url)}</guid>`,
      `      <pubDate>${pubDate}</pubDate>`,
      `      <source url="${escapeXml(item.url)}">${escapeXml(item.source)}</source>`,
      ...(desc ? [`      <description>${escapeXml(desc)}</description>`] : []),
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(`DayBrief — ${label}`)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeXml(`Curated, deduplicated rolling news feed for ${label} from DayBrief.`)}</description>`,
    '    <language>en</language>',
    `    <lastBuildDate>${buildDate}</lastBuildDate>`,
    ...itemXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}
