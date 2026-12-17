/**
 * Talking to the admin server.
 *
 * Everything is a file under content/ — there is no database, so "load" reads
 * the JSON the site imports and "save" writes it straight back.
 *
 * Two backends answer these calls. Locally it is the Node server in
 * scripts/admin-server.mjs, which edits the working tree directly. Deployed, it
 * is api.php on the host, which reads and commits the same files on GitHub and
 * asks the build workflow to publish them. __ADMIN_API__ decides which, and is
 * the only difference between the two builds.
 */

// Replaced at build time by scripts/build-admin.mjs. Vite does not honour a
// define for import.meta.env keys, so this is a plain global instead.
declare const __ADMIN_API__: string | undefined;

const API_BASE = typeof __ADMIN_API__ === "string" ? __ADMIN_API__ : "/api/";

/** The URL for one endpoint, in whichever shape the current backend wants. */
function endpoint(name: string): string {
  return `${API_BASE}${name}`;
}

export type Route = {
  key: string;
  slug: string;
  navLabel: string;
  footerLabel: string;
};

export type Seo = {
  title: string;
  description: string;
  canonical?: string;
  ogImage?: string;
  robots?: string;
};

export type Content = {
  site: {
    site: { url: string; name: string; tagline: string; ogImage: string; themeColor: string };
    contact: { email: string; phone: string; phoneHref: string };
    social: { label: string; href: string }[];
    nav: { ctaLabel: string };
    promotion?: {
      enabled: boolean;
      desktopImage: string;
      mobileImage: string;
      alt: string;
      link: string;
    };
    footer: {
      blurb: string;
      capabilities: string[];
      ctaLabel: string;
      visitTitle: string;
      visitLine: string;
      address: string[];
    };
    routes: Route[];
  };
  pages: Record<string, Record<string, unknown>>;
  services: Record<string, unknown>[];
  platforms: Record<string, unknown>[];
  testimonials: Record<string, unknown>[];
  projects: Record<string, unknown>[];
  blog: BlogPost[];
};

/** One article in content/blog.json. Mirrors BlogPost in src/content/types.ts. */
export type BlogPost = {
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  coverAlt: string;
  author: string;
  /** YYYY-MM-DD */
  date: string;
  category: string;
  tags: string[];
  /** HTML from the rich text editor. */
  body: string;
  seo: { title: string; description: string };
  draft?: boolean;
};

export type Catalog = {
  icons: { name: string; label: string }[];
  images: string[];
};

export type Loaded = Content & { catalog: Catalog; siteUrl: string };

/** A contact form submission, returned only through the signed-in admin API. */
export type Inquiry = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  service: string;
  message: string;
  status: "new" | "contacted" | "closed";
  created_at: string;
};

/** A private business-reel submission shown only to signed-in contest admins. */
export type ContestSubmission = {
  id: string;
  business_name: string;
  contact_name: string;
  email: string;
  website: string | null;
  category: string | null;
  reel_url: string;
  platform: "youtube" | "instagram" | "tiktok" | "facebook";
  thumbnail_url: string | null;
  age_restricted: boolean;
  status: "pending" | "approved" | "rejected";
  vote_count: number;
  created_at: string;
  approved_at: string | null;
};

/** Thrown when the server says there is no valid session. */
export class NotSignedIn extends Error {
  constructor() {
    super("Not signed in");
    this.name = "NotSignedIn";
  }
}

export async function checkSession(): Promise<boolean> {
  const response = await fetch(endpoint("session"));
  if (!response.ok) return false;
  const body = await response.json();
  return Boolean(body.signedIn);
}

export async function signIn(
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const response = await fetch(endpoint("login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });

  const body = await response.json().catch(() => ({}));
  return response.ok ? { ok: true } : { ok: false, error: body.error ?? "Could not sign in." };
}

export async function signOut(): Promise<void> {
  await fetch(endpoint("logout"), { method: "POST" });
}

/** True when the editor is served by the local Node server rather than the host. */
export const isLocal = API_BASE.startsWith("/api");

export async function loadContent(): Promise<Loaded> {
  const response = await fetch(endpoint("content"));
  if (response.status === 401) throw new NotSignedIn();

  if (!response.ok) {
    // The server explains why — a stale token, an unreachable GitHub — and that
    // is far more use than the status code on its own.
    const body = await response.json().catch(() => null);
    const reason = body && Array.isArray(body.errors) ? body.errors.join(" ") : "";
    throw new Error(reason || `Could not load the content (${response.status}).`);
  }

  return response.json();
}

/** Fetches the newest contact form submissions from the protected admin backend. */
export async function loadInquiries(): Promise<Inquiry[]> {
  const response = await fetch(endpoint("inquiries"));
  if (response.status === 401) throw new NotSignedIn();

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Could not load inquiries (${response.status}).`);
  }
  return Array.isArray(body?.inquiries) ? (body.inquiries as Inquiry[]) : [];
}

/** Fetches reel entries through the protected admin backend, never from the browser database key. */
export async function loadContestSubmissions(): Promise<ContestSubmission[]> {
  const response = await fetch(endpoint("contest-entries"));
  if (response.status === 401) throw new NotSignedIn();

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Could not load contest entries (${response.status}).`);
  }
  return Array.isArray(body?.entries) ? (body.entries as ContestSubmission[]) : [];
}

export async function saveContestPreview(id: string, restricted: boolean, cover: string) {
  const response = await fetch(endpoint("contest-entry-preview"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, restricted, cover }),
  });
  if (response.status === 401) throw new NotSignedIn();
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "Could not save the reel preview.");
  }
}

export async function setContestSubmissionStatus(
  id: string,
  status: ContestSubmission["status"],
): Promise<void> {
  const response = await fetch(endpoint("contest-entry-status"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, status }),
  });
  if (response.status === 401) throw new NotSignedIn();

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Could not update contest entry (${response.status}).`);
  }
}

export type SaveResult = { ok: true; draft: true } | { ok: false; errors: string[] };

export async function saveContent(content: Content): Promise<SaveResult> {
  const response = await fetch(endpoint("content"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(content),
  });

  if (response.status === 401) throw new NotSignedIn();

  const body = await response.json().catch(() => ({ ok: false, errors: ["Unexpected reply"] }));
  return body as SaveResult;
}

export type BuildResult = { ok: boolean; code: number; output: string };

/** Commits the browser-saved content and starts one deployment. */
export async function commitContent(content: Content): Promise<BuildResult> {
  const response = await fetch(endpoint("commit"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(content),
  });
  return response.json();
}

/** The image types the upload endpoints accept, and the largest file they take. */
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const UPLOAD_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Uploads an image and returns the site path it is served from. Poster images
 * use their own folder, while blog uploads retain their existing path.
 *
 * The file is stored straight away (locally in public/uploads/blog/, live on
 * the web host), so it shows in the editor at once; Commit then adds it to the
 * repository with the article that uses it.
 */
export type UploadTarget = "blog" | "poster";

export async function uploadImage(file: File, target: UploadTarget = "blog"): Promise<string> {
  if (!UPLOAD_TYPES.includes(file.type)) {
    throw new Error("Use a JPG, PNG, WebP or GIF image.");
  }
  if (file.size > UPLOAD_MAX_BYTES) {
    throw new Error("That image is larger than 8 MB. Resize it and try again.");
  }

  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });

  const response = await fetch(endpoint("upload"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, type: file.type, data, target }),
  });

  if (response.status === 401) throw new NotSignedIn();
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.url !== "string") {
    throw new Error(body.error ?? `Upload failed (${response.status}).`);
  }
  return body.url;
}

/* ------------------------------------------------------------------
   Immutable updates by path

   The editor holds the whole content tree in one piece of state, and every
   field writes through here, so a change never mutates what React is holding.
------------------------------------------------------------------ */

export type Path = (string | number)[];

export function getAt(source: unknown, path: Path): unknown {
  return path.reduce<unknown>(
    (node, key) => (node == null ? undefined : (node as Record<string | number, unknown>)[key]),
    source,
  );
}

export function setAt<T>(source: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;

  const [key, ...rest] = path;

  if (Array.isArray(source)) {
    const copy = source.slice();
    copy[key as number] = setAt(copy[key as number], rest, value);
    return copy as unknown as T;
  }

  const copy = { ...(source as Record<string, unknown>) };
  copy[key as string] = setAt(copy[key as string], rest, value);
  return copy as unknown as T;
}
