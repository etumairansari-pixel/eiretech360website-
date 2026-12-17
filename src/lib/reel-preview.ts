/** Only construct embeds from canonical public Instagram post/reel URLs. */
export function instagramEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || (host !== "instagram.com" && host !== "www.instagram.com")) return null;
    const match = url.pathname.match(/^\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)\/?$/);
    return match ? `https://www.instagram.com/p/${match[1]}/embed/` : null;
  } catch {
    return null;
  }
}
