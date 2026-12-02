/**
 * The blog articles, resolved into the shape the blog routes consume.
 *
 * Imported only by the blog routes, so no other page bundles the articles.
 * Drafts never get this far: the build strips them from content/blog.json
 * (see blogDraftsPlugin in scripts/content-html.mjs), so an unpublished
 * article is not even in the JavaScript a visitor downloads.
 */
import raw from "../../content/blog.json";
import { site } from "./index";
import type { BlogPost as BlogPostContent } from "./types";
import { blogPlainText, readingMinutes, sanitizeBlogHtml } from "@/lib/blog-html";

export type BlogPost = {
  slug: string;
  path: string;
  title: string;
  excerpt: string;
  cover: string;
  coverAlt: string;
  author: string;
  date: string;
  /** e.g. "15 October 2026". */
  dateLabel: string;
  category: string;
  tags: string[];
  /** Sanitized HTML, safe to render. */
  html: string;
  minutes: number;
  seo: { title: string; description: string };
};

const SITE_URL = site.url.replace(/\/$/, "");

type InternalLink = { label: string; href: string };

/**
 * Spreadsheet-directed links that belong in long-form article copy. The
 * helper below links just the first unlinked text occurrence, never a heading,
 * attribute or an existing anchor.
 */
const INTERNAL_BLOG_LINKS: Record<string, InternalLink[]> = {
  "what-actually-makes-digital-marketing-work": [
    {
      label: "Content Strategy and Creation",
      href: "https://eiretech360.com/services/content-marketing",
    },
  ],
  "are-you-losing-time-to-manual-tasks": [
    {
      label: "Workflow and Process Automation",
      href: "https://eiretech360.com/services/workflow-automation",
    },
  ],
};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function linkFirstTextOccurrence(html: string, link: InternalLink) {
  let linked = false;
  const phrase = escapeRegExp(link.label);
  const expression = new RegExp(`(^|[^\\p{L}\\p{N}])(${phrase})(?![\\p{L}\\p{N}])`, "iu");

  // Splitting around tags and complete anchors keeps existing links intact and
  // ensures we never turn text inside an HTML attribute into a hyperlink.
  return html
    .split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi)
    .map((part) => {
      if (linked || part.startsWith("<")) return part;
      return part.replace(expression, (match, before: string, label: string) => {
        linked = true;
        return `${before}<a href="${link.href}">${label}</a>`;
      });
    })
    .join("");
}

function applyInternalLinks(slug: string, html: string) {
  return (INTERNAL_BLOG_LINKS[slug] ?? []).reduce(linkFirstTextOccurrence, html);
}

/** "2026-10-15" as "15 October 2026", without the visitor's time zone moving the day. */
function formatDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Newest first; the editor's order breaks ties. */
export const posts: BlogPost[] = (raw as BlogPostContent[])
  .filter((post) => !post.draft && post.slug)
  .map((post, index) => ({ post, index }))
  .sort((a, b) => b.post.date.localeCompare(a.post.date) || a.index - b.index)
  .map(({ post }) => {
    const html = sanitizeBlogHtml(applyInternalLinks(post.slug, post.body));
    return {
      slug: post.slug,
      path: `/blog/${post.slug}`,
      title: post.title,
      excerpt: post.excerpt || blogPlainText(html).slice(0, 180),
      cover: post.cover,
      coverAlt: post.coverAlt || post.title,
      author: post.author || site.name,
      date: post.date,
      dateLabel: formatDate(post.date),
      category: post.category,
      tags: post.tags ?? [],
      html,
      minutes: readingMinutes(html),
      seo: {
        title: post.seo?.title || `${post.title} | ${site.name}`,
        description: post.seo?.description || post.excerpt,
      },
    };
  });

export function postBySlug(slug: string): BlogPost | undefined {
  return posts.find((post) => post.slug === slug);
}

/** An absolute URL for an image path, for share tags and structured data. */
export function absoluteUrl(path: string) {
  return /^https?:/i.test(path) ? path : `${SITE_URL}${path}`;
}

/** Other articles, same category first. */
export function relatedPosts(post: BlogPost, count = 3): BlogPost[] {
  const others = posts.filter((p) => p.slug !== post.slug);
  return [
    ...others.filter((p) => p.category === post.category),
    ...others.filter((p) => p.category !== post.category),
  ].slice(0, count);
}
