// Web search through Tavily (https://docs.tavily.com), with the user's own key.
// Only the search words are sent, never the chat.

const SEARCH_URL = 'https://api.tavily.com/search';
export const SEARCH_HOST = 'api.tavily.com';
const TIMEOUT_MS = 20_000;
const MAX_RESULTS = 6;
/** Of each result's text, to keep the reply small. */
const MAX_CHARS = 1_200;

export interface WebResult {
  title: string;
  url: string;
  text: string;
  published?: string;
}

const PROBLEMS: Record<number, string> = {
  401: 'The web search key was refused. The user can check it in Settings → Web search.',
  429: 'Too many web searches at once. Try again in a minute.',
  432: 'The web search plan’s limit is used up for now. The user can check it at app.tavily.com.',
  433: 'The web search plan’s limit is used up for now. The user can check it at app.tavily.com.',
};

export async function searchWeb(apiKey: string, query: string, { news = false, recent }: { news?: boolean; recent?: string } = {}): Promise<WebResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetch(SEARCH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ query, max_results: MAX_RESULTS, topic: news ? 'news' : 'general', ...(recent && { time_range: recent }) }),
        signal: controller.signal,
      });
    } catch {
      throw new Error('Couldn’t reach the web search service. The phone may be offline.');
    }
    if (!response.ok) throw new Error(PROBLEMS[response.status] ?? `Web search failed (${response.status}).`);
    const body = (await response.json()) as { results?: { title?: string; url?: string; content?: string; published_date?: string | null }[] };
    return (body.results ?? [])
      .filter((result) => result.url)
      .map((result) => ({
        title: result.title ?? '',
        url: result.url!,
        text: (result.content ?? '').slice(0, MAX_CHARS),
        ...(result.published_date && { published: result.published_date }),
      }));
  } finally {
    clearTimeout(timer);
  }
}
