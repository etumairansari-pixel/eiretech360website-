import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { contestClosed, resultMeta } from "../../supabase/functions/_shared/contest-result";

import { platformForReelUrl, type ReelPlatform } from "../../supabase/functions/_shared/reel-platform";
export { platformForReelUrl, type ReelPlatform };
export const localVoting = import.meta.env.DEV && import.meta.env.VITE_LOCAL_VOTING === "on";
export const showResults = contestClosed && !localVoting;
export { resultMeta };

export type ContestEntry = {
  id: string;
  business_name: string;
  reel_url: string;
  platform: ReelPlatform;
  category: string | null;
  thumbnail_url: string | null;
  age_restricted: boolean;
  preview_url: string | null;
  vote_count: number;
  created_at: string;
};

export type ContestSubmission = {
  businessName: string;
  contactName: string;
  email: string;
  website: string;
  category: string;
  reelUrl: string;
  turnstileToken?: string;
};

const platformLabels: Record<ReelPlatform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
};


export function platformLabel(platform: ReelPlatform) {
  return platformLabels[platform];
}


function cleanString(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

export function contestSubmissionFromForm(
  form: FormData,
  turnstileToken?: string,
): ContestSubmission {
  return {
    businessName: cleanString(form.get("businessName")),
    contactName: cleanString(form.get("contactName")),
    email: cleanString(form.get("email")).toLowerCase(),
    website: cleanString(form.get("website")),
    category: cleanString(form.get("category")),
    reelUrl: cleanString(form.get("reelUrl")),
    turnstileToken,
  };
}

export async function submitContestEntry(payload: ContestSubmission) {
  if (localVoting) throw new Error("Reel submissions are disabled in this local voting preview.");
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Contest submissions are not configured yet.");

  const { data, error } = await supabase.functions.invoke("submit-contest-entry", {
    body: payload,
  });
  if (error) throw new Error(data?.error ?? "We could not submit your reel. Please try again.");
  if (!data?.success)
    throw new Error(data?.error ?? "We could not submit your reel. Please try again.");
}

export async function loadApprovedContestEntries(limit = 24, offset = 0): Promise<ContestEntry[]> {
  if (localVoting) {
    const response = await fetch("/__contest/entries?offset=" + offset, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Could not load the local voting preview.");
    return (await response.json() as ContestEntry[]).slice(0, limit);
  }
  const supabase = await getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("contest_voting_entries")
    .select("id,business_name,reel_url,platform,category,thumbnail_url,vote_count,created_at,age_restricted,preview_url")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error("Voting entries could not be loaded.");
  return (data ?? []) as ContestEntry[];
}

export async function requestContestEmailOtp(email: string, captchaToken?: string) {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Email voting is not configured yet.");

  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: true,
      captchaToken,
      // A safe production destination if an administrator ever enables a
      // link-based Auth template. The voting experience itself uses the OTP.
      emailRedirectTo:
        typeof window === "undefined" ? undefined : `${window.location.origin}/contest/vote`,
    },
  });
  if (error) throw new Error(error.message);
}

export async function verifyContestEmailOtp(email: string, token: string) {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Email voting is not configured yet.");

  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: "email",
  });
  if (error) throw new Error("That verification code is not valid. Please try again.");
}

export async function castContestVote(entryId: string) {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Voting is not configured yet.");

  const { data, error } = await supabase.functions.invoke("cast-contest-vote", {
    body: { entryId },
  });
  if (error) throw new Error(data?.error ?? "Your vote could not be recorded.");
  if (!data?.success) throw new Error(data?.error ?? "Your vote could not be recorded.");
  return data as { success: true; voteCount: number };
}

export const contestIsConfigured = isSupabaseConfigured;
