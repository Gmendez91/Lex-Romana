export interface YouTubeVideoItem {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  publishedAt: string;
}

export interface YouTubeFeedResult {
  channelUrl: string;
  status: 'ok' | 'unavailable';
  videos: YouTubeVideoItem[];
  note?: string;
}

const OFFICIAL_CHANNEL_URL = 'https://www.youtube.com/@elaletv2824';
let cachedFeed: { fetchedAt: number; data: YouTubeFeedResult } | null = null;
const CACHE_TTL_MS = 30 * 60 * 1000;

export async function fetchOfficialYouTubeVideos(): Promise<YouTubeFeedResult> {
  if (cachedFeed && Date.now() - cachedFeed.fetchedAt < CACHE_TTL_MS) {
    return cachedFeed.data;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const channelRes = await fetch(OFFICIAL_CHANNEL_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'LexRomanaLibrary/1.0',
        Accept: 'text/html',
      },
    });
    clearTimeout(timer);

    if (!channelRes.ok) {
      const fallback: YouTubeFeedResult = {
        channelUrl: OFFICIAL_CHANNEL_URL,
        status: 'unavailable',
        videos: [],
        note: 'El canal oficial está enlazado directamente; la vista previa de videos requiere acceso saliente o YOUTUBE_API_KEY.',
      };
      cachedFeed = { fetchedAt: Date.now(), data: fallback };
      return fallback;
    }

    const html = await channelRes.text();
    const match = html.match(/"channelId":"(UC[\w-]+)"/) || html.match(/channel_id=(UC[\w-]+)/);
    const channelId = match?.[1];

    if (!channelId) {
      const fallback: YouTubeFeedResult = {
        channelUrl: OFFICIAL_CHANNEL_URL,
        status: 'unavailable',
        videos: [],
        note: 'Visitá directamente el canal oficial en YouTube para consultar las publicaciones audiovisuales.',
      };
      cachedFeed = { fetchedAt: Date.now(), data: fallback };
      return fallback;
    }

    const rssController = new AbortController();
    const rssTimer = setTimeout(() => rssController.abort(), 5000);
    const rssRes = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
      { signal: rssController.signal }
    );
    clearTimeout(rssTimer);

    if (!rssRes.ok) {
      throw new Error('RSS unavailable');
    }

    const xml = await rssRes.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 6);
    const videos: YouTubeVideoItem[] = [];

    for (const entryMatch of entries) {
      const block = entryMatch[1];
      const id = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
      const rawTitle = block.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
      const publishedAt = block.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || '';
      if (!id || !rawTitle) continue;
      videos.push({
        id,
        title: decodeXmlEntities(rawTitle),
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
        thumbnail: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
        publishedAt,
      });
    }

    const result: YouTubeFeedResult = {
      channelUrl: OFFICIAL_CHANNEL_URL,
      status: videos.length > 0 ? 'ok' : 'unavailable',
      videos,
    };
    cachedFeed = { fetchedAt: Date.now(), data: result };
    return result;
  } catch {
    const fallback: YouTubeFeedResult = {
      channelUrl: OFFICIAL_CHANNEL_URL,
      status: 'unavailable',
      videos: [],
      note: 'No se pudo consultar el feed en este entorno; el botón oficial abre directamente el canal de YouTube.',
    };
    cachedFeed = { fetchedAt: Date.now(), data: fallback };
    return fallback;
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
