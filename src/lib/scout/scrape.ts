/**
 * Website scraping for enrichment: fetch the homepage plus likely About/Contact
 * pages, extract visible text. Compliance:
 *  - clear, identifiable User-Agent
 *  - short timeout; skip sites that block automated access rather than working around them
 *  - polite delay between requests
 */

const USER_AGENT =
  'ScoutProspectingBot/1.0 (+https://example.com/scout; business-contact-discovery)';
const FETCH_TIMEOUT_MS = 8000;
const MAX_PAGES = 3; // homepage + up to 2 About/Contact pages
const MAX_TEXT_CHARS = 20_000; // keeps enrichment token cost bounded
const REQUEST_DELAY_MS = 600;

export interface ScrapeResult {
  text: string;
  pages: string[];
}

export async function scrapeSite(website: string): Promise<ScrapeResult | null> {
  let origin: string;
  try {
    origin = new URL(website).origin;
  } catch {
    return null;
  }

  const home = await fetchPage(website);
  if (!home) return null; // blocked, errored, or non-HTML — skip per compliance.

  const pagesFetched = [website];
  const parts = [htmlToText(home)];

  const links = findAboutContactLinks(home, origin).slice(0, MAX_PAGES - 1);
  for (const link of links) {
    await sleep(REQUEST_DELAY_MS);
    const html = await fetchPage(link);
    if (html) {
      pagesFetched.push(link);
      parts.push(htmlToText(html));
    }
  }

  const text = parts.join('\n\n').slice(0, MAX_TEXT_CHARS).trim();
  if (!text) return null;
  return { text, pages: pagesFetched };
}

/** Fetches a single URL, returning HTML or null if blocked / non-HTML / errored. */
async function fetchPage(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null; // 403/401/etc. — site blocks bots; skip.
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html')) return null;
    return await res.text();
  } catch {
    return null; // timeout / network error — skip.
  } finally {
    clearTimeout(timer);
  }
}

/** Extracts About/Contact page URLs from homepage anchors. */
function findAboutContactLinks(html: string, origin: string): string[] {
  const found = new Set<string>();
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const href = match[1];
    const label = match[2].toLowerCase();
    const hint = `${href.toLowerCase()} ${label}`;
    if (!/about|contact|team|our-story|meet/.test(hint)) continue;
    const abs = toAbsolute(href, origin);
    if (abs) found.add(abs);
  }
  return [...found];
}

function toAbsolute(href: string, origin: string): string | null {
  try {
    const url = new URL(href, origin);
    // Stay on the same site; skip mailto/tel/anchors.
    if (url.origin !== origin) return null;
    if (!/^https?:$/.test(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Strips scripts/styles/tags and collapses whitespace to visible text. */
function htmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#?\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
