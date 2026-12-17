import type { ContestEntry } from "./contest.ts";

// Also serialized into the native voting script by vite.static.config.ts.
// Keep this function self-contained and only construct player URLs on fixed hosts.
export function mountReelPreview(holder: HTMLElement, entry: ContestEntry, label: string) {
  const link = document.createElement("a");
  link.href = entry.reel_url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.className = "contest-preview-link";
  const badge = document.createElement("span");
  badge.className = "contest-preview-badge";
  badge.textContent = entry.age_restricted ? "18+" : "▶";
  const title = document.createElement("strong");
  title.textContent = entry.business_name;
  const action = document.createElement("span");
  action.textContent = "Watch on " + label + " ↗";
  link.append(badge, title, action);
  holder.replaceChildren(link);
  const clear = () => holder.replaceChildren();
  if (entry.age_restricted) {
    badge.classList.add("contest-adult-label");
    return clear;
  }

  let poster = entry.thumbnail_url || "";
  let player = "";
  try {
    const url = new URL(entry.preview_url || entry.reel_url);
    const path = url.pathname;
    const host = url.hostname.replace(/^(?:www|m)\./, "");
    if (host === "instagram.com" && entry.platform === "instagram") {
      const code = path.match(/^\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]+)\/?$/)?.[1];
      if (code) player = "https://www.instagram.com/p/" + code + "/embed/";
    }
    if (host === "facebook.com" && entry.platform === "facebook") {
      const id = path.match(/^\/(?:reels?|(?:[\w.-]+\/)?videos(?:\/[^/]+)?)\/(\d+)\/?$/)?.[1]
        || (/^\/(?:watch\/?|video\.php)$/.test(path) && url.searchParams.get("v"));
      if (id && /^\d+$/.test(id)) {
        player = "https://www.facebook.com/plugins/video.php?href=" +
          encodeURIComponent("https://www.facebook.com/watch/?v=" + id) + "&show_text=false&autoplay=false&width=500";
      }
    }
    if (host === "tiktok.com" && entry.platform === "tiktok") {
      const id = path.match(/^\/(?:@[\w.-]+\/video|v|player\/v1)\/(\d+)(?:\.html|\/)?$/)?.[1];
      if (id) player = "https://www.tiktok.com/player/v1/" + id + "?autoplay=0";
    }
    if (entry.platform === "youtube" && (host === "youtu.be" || host === "youtube.com")) {
      const id = host === "youtu.be" ? path.split("/")[1]
        : path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] || url.searchParams.get("v");
      if (id && /^[\w-]{11}$/.test(id)) {
        if (!poster) poster = "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
        player = "https://www.youtube-nocookie.com/embed/" + id;
      }
    }
  } catch {
    // Keep the direct link for older submissions with no usable preview URL.
  }

  let frame: HTMLIFrameElement | undefined;
  let observer: IntersectionObserver | undefined;
  let visible = !("IntersectionObserver" in window);
  const sync = () => {
    if (!visible) {
      frame?.remove();
      frame = undefined;
      link.hidden = false;
    } else if (player && !poster && !frame) {
      frame = document.createElement("iframe");
      frame.title = entry.business_name + " — " + label + " preview";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.allow = "encrypted-media; fullscreen; picture-in-picture";
      frame.src = player;
      link.hidden = true;
      frame.onerror = (event) => {
        if (event instanceof Event && event.target === frame) {
          frame?.remove();
          link.hidden = false;
        }
      };
      holder.append(frame);
    }
  };
  if (player && !visible) {
    observer = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting;
      sync();
    }, { rootMargin: "300px 0px" });
    observer.observe(holder);
  }
  if (poster && /^https:\/\//i.test(poster)) {
    const image = document.createElement("img");
    image.alt = entry.business_name + " reel preview";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.onerror = () => {
      image.remove();
      poster = "";
      sync();
    };
    image.src = poster;
    link.append(image);
  } else {
    poster = "";
    sync();
  }
  return () => {
    observer?.disconnect();
    visible = false;
    clear();
  };
}
