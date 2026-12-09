export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  provider: "brave" | "serper" | "tavily" | "duckduckgo" | "semantic_scholar";
}

/**
 * Free-first live web search aggregator.
 * Uses free-tier APIs when keys are configured (Brave / Serper / Tavily),
 * and falls back to zero-key DuckDuckGo HTML + Semantic Scholar open API.
 */
export async function searchLiveWeb(query: string, maxResults = 4): Promise<WebSearchResult[]> {
  const cleanQuery = query.trim().slice(0, 180);
  if (!cleanQuery) return [];

  const results: WebSearchResult[] = [];
  const tasks: Array<Promise<WebSearchResult[]>> = [];

  if (process.env.BRAVE_SEARCH_API_KEY) {
    tasks.push(searchBrave(cleanQuery, maxResults));
  }
  if (process.env.SERPER_API_KEY) {
    tasks.push(searchSerper(cleanQuery, maxResults));
  }
  if (process.env.TAVILY_API_KEY) {
    tasks.push(searchTavily(cleanQuery, maxResults));
  }

  // Always include zero-key free providers when no paid/keyed search provider is configured
  if (tasks.length === 0) {
    tasks.push(searchDuckDuckGoHtml(cleanQuery, maxResults));
  }
  // Always include Semantic Scholar open scholarly search (free, no key needed)
  tasks.push(searchSemanticScholar(cleanQuery, 2));

  const settled = await Promise.all(tasks);
  const seenUrls = new Set<string>();
  for (const batch of settled) {
    for (const item of batch) {
      if (!item.url || seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      results.push(item);
    }
  }
  return results.slice(0, maxResults + 2);
}

async function searchBrave(query: string, count: number): Promise<WebSearchResult[]> {
  try {
    const r = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`,
      {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY || "",
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!r.ok) return [];
    const data = await r.json();
    const items = (data?.web?.results || []) as Array<{ title?: string; url?: string; description?: string }>;
    return items
      .filter((x) => x.url && (x.description || x.title))
      .map((x) => ({
        title: String(x.title || x.url),
        url: String(x.url),
        snippet: String(x.description || "").replace(/<[^>]+>/g, " ").trim(),
        provider: "brave" as const,
      }));
  } catch {
    return [];
  }
}

async function searchSerper(query: string, count: number): Promise<WebSearchResult[]> {
  try {
    const r = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": process.env.SERPER_API_KEY || "",
      },
      body: JSON.stringify({ q: query, num: count }),
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const organic = (data?.organic || []) as Array<{ title?: string; link?: string; snippet?: string }>;
    return organic
      .filter((x) => x.link && x.snippet)
      .map((x) => ({
        title: String(x.title || x.link),
        url: String(x.link),
        snippet: String(x.snippet || ""),
        provider: "serper" as const,
      }));
  } catch {
    return [];
  }
}

async function searchTavily(query: string, count: number): Promise<WebSearchResult[]> {
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query,
        max_results: count,
        search_depth: "basic",
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const items = (data?.results || []) as Array<{ title?: string; url?: string; content?: string }>;
    return items
      .filter((x) => x.url && x.content)
      .map((x) => ({
        title: String(x.title || x.url),
        url: String(x.url),
        snippet: String(x.content || "").slice(0, 1200),
        provider: "tavily" as const,
      }));
  } catch {
    return [];
  }
}

async function searchDuckDuckGoHtml(query: string, count: number): Promise<WebSearchResult[]> {
  try {
    const r = await fetch("https://html.duckduckgo.com/html/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (compatible; CheckerAI/2.0)",
      },
      body: `q=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return [];
    const html = await r.text();
    const out: WebSearchResult[] = [];
    const blocks = html.split(/class="result results_links/g).slice(1);
    for (const block of blocks) {
      if (out.length >= count) break;
      const linkMatch = block.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
      const snipMatch = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>/);
      if (!linkMatch) continue;
      let href = linkMatch[1];
      const uddg = href.match(/uddg=([^&]+)/);
      if (uddg) href = decodeURIComponent(uddg[1]);
      if (!href.startsWith("http")) continue;
      const title = linkMatch[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const snippet = (snipMatch?.[1] || snipMatch?.[2] || "")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
      if (title && snippet.length > 20) {
        out.push({ title, url: href, snippet, provider: "duckduckgo" });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function searchSemanticScholar(query: string, count: number): Promise<WebSearchResult[]> {
  try {
    const r = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${count}&fields=title,url,abstract,year`,
      {
        headers: { "User-Agent": "CheckerAI/2.0" },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!r.ok) return [];
    const data = await r.json();
    const papers = (data?.data || []) as Array<{ title?: string; url?: string; abstract?: string }>;
    return papers
      .filter((p) => p.title && p.abstract && p.abstract.length > 60)
      .map((p) => ({
        title: `Semantic Scholar: ${String(p.title).slice(0, 180)}`,
        url: String(p.url || "https://www.semanticscholar.org"),
        snippet: String(p.abstract || "").slice(0, 2000),
        provider: "semantic_scholar" as const,
      }));
  } catch {
    return [];
  }
}
