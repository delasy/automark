export const SEARCH_URL = "https://api.context.dev/v1/search";

interface WebResultAnswer {
  url: string;
  title: string;
  description: string;
  published_at: string | null;
  entities: unknown[];
}

export function webResult(url: string, data: Partial<WebResultAnswer> = {}): WebResultAnswer {
  return {
    url,
    title: "Invented page",
    description: "Invented summary",
    published_at: "2026-12-20T10:00:00.000Z",
    entities: [],
    ...data,
  };
}
