/**
 * Course-page content extraction — shared by the browser (no longer used for
 * retrieval, but kept for parity) and the Netlify server reader.
 *
 * Extraction priority:
 * 1. JSON-LD Schema.org Course
 * 2. Open Graph metadata
 * 3. HTML <title> / meta description
 * 4. Semantic headings
 *
 * Syllabus-vs-marketing distinction: headings are scanned for module/lesson/
 * week vocabulary; a marketing page is never labelled a syllabus.
 */

export const COURSE_SYLLABUS_MARKERS =
  /\b(module|lesson|week|unit|chapter|part \d|topic|session|assignment|lab \d|course outline|syllabus)\b/i;

export type ExtractedPageContent = {
  title: string | null;
  description: string | null;
  provider: string | null;
  hasStructuredData: boolean;
  headings: string[];
  language: string | null;
};



/** Parse JSON-LD blocks and return Schema.org Course objects when present. */
export function extractJsonLdCourses(html: string): Record<string, unknown>[] {
  const courses: Record<string, unknown>[] = [];
  const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      const items = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && '@graph' in (parsed as Record<string, unknown>)
          ? ((parsed as Record<string, unknown>)['@graph'] as unknown[])
          : [parsed];
      for (const item of items) {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const type = obj['@type'];
          const types = Array.isArray(type) ? type : [type];
          if (types.some((t) => typeof t === 'string' && /course/i.test(t))) {
            courses.push(obj);
          }
        }
      }
    } catch {
      // Malformed JSON-LD is ignored — other signals still apply.
    }
  }
  return courses;
}

export function jsonLdText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj['name'] === 'string') return obj['name'].trim() || null;
    if (typeof obj['@value'] === 'string') return obj['@value'].trim() || null;
  }
  return null;
}

export function extractMetaContent(html: string, property: string): string | null {
  const re = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    'i',
  );
  const alt = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    'i',
  );
  const m = html.match(re) ?? html.match(alt);
  return m ? decodeHtmlEntities(m[1].trim()) || null : null;
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function extractTitle(html: string): string | null {
  const og = extractMetaContent(html, 'og:title');
  if (og) return og;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const raw = decodeHtmlEntities(m[1].trim());
    // Strip common provider suffixes ("| Coursera", " | Udemy" etc.)
    return raw.split(/\s+[|–-]\s+/)[0].trim() || null;
  }
  return null;
}

export function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const text = decodeHtmlEntities(match[1].replace(/<[^>]*>/g, '').trim());
    if (text && text.length > 2 && text.length < 200 && !headings.includes(text)) {
      headings.push(text);
    }
  }
  return headings.slice(0, 40);
}

export function extractLanguage(html: string): string | null {
  const m = html.match(/<html[^>]*lang=["']([a-zA-Z-]+)["']/i);
  return m ? m[1] : null;
}

/**
 * Decide whether extracted headings look like a syllabus (module/lesson/
 * week/task vocabulary) rather than generic marketing headings.
 */
export function looksLikeSyllabus(headings: string[]): boolean {
  const syllabusMarkers =
    /\b(module|lesson|week|unit|chapter|part \d|topic|session|assignment|lab \d|course outline|syllabus)\b/i;
  const matched = headings.filter((h) => syllabusMarkers.test(h));
  return matched.length >= 2;
}



/** Extract course page content from raw HTML (untrusted input). */
export function extractPageContent(html: string): ExtractedPageContent {
  const jsonLdCourses = extractJsonLdCourses(html);
  const primary = jsonLdCourses[0];

  let title = extractMetaContent(html, 'og:title') ?? extractTitle(html);
  let description =
    extractMetaContent(html, 'og:description') ?? extractMetaContent(html, 'description');
  let language = extractLanguage(html);
  let provider: string | null = null;

  if (primary) {
    const ldTitle = jsonLdText(primary['name']);
    const ldDescription = jsonLdText(primary['description']);
    if (ldTitle) title = ldTitle;
    if (ldDescription) description = ldDescription;
    const ldProvider = jsonLdText(primary['provider']);
    if (ldProvider) provider = ldProvider;
    const inLanguage = primary['inLanguage'];
    if (!language && typeof inLanguage === 'string') language = inLanguage;
  }

  return {
    title,
    description,
    provider,
    hasStructuredData: Boolean(primary),
    headings: extractHeadings(html),
    language,
  };
}
