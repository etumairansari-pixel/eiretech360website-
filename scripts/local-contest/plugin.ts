import type { Plugin } from "vite";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { openContestDatabase } from "./database.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const messages = {
  duplicate: [409, "You have already voted in this contest."],
  unavailable: [404, "This reel is no longer available for voting."],
  limited: [429, "Too many votes from this network. Please wait a minute."],
  cooldown: [429, "A similar device on this network recently voted. Please wait 10 minutes."],
} as const;

export function localContest(): Plugin {
  return {
    name: "local-contest",
    apply: "serve",
    configureServer(server) {
      // Separate the dev and dedicated preview processes so they never open
      // the same embedded PostgreSQL files concurrently.
      const directory = join(homedir(), ".eiretech360",
        server.config.mode === "contest-preview" ? "contest-preview" : "contest-dev");
      async function connect() {
        if (process.env.CONTEST_TEST_MEMORY === "1") return openContestDatabase();
        await mkdir(directory, { recursive: true });
        return openContestDatabase(directory);
      }
      let connection: ReturnType<typeof connect> | undefined;
      const requests = new Map<string, number[]>();
      server.httpServer?.once("close", () => {
        void connection?.then((db) => db.close());
      });
      server.middlewares.use("/__contest", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        const send = (status: number, data: unknown) => {
          res.statusCode = status;
          res.end(JSON.stringify(data));
        };
        const address = req.socket.remoteAddress || "";
        const host = req.headers.host || "";
        // Never accept IP addresses or network identifiers supplied by the voting page.
        if (
          !loopback.has(address) ||
          !/^(?:127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host) ||
          (req.headers.origin && req.headers.origin !== "http://" + host)
        ) {
          return send(403, { error: "Local preview only." });
        }
        try {
          const url = new URL(req.url || "/", "http://localhost");
          if (req.method === "GET" && url.pathname === "/entries") {
            const offset = Number(url.searchParams.get("offset") || 0);
            if (!Number.isSafeInteger(offset) || offset < 0)
              return send(400, { error: "Invalid page." });
            const db = await (connection ??= connect());
            return send(200, await db.list(offset));
          }
          if (req.method !== "POST" || url.pathname !== "/vote") return send(404, {});
          if (
            req.headers.origin !== "http://" + host ||
            req.headers["content-type"] !== "application/json"
          ) {
            return send(403, { error: "Vote from the local contest page." });
          }
          // Reject request floods before parsing the body or opening the database.
          const now = Date.now();
          const recent = (requests.get(address) ?? []).filter((time) => now - time < 60000);
          if (recent.length >= 30) {
            return send(429, { error: "Too many attempts. Please wait a minute." });
          }
          requests.set(address, [...recent, now]);
          let input = "";
          for await (const chunk of req) {
            input += chunk;
            if (input.length > 1024) return send(413, {});
          }
          let data;
          try {
            data = JSON.parse(input);
          } catch {
            return send(400, {});
          }
          if (
            typeof data?.entryId !== "string" ||
            !uuid.test(data.entryId) ||
            typeof data.browserId !== "string" ||
            !uuid.test(data.browserId) ||
            typeof data.fingerprint !== "string" ||
            !/^[0-9a-f]{64}$/.test(data.fingerprint)
          ) {
            return send(400, { error: "Invalid voting request." });
          }
          const cookie = req.headers.cookie?.match(/(?:^|; *)brand-reel-voter=([^;]+)/)?.[1];
          if (cookie && uuid.test(cookie)) data.browserId = cookie;
          const db = await (connection ??= connect());
          const { outcome, total } = await db.vote(data, address);
          if (outcome === "ok") return send(200, { success: true, voteCount: total });
          const [status, error] = messages[outcome];
          return send(status, { error });
        } catch (error) {
          console.error(
            "Local contest request failed",
            error instanceof Error ? error.message : "Unknown error",
          );
          send(500, { error: "Could not record your request. Please retry." });
        }
      });
    },
  };
}
