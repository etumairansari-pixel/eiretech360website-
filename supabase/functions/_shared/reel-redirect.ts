// Expand supported short links once at submission, never on every visit to the gallery.
// Only follow known sharing routes, with no user-controlled hosts or redirect targets.
function shareRoute(url: URL) {
  switch (url.hostname) {
    case "facebook.com":
    case "m.facebook.com":
    case "www.facebook.com":
      return /^\/share\/(?:r|v)\/[\w-]+\/?$/.test(url.pathname);
    case "fb.watch":
    case "vm.tiktok.com":
    case "vt.tiktok.com":
      return /^\/[\w-]+\/?$/.test(url.pathname);
    case "www.tiktok.com":
    case "tiktok.com":
      return /^\/t\/[\w-]+\/?$/.test(url.pathname);
    case "www.instagram.com":
    case "instagram.com":
      return /^\/share\/(?:reel\/)?[\w-]+\/?$/.test(url.pathname);
    default:
      return false;
  }
}

export async function resolveReelShare(value: string): Promise<string | null> {
  try {
    let url = new URL(value);
    const signal = AbortSignal.timeout(4500);
    for (let i = 0; i < 3; i++) {
      if (url.port || url.username || url.password || !shareRoute(url)) return null;
      const source = new URL("https://" + url.hostname + url.pathname);
      const response = await fetch(source, { redirect: "manual", signal });
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || response.status < 300 || response.status >= 400) return null;
      url = new URL(location, source);
      if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
      if (shareRoute(url)) continue;
      const path = url.pathname;
      if (/^(?:(?:www|m)\.)?facebook\.com$/.test(url.hostname)) {
        const id = path.match(/^\/(?:reel|[\w.-]+\/videos)\/(\d+)\/?$/)?.[1]
          ?? url.searchParams.get("v");
        if (id && /^\d+$/.test(id)) return "https://www.facebook.com/reel/" + id + "/";
      }
      if (/^(?:www\.)?instagram\.com$/.test(url.hostname) && /^\/(?:reels?|p)\/[\w-]+\/?$/.test(path))
        return "https://www.instagram.com" + path;
      if (/^(?:(?:www|m)\.)?tiktok\.com$/.test(url.hostname) && /^\/(?:@[\w.-]+\/video|v)\/\d+(?:\.html|\/)?$/.test(path))
        return "https://www.tiktok.com" + path;
      return null;
    }
  } catch {
    // A timeout or a private post must never block an otherwise valid submission.
  }
  return null;
}
