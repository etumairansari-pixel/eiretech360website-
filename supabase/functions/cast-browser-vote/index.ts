import { createClient } from "npm:@supabase/supabase-js@2";
import { isIP } from "node:net";
import { contestClosed } from "../_shared/contest-result.ts";

const origins = new Set(["https://eiretech360.com", "https://www.eiretech360.com"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const encoder = new TextEncoder();
const failures = {
  duplicate: [409, "You have already voted in this contest."],
  limited: [429, "Too many attempts from this network. Please wait a minute."],
  cooldown: [429, "A similar device on this network recently voted. Please wait 10 minutes."],
  unavailable: [404, "This reel is no longer available for voting."],
} as const;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  if (!origins.has(origin)) return new Response(null, { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
  if (req.method !== "POST") return fail(405, "Method not allowed.");
  if (contestClosed) return fail(410, "Voting has closed. Refresh this page to see the winner.");
  if (!req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 1024) return fail(400, "Invalid request.");

  try {
    const data = await req.json().catch(() => null);
    if (typeof data?.entryId !== "string" || !uuid.test(data.entryId) ||
        typeof data.browserId !== "string" || !uuid.test(data.browserId) ||
        typeof data.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(data.fingerprint)) {
      return fail(400, "Choose a valid reel and try again.");
    }
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    // Use the hosted gateway's network address, never a client-supplied JSON field.
    const ip = req.headers.get("cf-connecting-ip");
    if (!ip || !isIP(ip)) return fail(503, "Network check unavailable. Please try again shortly.");
    if (!url || !key) return fail(503, "Voting is temporarily unavailable.");
    const hmac = await crypto.subtle.importKey("raw", encoder.encode(key),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const digest = async (...values: string[]) => {
      const bytes = await crypto.subtle.sign("HMAC", hmac, encoder.encode(JSON.stringify(values)));
      return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
    };
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: results, error } = await client.rpc("record_browser_vote", {
      p_entry: data.entryId,
      p_browser: await digest("browser", data.browserId),
      p_network: await digest("network", ip),
      p_device: await digest("device", ip, data.fingerprint),
    });
    if (error) {
      console.error("Vote RPC failed", error.code);
      return fail(503, "Voting is temporarily unavailable. Please try again shortly.");
    }
    const row = results?.[0];
    if (row?.outcome === "ok" && Number.isInteger(row.total)) {
      return Response.json({ success: true, voteCount: row.total }, { headers });
    }
    const failure = failures[row?.outcome as keyof typeof failures];
    return failure ? fail(failure[0], failure[1]) : fail(503, "Could not confirm your vote.");
  } catch {
    return fail(503, "Could not confirm your vote. Please try again shortly.");
  }
});
