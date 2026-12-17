// Run with node scripts/local-contest/verify.mjs. No network or saved demo votes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openContestDatabase } from "./database.mjs";

const db = await openContestDatabase();
try {
  const [a, b] = await db.list(0);
  const ballot = (entryId = a.id) => ({
    entryId,
    browserId: randomUUID(),
    fingerprint: randomUUID(),
  });
  const ip = "192.0.2.1";
  const first = ballot();

  assert.equal((await db.vote(ballot(randomUUID()), ip)).outcome, "unavailable");
  const simultaneous = await Promise.all([
    db.vote(first, ip),
    db.vote({ ...first, entryId: b.id }, "192.0.2.2"),
  ]);
  assert.deepEqual(simultaneous.map((r) => r.outcome).sort(), ["duplicate", "ok"]);
  const winningIP = simultaneous[0].outcome === "ok" ? ip : "192.0.2.2";
  assert.equal(
    (await db.vote({ ...first, browserId: randomUUID() }, winningIP)).outcome,
    "cooldown",
  );
  assert.equal(
    (await db.vote({ ...first, fingerprint: randomUUID() }, "192.0.2.3")).outcome,
    "duplicate",
  );

  const results = await Promise.all(
    Array.from({ length: 10 }, () => db.vote(ballot(b.id), winningIP)),
  );
  assert.equal(results.filter((r) => r.outcome === "ok").length, 7);
  assert.equal(results.filter((r) => r.outcome === "limited").length, 3);
  assert.equal(
    (await db.list(0)).reduce((sum, row) => sum + row.vote_count, 0),
    8,
  );
  console.log(
    "PASS: approval, cross-reel uniqueness, concurrent voting, device cooldown, IP limit, totals",
  );
} finally {
  await db.close();
}
