import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NotSignedIn,
  checkSession,
  isLocal,
  getAt,
  loadContent,
  loadInquiries,
  loadContestSubmissions,
  commitContent,
  setContestSubmissionStatus,
  saveContestPreview,
  setAt,
  signOut,
  type BuildResult,
  type Loaded,
  type Path,
  type Route,
  type Seo,
  type Inquiry,
  type ContestSubmission,
} from "./api";
import { Login } from "./Login";
import { collectionSchema, globalSchema, pageSchema, type Section } from "./schema";
import { FieldInput, RepeaterList, type Ctx } from "./components/Fields";
import { SearchListing } from "./components/SearchListing";
import { BlogForm } from "./components/BlogForm";
import { normalizePost } from "./blog-post";

type View =
  | { kind: "page"; key: string }
  | { kind: "collection"; key: string }
  | { kind: "global" }
  | { kind: "blog"; index: number | null }
  | { kind: "inquiries" }
  | { kind: "contest" };

type EditTarget = {
  label: string;
  value: string;
  path: Path;
  view: View;
};

const textOf = (value: unknown) =>
  Array.isArray(value) ? value.map((item) => String(item ?? "")).join("\n") : String(value ?? "");

const normalText = (value: string) =>
  value
    .replace(/\[\/?(?:gg|g|b)\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();

/**
 * Builds a searchable map from every schema-backed piece of copy to its
 * editor control. The same map powers Find text and click-to-edit preview.
 */
function editTargets(data: Loaded): EditTarget[] {
  const targets: EditTarget[] = [];
  const addFields = (
    fields: Section["fields"],
    source: unknown,
    basePath: Path,
    view: View,
    prefix: string,
  ) => {
    for (const field of fields ?? []) {
      const value = textOf(getAt(source, field.path));
      if (value.trim())
        targets.push({
          label: `${prefix} → ${field.label}`,
          value,
          path: [...basePath, ...field.path],
          view,
        });
    }
  };
  const addSections = (sections: Section[], source: unknown, basePath: Path, view: View) => {
    for (const section of sections) {
      addFields(section.fields, source, basePath, view, section.title);
      for (const repeater of section.repeaters ?? []) {
        const rows = (getAt(source, repeater.path) as Record<string, unknown>[] | undefined) ?? [];
        rows.forEach((row, index) =>
          addFields(
            repeater.fields,
            row,
            [...basePath, ...repeater.path, index],
            view,
            `${section.title} → ${repeater.label} ${index + 1}`,
          ),
        );
      }
    }
  };

  data.site.routes.forEach((route, routeIndex) => {
    const view: View = { kind: "page", key: route.key };
    targets.push(
      {
        label: `${route.navLabel} → Header label`,
        value: route.navLabel,
        path: ["site", "routes", routeIndex, "navLabel"],
        view,
      },
      {
        label: `${route.navLabel} → Footer label`,
        value: route.footerLabel,
        path: ["site", "routes", routeIndex, "footerLabel"],
        view,
      },
    );
    const page = data.pages[route.key];
    if (page) addSections(pageSchema[route.key] ?? [], page, ["pages", route.key], view);
  });

  addSections(globalSchema, data.site, ["site"], { kind: "global" });
  Object.entries(collectionSchema).forEach(([key, repeater]) => {
    const rows = (data[key as "services" | "platforms" | "testimonials" | "projects"] ??
      []) as Record<string, unknown>[];
    rows.forEach((row, index) =>
      addFields(
        repeater.fields,
        row,
        [...repeater.path, index],
        { kind: "collection", key },
        `${repeater.label} ${index + 1}`,
      ),
    );
  });
  data.blog.forEach((post, index) => {
    targets.push(
      {
        label: `Article ${index + 1} → Title`,
        value: post.title,
        path: ["blog", index, "title"],
        view: { kind: "blog", index },
      },
      {
        label: `Article ${index + 1} → Excerpt`,
        value: post.excerpt,
        path: ["blog", index, "excerpt"],
        view: { kind: "blog", index },
      },
      {
        label: `Article ${index + 1} → Body`,
        value: post.body.replace(/<[^>]*>/g, " "),
        path: ["blog", index, "body"],
        view: { kind: "blog", index },
      },
    );
  });
  return targets;
}

function matchTextTarget(targets: EditTarget[], text: string) {
  const needle = normalText(text);
  if (needle.length < 3) return null;
  return (
    targets
      .filter((target) => normalText(target.value).includes(needle))
      .sort((a, b) => {
        const aValue = normalText(a.value);
        const bValue = normalText(b.value);
        return (
          Number(aValue !== needle) - Number(bValue !== needle) || aValue.length - bValue.length
        );
      })[0] ?? null
  );
}

/** Older drafts and hand-edited files may lack the blog or some of its fields. */
function withBlog(loaded: Loaded): Loaded {
  return { ...loaded, blog: (loaded.blog ?? []).map(normalizePost) };
}

/**
 * Keep an editor's local draft, while preserving pages and routes added to the
 * canonical content after that draft was first saved.
 */
function mergeLocalDraft(loaded: Loaded, draft: Partial<Loaded>): Loaded {
  const savedRoutes = new Map((draft.site?.routes ?? []).map((route) => [route.key, route]));
  const routes = loaded.site.routes.map((route) => ({ ...route, ...savedRoutes.get(route.key) }));

  return {
    ...loaded,
    ...draft,
    site: { ...loaded.site, ...draft.site, routes },
    pages: { ...loaded.pages, ...draft.pages },
    catalog: loaded.catalog,
    siteUrl: loaded.siteUrl,
  };
}

export default function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "page", key: "home" });
  const [dirty, setDirty] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [buildResult, setBuildResult] = useState<BuildResult | null>(null);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [focusPath, setFocusPath] = useState<Path | null>(null);
  const [quickTarget, setQuickTarget] = useState<EditTarget | null>(null);
  const [inquiries, setInquiries] = useState<Inquiry[] | null>(null);
  const [inquiriesError, setInquiriesError] = useState<string | null>(null);
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [contestEntries, setContestEntries] = useState<ContestSubmission[] | null>(null);
  const [contestError, setContestError] = useState<string | null>(null);
  const [contestLoading, setContestLoading] = useState(false);

  const previewRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    checkSession().then(setSignedIn);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    loadContent()
      .then((loaded) => {
        try {
          const cached = localStorage.getItem("eiretech-admin-content-draft");
          if (cached) {
            const draft = JSON.parse(cached) as Partial<Loaded>;
            setData(withBlog(mergeLocalDraft(loaded, draft)));
            setHasDraft(true);
            setStatus("Local draft loaded");
            return;
          }
        } catch {
          localStorage.removeItem("eiretech-admin-content-draft");
        }
        setData(withBlog(loaded));
      })
      .catch((error) => {
        if (error instanceof NotSignedIn) {
          setSignedIn(false);
          return;
        }
        setLoadError(String(error.message ?? error));
      });
  }, [signedIn]);

  const refreshInquiries = useCallback(async () => {
    setInquiriesLoading(true);
    setInquiriesError(null);
    try {
      setInquiries(await loadInquiries());
    } catch (error) {
      if (error instanceof NotSignedIn) {
        setSignedIn(false);
        return;
      }
      setInquiriesError(String((error as Error).message ?? error));
    } finally {
      setInquiriesLoading(false);
    }
  }, []);

  const refreshContestEntries = useCallback(async () => {
    setContestLoading(true);
    setContestError(null);
    try {
      setContestEntries(await loadContestSubmissions());
    } catch (error) {
      if (error instanceof NotSignedIn) {
        setSignedIn(false);
        return;
      }
      setContestError(String((error as Error).message ?? error));
    } finally {
      setContestLoading(false);
    }
  }, []);

  useEffect(() => {
    if (signedIn && view.kind === "inquiries" && inquiries === null && !inquiriesLoading && !inquiriesError) {
      void refreshInquiries();
    }
  }, [inquiries, inquiriesError, inquiriesLoading, refreshInquiries, signedIn, view.kind]);

  useEffect(() => {
    if (signedIn && view.kind === "contest" && contestEntries === null && !contestLoading && !contestError) {
      void refreshContestEntries();
    }
  }, [contestEntries, contestError, contestLoading, refreshContestEntries, signedIn, view.kind]);

  const leave = useCallback(async () => {
    await signOut();
    setData(null);
    setDirty(false);
    setHasDraft(false);
    setInquiries(null);
    setContestEntries(null);
    setSignedIn(false);
  }, []);

  // Leaving with unsaved edits would silently lose them.
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const update = useCallback((path: Path, value: unknown) => {
    setData((current) => (current ? setAt(current, path, value) : current));
    setDirty(true);
    setStatus(null);
  }, []);

  const save = useCallback(async () => {
    if (!data) return;
    setSaving(true);
    setErrors([]);

    const { catalog, siteUrl, ...content } = data;
    void catalog;
    void siteUrl;

    try {
      localStorage.setItem("eiretech-admin-content-draft", JSON.stringify(content));
      setDirty(false);
      setHasDraft(true);
      setStatus(`Saved locally at ${new Date().toLocaleTimeString()}`);
      // Nudge the preview too. The editor itself immediately reflects the
      // cached changes, while the public static site changes only on Commit.
      previewRef.current?.contentWindow?.location.reload();
    } catch (error) {
      setErrors([String((error as Error).message ?? error)]);
    } finally {
      setSaving(false);
    }
  }, [data]);

  // Ctrl/Cmd+S is what anyone editing text will reach for.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const commit = useCallback(async () => {
    if (!data || dirty || !hasDraft) return;
    setBuilding(true);
    setBuildResult(null);
    const { catalog, siteUrl, ...content } = data;
    void catalog;
    void siteUrl;
    try {
      const result = await commitContent(content);
      setBuildResult(result);
      if (result.ok) {
        localStorage.removeItem("eiretech-admin-content-draft");
        setHasDraft(false);
      }
    } catch (error) {
      setBuildResult({ ok: false, code: 0, output: String((error as Error).message ?? error) });
    } finally {
      setBuilding(false);
    }
  }, [data, dirty, hasDraft]);

  const ctx: Ctx | null = useMemo(() => {
    if (!data) return null;
    return {
      catalog: data.catalog,
      pageKeys: data.site.routes.map((route) => ({ key: route.key, label: route.navLabel })),
      onChange: update,
    };
  }, [data, update]);

  const targets = useMemo(() => (data ? editTargets(data) : []), [data]);
  const openTarget = useCallback((target: EditTarget) => {
    setQuickTarget(target);
    setView(target.view);
    setFocusPath(target.path);
  }, []);

  const quickValue = quickTarget ? getAt(data, quickTarget.path) : null;
  const updateQuickTarget = useCallback(
    (next: string) => {
      if (!quickTarget) return;
      const value = Array.isArray(quickValue)
        ? next
            .split("\n")
            .map((line) => line.trimEnd())
            .filter((line, index, all) => line !== "" || index < all.length - 1)
        : next;
      update(quickTarget.path, value);
    },
    [quickTarget, quickValue, update],
  );

  useEffect(() => {
    if (!focusPath) return;
    const path = focusPath.map(String).join(".");
    const frame = window.requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`[data-content-path="${path}"]`);
      if (field) {
        field.scrollIntoView({ behavior: "smooth", block: "center" });
        field
          .querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
            "input, textarea, select",
          )
          ?.focus();
      }
      setFocusPath(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusPath, view]);

  if (signedIn === null) {
    return <div className="grid h-full place-items-center text-sm text-ink-soft">Loading…</div>;
  }

  if (!signedIn) {
    return (
      <Login
        onSignedIn={() => {
          setLoadError(null);
          setSignedIn(true);
        }}
      />
    );
  }

  if (loadError) {
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="card max-w-lg p-6">
          <h1 className="text-lg font-bold">Could not load the content</h1>
          <p className="mt-2 text-sm text-bad">{loadError}</p>
          <p className="hint mt-3">
            {isLocal ? (
              <>
                Make sure the admin server is running: <code>npm run admin</code>
              </>
            ) : (
              <>
                The editor reads the content from GitHub. This usually means the access token has
                expired or lost permission — rebuild the editor with a new one.
              </>
            )}
          </p>
          <button type="button" className="btn mt-4" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data || !ctx) {
    return <div className="grid h-full place-items-center text-sm text-ink-soft">Loading…</div>;
  }

  const routeFor = (key: string) => data.site.routes.find((r) => r.key === key) as Route;
  const previewPath = (() => {
    if (view.kind === "blog") {
      const post = view.index === null ? null : data.blog[view.index];
      return post?.slug && !post.draft ? `/blog/${post.slug}` : "/blog";
    }
    if (view.kind !== "page") return "/";
    const route = routeFor(view.key);
    if (!route || route.slug === "") return "/";
    return view.key === "contact" ? `/${route.slug}/` : `/${route.slug}`;
  })();

  return (
    <div className="flex h-full flex-col">
      <Header
        dirty={dirty}
        saving={saving}
        status={status}
        building={building}
        targets={targets}
        onOpenTarget={openTarget}
        onSave={save}
        onCommit={commit}
        hasDraft={hasDraft}
        onSignOut={leave}
        previewOpen={previewOpen}
        previewAvailable={
          view.kind !== "blog" && view.kind !== "inquiries" && view.kind !== "contest"
        }
        onTogglePreview={() => setPreviewOpen((v) => !v)}
      />

      {errors.length > 0 ? (
        <div className="border-b border-red-200 bg-red-50 px-5 py-3">
          <p className="text-sm font-semibold text-bad">
            Not saved — {errors.length === 1 ? "one problem" : `${errors.length} problems`} to fix:
          </p>
          <ul className="mt-1.5 list-disc pl-5 text-sm text-bad">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {buildResult ? (
        <BuildBanner result={buildResult} onDismiss={() => setBuildResult(null)} />
      ) : null}

      {quickTarget ? (
        <QuickEdit
          target={quickTarget}
          value={textOf(quickValue)}
          isList={Array.isArray(quickValue)}
          onChange={updateQuickTarget}
          onOpenFullField={() => openTarget(quickTarget)}
          onDismiss={() => setQuickTarget(null)}
        />
      ) : null}

      <div className="flex min-h-0 flex-1">
        <Sidebar data={data} view={view} onSelect={setView} />

        <main className="min-w-0 flex-1 overflow-y-auto">
          <div
            className={`mx-auto space-y-5 p-6 ${view.kind === "blog" || view.kind === "inquiries" || view.kind === "contest" ? "max-w-none" : "max-w-3xl"}`}
          >
            {view.kind === "page" ? (
              <PageForm data={data} pageKey={view.key} ctx={ctx} onChange={update} />
            ) : view.kind === "blog" ? (
              <BlogForm
                data={data}
                selected={view.index}
                onSelect={(index) => setView({ kind: "blog", index })}
                onChange={update}
              />
            ) : view.kind === "collection" ? (
              <CollectionForm data={data} collection={view.key} ctx={ctx} />
            ) : view.kind === "inquiries" ? (
              <InquiryList
                inquiries={inquiries}
                loading={inquiriesLoading}
                error={inquiriesError}
                onRefresh={() => void refreshInquiries()}
              />
            ) : view.kind === "contest" ? (
              <ContestEntryList
                entries={contestEntries}
                loading={contestLoading}
                error={contestError}
                onRefresh={() => void refreshContestEntries()}
                onSetStatus={async (id, status) => {
                  try {
                    await setContestSubmissionStatus(id, status);
                    await refreshContestEntries();
                  } catch (error) {
                    setContestError(String((error as Error).message ?? error));
                  }
                }}
              />
            ) : (
              <GlobalForm data={data} ctx={ctx} />
            )}
          </div>
        </main>

        {previewOpen &&
        view.kind !== "blog" &&
        view.kind !== "inquiries" &&
        view.kind !== "contest" ? (
          <Preview
            ref={previewRef}
            siteUrl={data.siteUrl}
            path={previewPath}
            onReload={() => previewRef.current?.contentWindow?.location.reload()}
            onSearchText={(text) => {
              const target = matchTextTarget(targets, text);
              if (target) setQuickTarget(target);
              else setStatus("That preview text is not editable content.");
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The live preview of the page being edited.
 *
 * It points at the site's own dev server, so what it shows is the real page,
 * not an approximation. When that server is not running the frame would just
 * fail silently, so the panel checks first and explains what to start.
 */
function Preview({
  ref,
  siteUrl,
  path,
  onReload,
  onSearchText,
}: {
  ref: React.RefObject<HTMLIFrameElement | null>;
  siteUrl: string;
  path: string;
  onReload: () => void;
  onSearchText: (text: string) => void;
}) {
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const detachPreviewSelection = useRef<(() => void) | null>(null);

  // Locally the admin and site use different ports. The Vite preview tells us
  // what the editor selected with postMessage; live can read its same-origin
  // iframe selection directly (see makePreviewSelectable below).
  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== ref.current?.contentWindow) return;
      const message = event.data;
      if (
        !message ||
        typeof message !== "object" ||
        (message as { source?: unknown }).source !== "eiretech-admin-preview" ||
        !["select-text", "pick-text"].includes(String((message as { type?: unknown }).type)) ||
        typeof (message as { text?: unknown }).text !== "string"
      ) {
        return;
      }
      setSelectedText((message as { text: string }).text);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [ref]);

  useEffect(() => {
    let cancelled = false;

    const check = () => {
      // The dev server is a different origin, so the response is opaque; the
      // request either resolves (it is up) or rejects (it is not).
      fetch(siteUrl, { mode: "no-cors" })
        .then(() => !cancelled && setReachable(true))
        .catch(() => !cancelled && setReachable(false));
    };

    check();
    const timer = window.setInterval(check, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [siteUrl]);

  useEffect(() => () => detachPreviewSelection.current?.(), []);

  const makePreviewSelectable = () => {
    detachPreviewSelection.current?.();
    setSelectedText("");
    try {
      const doc = ref.current?.contentDocument;
      if (!doc) return;
      const readSelection = () => {
        const text = doc.getSelection()?.toString().replace(/\s+/g, " ").trim() ?? "";
        if (text.length >= 3) setSelectedText(text);
      };
      doc.addEventListener("mouseup", readSelection);
      doc.addEventListener("keyup", readSelection);
      detachPreviewSelection.current = () => {
        doc.removeEventListener("mouseup", readSelection);
        doc.removeEventListener("keyup", readSelection);
      };
    } catch {
      // Local development uses the postMessage bridge above instead.
    }
  };

  return (
    <aside className="hidden w-[460px] shrink-0 border-l border-line bg-white xl:block">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="truncate font-mono text-xs text-ink-soft">
          {siteUrl}
          {path}
        </span>
        {selectedText ? (
          <button
            type="button"
            className="btn btn-primary whitespace-nowrap px-2 py-1"
            onClick={() => {
              onSearchText(selectedText);
              setSelectedText("");
            }}
          >
            Search selection
          </button>
        ) : (
          <span className="text-[11px] text-ink-soft">Select text, then search</span>
        )}
        <button
          type="button"
          className="btn px-2 py-1"
          onClick={() => {
            setSelectedText("");
            onReload();
          }}
          disabled={!reachable}
        >
          Reload
        </button>
      </div>

      {reachable === false ? (
        <div className="grid h-[calc(100%-42px)] place-items-center p-8 text-center">
          <div>
            <p className="text-sm font-semibold">The site preview is not running</p>
            <p className="hint mt-2">
              Open another terminal and run <code className="font-mono">npm run dev</code>. The
              preview appears here on its own once it starts.
            </p>
          </div>
        </div>
      ) : (
        <iframe
          ref={ref}
          title="Site preview"
          src={siteUrl + path}
          className="h-[calc(100%-42px)] w-full"
          onLoad={makePreviewSelectable}
        />
      )}
    </aside>
  );
}

/**
 * A selected preview sentence should be editable immediately. Keeping this
 * above the two scrollable panes avoids sending someone hunting through a
 * long page or one of the larger collections to find the same text box.
 */
function QuickEdit({
  target,
  value,
  isList,
  onChange,
  onOpenFullField,
  onDismiss,
}: {
  target: EditTarget;
  value: string;
  isList: boolean;
  onChange: (value: string) => void;
  onOpenFullField: () => void;
  onDismiss: () => void;
}) {
  return (
    <section className="border-b border-[#bfe0fb] bg-[#eef7fe] px-5 py-3">
      <div className="mx-auto flex max-w-5xl items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="text-sm text-ink">Quick edit</strong>
            <span className="text-xs text-ink-soft">{target.label}</span>
          </div>
          <textarea
            className="field min-h-16 bg-white"
            rows={isList ? Math.min(Math.max(value.split("\n").length + 1, 3), 7) : 3}
            value={value}
            autoFocus
            onChange={(event) => onChange(event.target.value)}
            aria-label={`Quick edit: ${target.label}`}
          />
          {isList ? <p className="hint">One item per line.</p> : null}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 pt-6">
          <button type="button" className="btn" onClick={onOpenFullField}>
            Open full field
          </button>
          <button
            type="button"
            className="btn px-2"
            onClick={onDismiss}
            aria-label="Close quick edit"
          >
            ×
          </button>
        </div>
      </div>
    </section>
  );
}

function Header({
  dirty,
  saving,
  status,
  building,
  targets,
  onOpenTarget,
  onSave,
  onCommit,
  hasDraft,
  onSignOut,
  previewOpen,
  previewAvailable,
  onTogglePreview,
}: {
  dirty: boolean;
  saving: boolean;
  status: string | null;
  building: boolean;
  targets: EditTarget[];
  onOpenTarget: (target: EditTarget) => void;
  onSave: () => void;
  onCommit: () => void;
  hasDraft: boolean;
  onSignOut: () => void;
  previewOpen: boolean;
  previewAvailable: boolean;
  onTogglePreview: () => void;
}) {
  return (
    <header className="flex shrink-0 items-center gap-4 border-b border-line bg-white px-5 py-3">
      <div>
        <h1 className="text-sm font-extrabold tracking-tight">Eire Tech — Content</h1>
        <p className="text-[11px] text-ink-soft">
          Save stores locally. Commit sends the saved changes to GitHub once.
        </p>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <ContentFinder targets={targets} onOpenTarget={onOpenTarget} />
        {status ? <span className="text-xs text-good">{status}</span> : null}
        {dirty ? <span className="text-xs font-semibold text-warn">Unsaved changes</span> : null}

        {previewAvailable && (
          <button type="button" className="btn hidden xl:inline-flex" onClick={onTogglePreview}>
            {previewOpen ? "Hide preview" : "Show preview"}
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onCommit}
          disabled={building || dirty || !hasDraft}
        >
          {building ? "Committing…" : "Commit"}
        </button>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onSave}
          disabled={!dirty || saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>

        <button
          type="button"
          className="btn"
          title="Sign out"
          onClick={() => {
            if (dirty && !confirm("You have unsaved changes. Sign out anyway?")) return;
            onSignOut();
          }}
        >
          Sign out
        </button>
      </div>
    </header>
  );
}

function ContentFinder({
  targets,
  onOpenTarget,
}: {
  targets: EditTarget[];
  onOpenTarget: (target: EditTarget) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const needle = normalText(query);
    if (needle.length < 2) return [];
    return targets
      .filter((target) => normalText(`${target.label} ${target.value}`).includes(needle))
      .slice(0, 8);
  }, [query, targets]);

  return (
    <div className="relative hidden lg:block">
      <input
        className="field w-64 py-1.5 text-xs"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Find text or section…"
        aria-label="Find editable content"
      />
      {matches.length > 0 ? (
        <div className="absolute right-0 z-20 mt-1 w-[28rem] overflow-hidden rounded-lg border border-line bg-white shadow-xl">
          {matches.map((target) => (
            <button
              key={`${target.path.join(".")}-${target.label}`}
              type="button"
              className="block w-full border-b border-line px-3 py-2 text-left last:border-0 hover:bg-surface"
              onClick={() => {
                onOpenTarget(target);
                setQuery("");
              }}
            >
              <span className="block text-xs font-semibold">{target.label}</span>
              <span className="block truncate text-[11px] text-ink-soft">
                {target.value.replace(/\s+/g, " ")}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BuildBanner({ result, onDismiss }: { result: BuildResult; onDismiss: () => void }) {
  return (
    <div
      className={`border-b px-5 py-3 ${result.ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className={`text-sm font-semibold ${result.ok ? "text-good" : "text-bad"}`}>
            {result.ok
              ? "Committed. The live site will update after deployment."
              : `Build failed (exit ${result.code}).`}
          </p>
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-ink-soft">Show output</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-white p-3 font-mono text-[11px] leading-relaxed">
              {result.output.trim()}
            </pre>
          </details>
        </div>
        <button type="button" className="btn shrink-0 px-2 py-1" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Sidebar({
  data,
  view,
  onSelect,
}: {
  data: Loaded;
  view: View;
  onSelect: (view: View) => void;
}) {
  const item = (active: boolean, label: string, sub: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`block w-full rounded-lg px-3 py-2 text-left transition-colors ${
        active ? "bg-white shadow-sm ring-1 ring-line" : "hover:bg-white/70"
      }`}
    >
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block truncate text-[11px] text-ink-soft">{sub}</span>
    </button>
  );

  return (
    <nav className="w-60 shrink-0 overflow-y-auto border-r border-line bg-surface p-3">
      <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft">
        Pages
      </p>
      <div className="space-y-0.5">
        {data.site.routes.map((route) =>
          item(
            view.kind === "page" && view.key === route.key,
            route.navLabel,
            route.slug === "" ? "/" : `/${route.slug}`,
            () => onSelect({ kind: "page", key: route.key }),
          ),
        )}
      </div>

      <p className="px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft">
        Lists
      </p>
      <div className="space-y-0.5">
        {Object.entries(collectionSchema).map(([key, schema]) =>
          item(
            view.kind === "collection" && view.key === key,
            schema.label,
            `${(data[key as "services" | "platforms" | "testimonials" | "projects"] ?? []).length} ${schema.itemLabel}s`,
            () => onSelect({ kind: "collection", key }),
          ),
        )}
      </div>

      <p className="px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft">
        Blog
      </p>
      <div className="space-y-0.5">
        {item(
          view.kind === "blog",
          "Articles",
          `${data.blog.filter((p) => !p.draft).length} published · ${data.blog.filter((p) => p.draft).length} draft`,
          () => onSelect({ kind: "blog", index: null }),
        )}
      </div>

      <p className="px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-soft">
        Site-wide
      </p>
      <div className="space-y-0.5">
        {item(
          view.kind === "inquiries",
          "Contact inquiries",
          "Latest website form submissions",
          () => onSelect({ kind: "inquiries" }),
        )}
        {item(view.kind === "contest", "Contest entries", "Approve business reels for voting", () =>
          onSelect({ kind: "contest" }),
        )}
        {item(view.kind === "global", "Settings", "Contact, social, footer", () =>
          onSelect({ kind: "global" }),
        )}
      </div>
    </nav>
  );
}

function InquiryList({
  inquiries,
  loading,
  error,
  onRefresh,
}: {
  inquiries: Inquiry[] | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight">Contact inquiries</h1>
          <p className="hint mt-1">Newest website form submissions appear first.</p>
        </div>
        <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error ? (
        <section className="card border-red-200 p-5">
          <h2 className="font-bold text-bad">Could not load inquiries</h2>
          <p className="mt-2 text-sm text-bad">{error}</p>
        </section>
      ) : null}

      {loading && inquiries === null ? (
        <p className="text-sm text-ink-soft">Loading inquiries…</p>
      ) : null}

      {inquiries?.length === 0 ? (
        <section className="card p-5 text-sm text-ink-soft">No contact inquiries yet.</section>
      ) : null}

      {inquiries && inquiries.length > 0 ? (
        <div className="overflow-hidden rounded-[14px] border border-line bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-left text-sm">
              <thead className="bg-surface text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-semibold">Received</th>
                  <th className="px-4 py-3 font-semibold">Name & contact</th>
                  <th className="px-4 py-3 font-semibold">Company</th>
                  <th className="px-4 py-3 font-semibold">Service</th>
                  <th className="px-4 py-3 font-semibold">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {inquiries.map((inquiry) => (
                  <tr key={inquiry.id} className="align-top hover:bg-surface/60">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-soft">
                      {Number.isNaN(Date.parse(inquiry.created_at))
                        ? inquiry.created_at
                        : dateTime.format(new Date(inquiry.created_at))}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{inquiry.full_name}</p>
                      <a
                        className="text-xs text-brand hover:underline"
                        href={`mailto:${inquiry.email}`}
                      >
                        {inquiry.email}
                      </a>
                      {inquiry.phone ? (
                        <p className="mt-1 text-xs text-ink-soft">{inquiry.phone}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{inquiry.company || "—"}</td>
                    <td className="px-4 py-3">{inquiry.service}</td>
                    <td className="max-w-xl whitespace-pre-wrap px-4 py-3 leading-relaxed text-ink-soft">
                      {inquiry.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}

function ContestEntryList({
  entries,
  loading,
  error,
  onRefresh,
  onSetStatus,
}: {
  entries: ContestSubmission[] | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSetStatus: (id: string, status: ContestSubmission["status"]) => Promise<void>;
}) {
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const [updating, setUpdating] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<{ id: string; message: string } | null>(null);

  const update = async (id: string, status: ContestSubmission["status"]) => {
    setUpdating(id);
    try {
      await onSetStatus(id, status);
    } finally {
      setUpdating(null);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight">Contest entries</h1>
          <p className="hint mt-1">Approve only public business reels for the Voting Zone.</p>
        </div>
        <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error ? (
        <section className="card border-red-200 p-5">
          <h2 className="font-bold text-bad">Could not load contest entries</h2>
          <p className="mt-2 text-sm text-bad">{error}</p>
        </section>
      ) : null}

      {loading && entries === null ? (
        <p className="text-sm text-ink-soft">Loading contest entries…</p>
      ) : null}
      {entries?.length === 0 ? (
        <section className="card p-5 text-sm text-ink-soft">No reel submissions yet.</section>
      ) : null}

      {entries && entries.length > 0 ? (
        <div className="overflow-hidden rounded-[14px] border border-line bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-[1120px] w-full text-left text-sm">
              <thead className="bg-surface text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-semibold">Received</th>
                  <th className="px-4 py-3 font-semibold">Business & contact</th>
                  <th className="px-4 py-3 font-semibold">Reel</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Votes</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-surface/60">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-soft">
                      {Number.isNaN(Date.parse(entry.created_at))
                        ? entry.created_at
                        : dateTime.format(new Date(entry.created_at))}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{entry.business_name}</p>
                      <p className="mt-1 text-xs text-ink-soft">{entry.contact_name}</p>
                      <a
                        className="text-xs text-brand hover:underline"
                        href={`mailto:${entry.email}`}
                      >
                        {entry.email}
                      </a>
                      {entry.website ? (
                        <a
                          className="mt-1 block max-w-52 truncate text-xs text-brand hover:underline"
                          href={entry.website}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {entry.website}
                        </a>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                        {entry.platform}
                        {entry.category ? ` · ${entry.category}` : ""}
                      </p>
                      <a
                        className="mt-1 block max-w-72 truncate text-brand hover:underline"
                        href={entry.reel_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open public reel ↗
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <details className="mb-3 text-xs" key={JSON.stringify([entry.age_restricted, entry.thumbnail_url])}>
                        <summary className="cursor-pointer font-semibold text-brand">
                          {entry.age_restricted ? "18+ · Edit preview" : "Edit preview"}
                        </summary>
                        <form className="mt-2 grid gap-2" onSubmit={async (event) => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          setUpdating(entry.id);
                          setPreviewError(null);
                          try {
                            await saveContestPreview(entry.id, data.has("restricted"), String(data.get("cover") || "").trim());
                            onRefresh();
                          } catch (error) {
                            setPreviewError({ id: entry.id, message: error instanceof Error ? error.message : "Could not update preview." });
                          } finally {
                            setUpdating(null);
                          }
                        }}>
                          <label>
                            <input type="checkbox" name="restricted" defaultChecked={entry.age_restricted} /> 18+ · Hide preview
                          </label>
                          <label>Cover URL (optional)
                            <input className="block w-44 border p-2" name="cover" type="url" pattern="https://.+" maxLength={500} placeholder="https://" defaultValue={entry.thumbnail_url || ""} />
                          </label>
                          <button className="btn text-xs" disabled={!!updating}>Save preview</button>
                          {previewError?.id === entry.id && <p role="alert" className="text-bad">{previewError.message}</p>}
                        </form>
                      </details>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          entry.status === "approved"
                            ? "bg-green-100 text-green-800"
                            : entry.status === "rejected"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{entry.vote_count}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          disabled={updating === entry.id || entry.status === "approved"}
                          className="btn text-xs disabled:opacity-50"
                          onClick={() => void update(entry.id, "approved")}
                        >
                          Approve
                        </button>
                        <button
                          disabled={updating === entry.id || entry.status === "rejected"}
                          className="btn text-xs disabled:opacity-50"
                          onClick={() => void update(entry.id, "rejected")}
                        >
                          Reject
                        </button>
                        {entry.status !== "pending" ? (
                          <button
                            disabled={updating === entry.id}
                            className="btn text-xs disabled:opacity-50"
                            onClick={() => void update(entry.id, "pending")}
                          >
                            Pending
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}

function SectionCard({
  section,
  source,
  basePath,
  ctx,
}: {
  section: Section;
  source: unknown;
  basePath: Path;
  ctx: Ctx;
}) {
  return (
    <section className="card p-5">
      <h2 className="text-base font-bold">{section.title}</h2>
      {section.help ? <p className="hint mb-4 mt-1">{section.help}</p> : <div className="mb-4" />}

      <div className="grid gap-4">
        {section.fields?.map((field) => (
          <FieldInput
            key={field.path.join(".")}
            field={field}
            value={getAt(source, field.path)}
            basePath={basePath}
            ctx={ctx}
          />
        ))}
      </div>

      {section.repeaters?.map((repeater) => (
        <div key={repeater.path.join(".")} className="mt-6">
          <RepeaterList
            repeater={repeater}
            rows={(getAt(source, repeater.path) as Record<string, unknown>[]) ?? []}
            basePath={basePath}
            ctx={ctx}
          />
        </div>
      ))}
    </section>
  );
}

function PageForm({
  data,
  pageKey,
  ctx,
  onChange,
}: {
  data: Loaded;
  pageKey: string;
  ctx: Ctx;
  onChange: (path: Path, value: unknown) => void;
}) {
  const routeIndex = data.site.routes.findIndex((r) => r.key === pageKey);
  const route = data.site.routes[routeIndex];
  const page = data.pages[pageKey];
  const sections = pageSchema[pageKey] ?? [];

  if (!route || !page) {
    return <p className="text-sm text-ink-soft">That page is not in the content file.</p>;
  }

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-tight">{route.navLabel}</h1>
        <span className="font-mono text-xs text-ink-soft">content/pages/{pageKey}.json</span>
      </div>

      <SearchListing
        route={route}
        seo={page.seo as Seo}
        siteUrl={data.site.site.url}
        isHome={pageKey === "home"}
        isContact={pageKey === "contact"}
        onRoute={(path, value) => onChange(["site", "routes", routeIndex, ...path], value)}
        onSeo={(path, value) => onChange(["pages", pageKey, "seo", ...path], value)}
      />

      <section className="card p-5">
        <h2 className="text-base font-bold">Navigation labels</h2>
        <p className="hint mb-4 mt-1">How this page is named in the header and footer menus.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <FieldInput
            field={{ path: ["navLabel"], label: "Header label", kind: "text" }}
            value={route.navLabel}
            basePath={["site", "routes", routeIndex]}
            ctx={ctx}
          />
          <FieldInput
            field={{ path: ["footerLabel"], label: "Footer label", kind: "text" }}
            value={route.footerLabel}
            basePath={["site", "routes", routeIndex]}
            ctx={ctx}
          />
        </div>
      </section>

      {sections.map((section) => (
        <SectionCard
          key={section.id}
          section={section}
          source={page}
          basePath={["pages", pageKey]}
          ctx={ctx}
        />
      ))}
    </>
  );
}

function CollectionForm({ data, collection, ctx }: { data: Loaded; collection: string; ctx: Ctx }) {
  const repeater = collectionSchema[collection];
  const rows = (data[collection as "services" | "platforms" | "testimonials" | "projects"] ??
    []) as Record<string, unknown>[];

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-tight">{repeater.label}</h1>
        <span className="font-mono text-xs text-ink-soft">content/{collection}.json</span>
      </div>
      <section className="card p-5">
        <RepeaterList repeater={repeater} rows={rows} basePath={[]} ctx={ctx} />
      </section>
    </>
  );
}

function GlobalForm({ data, ctx }: { data: Loaded; ctx: Ctx }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-tight">Site-wide settings</h1>
        <span className="font-mono text-xs text-ink-soft">content/site.json</span>
      </div>
      {globalSchema.map((section) => (
        <SectionCard
          key={section.id}
          section={section}
          source={data.site}
          basePath={["site"]}
          ctx={ctx}
        />
      ))}
    </>
  );
}
