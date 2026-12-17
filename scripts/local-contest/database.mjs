import { PGlite } from "@electric-sql/pglite";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const entries = [
  ["EireTech360", "instagram", "https://www.instagram.com/p/Dg-UAopDHlU/"],
  ["Ayzieadam", "instagram", "https://www.instagram.com/reel/DhAoWfDTgH-/"],
  ["EireTech360", "facebook", "https://www.facebook.com/share/r/14zzkf8ZQ5A/"],
];

export async function openContestDatabase(directory = "memory://") {
  const db = await PGlite.create(directory);
  try {
    await db.transaction(async (tx) => {
      if (
        !(await tx.query("select to_regclass('public.contest_entries') as existing")).rows[0]
          .existing
      ) {
        // Bare PostgreSQL needs these Supabase roles and relation for the original migrations.
        await tx.exec(
          "create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key);",
        );
        for (const migration of [
          "202611170001_create_contest_hub",
          "202612110002_fix_contest_vote_count_ambiguity",
          "202612170001_contest_facebook_paging",
          "202612170002_contest_previews",
        ]) {
          const script = await readFile(resolve("supabase/migrations", migration + ".sql"), "utf8");
          await tx.exec(script.replace(/^(?:begin|commit);$/gim, ""));
        }
        for (const [name, platform, url] of entries) {
          await tx.query(
            "insert into public.contest_entries(business_name,contact_name,email,platform,reel_url,age_restricted,status) values ($1,'Local preview','demo@example.invalid',$2,$3,$4,'approved')",
            [name, platform, url, platform === "facebook"],
          );
        }
      }
      await tx.exec(
        "create table if not exists local_salt (id boolean primary key default true, salt uuid default gen_random_uuid()); insert into local_salt default values on conflict do nothing;",
      );
      await tx.exec(await readFile(resolve("supabase/migrations/202612170003_browser_votes.sql"), "utf8"));
    });
    const { salt } = (await db.query("select salt from local_salt")).rows[0];
    const digest = (...values) =>
      createHmac("sha256", salt).update(JSON.stringify(values)).digest("hex");
    return {
      async list(offset) {
        return (
          await db.query(
            "select * from public.contest_voting_entries order by created_at desc, id desc limit 25 offset $1",
            [offset],
          )
        ).rows;
      },
      async vote({ entryId, browserId, fingerprint }, address) {
        const hashes = [
          digest("browser", browserId),
          digest("network", address),
          digest("device", address, fingerprint),
        ];
        const { outcome, total } = (
          await db.query("select * from public.record_browser_vote($1,$2,$3,$4)", [
            entryId,
            ...hashes,
          ])
        ).rows[0];
        return { outcome, total };
      },
      close: () => db.close(),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
