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

export function facebookEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !(host === "facebook.com" || host.endsWith(".facebook.com"))) return null;
    // Share/short links remain watchable externally; Facebook embeds require a canonical video URL.
    if (!/^\/reel\/\d+\/?$/.test(url.pathname) && !/^\/[^/]+\/videos\/\d+\/?$/.test(url.pathname) && !(url.pathname === "/watch/" && /^\d+$/.test(url.searchParams.get("v") ?? ""))) return null;
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.href)}&show_text=false&width=500`;
  } catch { return null; }
}
