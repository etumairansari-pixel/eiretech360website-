import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin, type PluginOption, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { localContest } from "./scripts/local-contest/plugin.ts";
import { applyContent, blogDraftsPlugin, contentPath } from "./scripts/content-html.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Fills %%TOKENS%% in the hand-written documents from content/site.json, and
 * reloads the page when that file changes, so editing content in the admin
 * panel is reflected here immediately.
 */
function fillDocuments(): Plugin {
  return {
    name: "fill-documents",
    enforce: "pre",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const which = ctx.path.includes("contact") ? "contact" : "home";
        return applyContent(html, which);
      },
    },
    configureServer(server) {
      server.watcher.add(contentPath);
      server.watcher.on("change", (file) => {
        if (path.resolve(file) === path.resolve(contentPath)) {
          server.ws.send({ type: "full-reload" });
        }
      });
    },
  };
}

export default defineConfig(async ({ command, mode }): Promise<UserConfig> => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // Only the development server can mount the local vote API. A build never
  // switches to browser voting because of a developer's local environment.
  const useLocalDatabase = command === "serve" &&
    (mode === "contest-preview" || (mode === "development" && env.VITE_LOCAL_CONTEST === "on"));
  const plugins: PluginOption[] = [
    useLocalDatabase && localContest(),
    fillDocuments(),
    blogDraftsPlugin(),
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
  ];

  // Nitro produces the deployable server output; it is only needed for builds.
  if (command === "build") {
    const { nitro } = await import("nitro/vite");
    plugins.push(nitro({ defaultPreset: "cloudflare-module" }));
  }

  plugins.push(react());

  // Expose VITE_* vars to both the client and the SSR/Nitro runtime.
  const define = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
  );
  define["import.meta.env.VITE_LOCAL_VOTING"] = JSON.stringify(useLocalDatabase ? "on" : "off");

  return {
    define,
    plugins,
    // Vite runs PostCSS in dev but Lightning CSS at build; using Lightning CSS in
    // both keeps the dev preview honest about build-time CSS transforms.
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": path.resolve(rootDir, "src") },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (id.includes("@tanstack")) return "vendor-router";
            if (id.includes("react")) return "vendor-react";
            if (id.includes("motion") || id.includes("lucide-react")) return "vendor-ui";
            return "vendor";
          },
        },
      },
    },
    server: { host: "::", port: 8080 },
  };
});
