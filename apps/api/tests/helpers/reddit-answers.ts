export const SCRAPE_URL = "https://api.context.dev/v1/web/scrape";

interface RedditPostAnswer {
  id: string;
  title: string;
  body: string | null;
  url: string;
  author: string | null;
  posted_at: string;
  removed_by: string | null;
  score: number;
}

export function redditPost(id: string, data: Partial<RedditPostAnswer> = {}): RedditPostAnswer {
  return {
    id,
    title: `Invented post ${id}`,
    body: null,
    url: `https://www.reddit.com/r/invented/comments/${id}/`,
    author: "Robin_Invented",
    posted_at: "2026-12-20T10:00:00.000Z",
    removed_by: null,
    score: 1,
    ...data,
  };
}
