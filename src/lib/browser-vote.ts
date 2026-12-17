// The browser ID survives a restart. A separate, short-lived fraud signal is
// deliberately coarse so a device match alone never establishes voter identity.
export async function castBrowserVote(entryId: string, remote?: { base: string; key: string }) {
  if (remote && (!remote.key || !remote.base)) throw new Error("Voting is not configured yet.");
  const storageKey = "brand-reel-voter";
  const valid = (id?: string | null) =>
    id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
      ? id
      : null;
  const readLocal = () => {
    try {
      return valid(localStorage.getItem(storageKey));
    } catch {
      return null;
    }
  };
  const readCookie = () => {
    try {
      return valid(document.cookie.match(/(?:^|; *)brand-reel-voter=([^;]+)/)?.[1]);
    } catch {
      return null;
    }
  };
  const browserId = readCookie() || readLocal() || crypto.randomUUID();
  try {
    localStorage.setItem(storageKey, browserId);
  } catch {
    /* Cookies can still persist. */
  }
  try {
    document.cookie =
      storageKey +
      "=" +
      browserId +
      "; Path=/; Max-Age=15552000; SameSite=Strict" +
      (location.protocol === "https:" ? "; Secure" : "");
  } catch {
    /* Local storage can still persist. */
  }
  if (!readCookie() && !readLocal()) {
    throw new Error("Please allow site storage to vote.");
  }

  const signals = [
    navigator.language,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    Math.min(screen.width, screen.height),
    Math.max(screen.width, screen.height),
    screen.colorDepth,
    navigator.hardwareConcurrency,
    navigator.maxTouchPoints,
    navigator.userAgent.replace(/\d+(\.\d+)*/g, ""),
  ];
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(signals)),
  );
  const fingerprint = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const endpoint = remote ? remote.base + "/functions/v1/cast-browser-vote" : "/__contest/vote";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(remote ? { apikey: remote.key, Authorization: "Bearer " + remote.key } : {}),
    },
    body: JSON.stringify({ entryId, browserId, fingerprint }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => null);
  if (response.status === 409) throw new Error("You have already voted in this contest.");
  if (!response.ok || !result?.success || !Number.isInteger(result.voteCount)) {
    throw new Error(result?.error || "Could not confirm your vote. Please try again.");
  }
  return result.voteCount as number;
}
