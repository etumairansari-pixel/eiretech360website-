export type ReelPlatform = "youtube" | "instagram" | "tiktok" | "facebook";

export function platformForReelUrl(value: string): ReelPlatform | null {
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    const matches = (domain: string) => host === domain || host.endsWith(`.${domain}`);
    if (host === "youtu.be" || matches("youtube.com")) return "youtube";
    if (matches("instagram.com")) return "instagram";
    if (matches("tiktok.com")) return "tiktok";
    if (matches("facebook.com") || host === "fb.watch") return "facebook";
    return null;
  } catch { return null; }
}
