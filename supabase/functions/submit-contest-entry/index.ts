import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

type Platform = "youtube" | "instagram" | "tiktok";

function platformForUrl(value: string): Platform | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be" || host.endsWith("youtube.com")) return "youtube";
    if (host === "instagram.com" || host.endsWith("instagram.com")) return "instagram";
    if (host === "tiktok.com" || host.endsWith("tiktok.com")) return "tiktok";
    return null;
  } catch {
    return null;
  }
}

function youtubeThumbnail(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const id =
      host === "youtu.be"
        ? url.pathname.split("/").filter(Boolean)[0]
        : url.pathname.startsWith("/shorts/")
          ? url.pathname.split("/")[2]
          : url.searchParams.get("v");
    return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : null;
  } catch {
    return null;
  }
}

function serviceKey() {
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  return secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

async function verifyTurnstile(token: string, request: Request) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  // The free anti-bot check is enforced automatically as soon as its secret is
  // set. Leaving it unset is useful only for local development.
  if (!secret) return true;
  if (!token) return false;

  const form = new FormData();
  form.set("secret", secret);
  form.set("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.set("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  const result = (await response.json().catch(() => null)) as { success?: boolean } | null;
  return response.ok && result?.success === true;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    const body = await request.json();
    const submission = {
      business_name: clean(body.businessName, 120),
      contact_name: clean(body.contactName, 100),
      email: clean(body.email, 254).toLowerCase(),
      website: clean(body.website, 300) || null,
      category: clean(body.category, 80) || null,
      reel_url: clean(body.reelUrl, 500),
    };
    const platform = platformForUrl(submission.reel_url);
    if (
      submission.business_name.length < 2 ||
      submission.contact_name.length < 2 ||
      !emailPattern.test(submission.email) ||
      !platform
    ) {
      return Response.json(
        { error: "Add your business details and a public YouTube, Instagram or TikTok link." },
        { status: 400, headers: corsHeaders },
      );
    }

    if (!(await verifyTurnstile(clean(body.turnstileToken, 2048), request))) {
      return Response.json(
        { error: "The anti-spam check could not be verified. Please try again." },
        { status: 400, headers: corsHeaders },
      );
    }

    const key = serviceKey();
    const url = Deno.env.get("SUPABASE_URL");
    if (!key || !url) throw new Error("Contest submission service is not configured.");
    const supabase = createClient(url, key);

    // Free, database-backed guard against repeated submission spam. The
    // Turnstile check above provides the bot defence once configured.
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count, error: rateError } = await supabase
      .from("contest_entries")
      .select("id", { count: "exact", head: true })
      .eq("email", submission.email)
      .gte("created_at", fifteenMinutesAgo);
    if (rateError) throw rateError;
    if ((count ?? 0) >= 3) {
      return Response.json(
        { error: "Too many submissions from this email. Please try again in a few minutes." },
        { status: 429, headers: corsHeaders },
      );
    }

    const { error: insertError } = await supabase.from("contest_entries").insert({
      ...submission,
      platform,
      thumbnail_url: platform === "youtube" ? youtubeThumbnail(submission.reel_url) : null,
      status: "pending",
    });
    if (insertError) throw insertError;

    return Response.json(
      { success: true },
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error(error);
    return Response.json(
      { error: "We could not submit your reel. Please try again shortly." },
      { status: 500, headers: corsHeaders },
    );
  }
});
