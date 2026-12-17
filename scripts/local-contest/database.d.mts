export function openContestDatabase(directory?: string): Promise<{
  list(offset: number): Promise<unknown[]>;
  vote(
    data: { entryId: string; browserId: string; fingerprint: string },
    address: string,
  ): Promise<{
    outcome: "ok" | "duplicate" | "limited" | "cooldown" | "unavailable";
    total: number | null;
  }>;
  close(): Promise<void>;
}>;
