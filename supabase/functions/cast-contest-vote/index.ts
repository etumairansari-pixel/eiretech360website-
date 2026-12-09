import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    const { entryId } = await request.json();
    if (typeof entryId !== "string" || !uuidPattern.test(entryId)) {
      return Response.json(
        { error: "Choose a valid reel to vote for." },
        { status: 400, headers: corsHeaders },
      );
    }

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const authorization = request.headers.get("Authorization") ?? "";
    if (!url || !anonKey || !authorization) throw new Error("Vote verification is not configured.");

    const supabase = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: userError } = await supabase.auth.getUser();
    if (userError || !auth.user?.email_confirmed_at) {
      return Response.json(
        { error: "Verify your email before voting." },
        { status: 401, headers: corsHeaders },
      );
    }

    const { data, error } = await supabase.rpc("cast_contest_vote", { p_entry_id: entryId });
    if (error) {
      const duplicate = /already used your vote/i.test(error.message);
      return Response.json(
        { error: duplicate ? "You have already used your vote in this contest." : error.message },
        { status: duplicate ? 409 : 400, headers: corsHeaders },
      );
    }
    const result = Array.isArray(data) ? data[0] : data;
    return Response.json(
      { success: true, voteCount: Number(result?.vote_count ?? 0) },
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error(error);
    return Response.json(
      { error: "Your vote could not be recorded. Please try again shortly." },
      { status: 500, headers: corsHeaders },
    );
  }
});
