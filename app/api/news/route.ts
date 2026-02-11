import { NextResponse } from "next/server";

type NewsItem = {
  id: string;
  title: string;
  link: string;
  source: string;
  publishedAt: string;
};

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m?.[1]?.trim() || "";
}

function stripCdata(value: string): string {
  return value.replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "").trim();
}

function parseRss(xml: string, source: string): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  for (const block of blocks.slice(0, 20)) {
    const title = stripCdata(extractTag(block, "title"));
    const link = stripCdata(extractTag(block, "link"));
    const publishedAt = stripCdata(extractTag(block, "pubDate"));

    if (!title || !link) continue;

    items.push({
      id: `${source}-${Buffer.from(link).toString("base64").slice(0, 16)}`,
      title,
      link,
      source,
      publishedAt,
    });
  }

  return items;
}

export async function GET() {
  try {
    const feeds = [
      { url: "https://www.espn.com/espn/rss/news", source: "ESPN" },
      { url: "https://feeds.bbci.co.uk/sport/rss.xml", source: "BBC Sport" },
    ];

    const results = await Promise.all(
      feeds.map(async (f) => {
        try {
          const res = await fetch(f.url, { next: { revalidate: 600 } });
          if (!res.ok) return [] as NewsItem[];
          const xml = await res.text();
          return parseRss(xml, f.source);
        } catch {
          return [] as NewsItem[];
        }
      })
    );

    const merged = results.flat().slice(0, 30);
    return NextResponse.json(merged);
  } catch {
    return NextResponse.json([]);
  }
}
