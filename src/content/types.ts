/**
 * The shape of the files under content/.
 *
 * The admin panel writes them and the site reads them at build time, so the two
 * ends share these types. Anything optional here is genuinely optional in the
 * JSON â€” the templates fall back rather than render a gap.
 */

/** A heading or paragraph that may carry [g], [gg] and [b] highlight markers. */
export type RichText = string;

export type Seo = {
  title: string;
  description: string;
  /** Overrides the URL derived from the page's slug. */
  canonical?: string;
  /** Overrides site.ogImage for this page. */
  ogImage?: string;
  robots?: string;
};

/** One entry in content/site.json's `routes`. */
export type RouteEntry = {
  key: string;
  /** The URL path, without slashes. The home page uses an empty string. */
  slug: string;
  navLabel: string;
  footerLabel: string;
};

export type SiteSettings = {
  site: {
    url: string;
    name: string;
    tagline: string;
    ogImage: string;
    themeColor: string;
  };
  contact: { email: string; phone: string; phoneHref: string };
  social: { label: string; href: string }[];
  nav: { ctaLabel: string };
  /** An optional homepage poster, managed in the content admin. */
  promotion?: {
    enabled: boolean;
    /** Wide artwork used on desktop and as the fallback for smaller screens. */
    desktopImage: string;
    /** Optional artwork composed specifically for mobile screens. */
    mobileImage: string;
    alt: string;
    /** A page key, site path, or external URL. */
    link: string;
  };
  /** A time-bound contest announcement, editable from the admin Settings screen. */
  contestCampaign?: {
    enabled: boolean;
    /** One responsive campaign artwork, used on desktop and mobile. */
    posterImage?: string;
    posterAlt?: string;
    label: string;
    title: string;
    description: string;
    /** ISO 8601 deadline with an offset, e.g. 2026-12-31T23:59:59+05:00. */
    endsAt: string;
    ctaLabel: string;
    /** Usually /contest, but may be an internal page key or full URL. */
    link: string;
  };
  footer: {
    blurb: string;
    capabilities: string[];
    ctaLabel: string;
    visitTitle: string;
    visitLine: string;
    address: string[];
  };
  /** One per entry, written as "Label | Place | Time zone". The first is headquarters. */
  offices?: string[];
  routes: RouteEntry[];
};

export type Stat = {
  value: number;
  suffix: string;
  label: string;
  accent: boolean;
};

export type Cta = {
  label: string;
  title: RichText;
  subtitle: string;
  buttonLabel: string;
  /** A page key, or an absolute URL. */
  buttonTo: string;
};

export type PageHero = {
  eyebrow: string;
  title: RichText;
  subtitle: string;
};

export type Reason = {
  number: string;
  title: string;
  text: string;
};

export type IconItem = {
  icon: string;
  title: string;
  text: string;
};

export type HomeContent = {
  seo: Seo;
  hero: {
    badge: string;
    /** One chunk per entry; each animates in on its own and they wrap like words. */
    headline: RichText[];
    primaryLabel: string;
    primaryTo: string;
    secondaryLabel: string;
    secondaryTo: string;
    stats: Stat[];
  };
  marquee: string[];
  mission: { label: string; title: RichText; body: RichText };
  servicesSection: { label: string; title: RichText; intro: string; buttonLabel: string };
  why: {
    label: string;
    title: RichText;
    body: string;
    reasons: Reason[];
    captionEyebrow: string;
    captionTitle: string;
  };
  process: { label: string; title: RichText; steps: IconItem[] };
  serve: { label: string; title: RichText; body: string };
  testimonialsSection: { label: string; title: RichText; badge: string };
  cta: Cta;
};

export type ServicesContent = {
  seo: Seo;
  hero: PageHero;
  serviceLinkLabel: string;
  detailLinkLabel?: string;
  cta: Cta;
};

export type PlatformsContent = {
  seo: Seo;
  hero: PageHero;
  /** How tools are chosen; points are written as "Title | Text". */
  approach?: { label: string; title: RichText; intro: string; points: string[] };
  outro: string;
  cta: Cta;
};

export type AboutContent = {
  seo: Seo;
  hero: PageHero;
  story: { label: string; title: RichText; paragraphs: string[] };
  differences: { label: string; items: IconItem[] };
  global?: { label: string; title: RichText; body: string };
  mission: { label: string; title: RichText; body: string };
  cta: Cta;
};

export type ContactContent = {
  seo: Seo;
  hero: PageHero;
  form: {
    title: string;
    hint: string;
    buttonLabel: string;
    sendingLabel: string;
    privacyNote: string;
    successMessage: string;
    errorMessage: string;
    serviceOptions: string[];
    goalOptions?: string[];
    marketOptions?: string[];
    timelineOptions?: string[];
    budgetOptions?: string[];
  };
  aside: { eyebrow: string; title: string; body: string; footnote: string };
  /** The steps after an enquiry, one per entry as "Title | Text". */
  process?: { eyebrow: string; title: string; steps: string[] };
  /** One per entry, written as "Question? | Answer". */
  faq?: { eyebrow: string; title: string; items: string[] };
  footerBlurb: string;
};

export type Service = {
  parent?: string;
  headline?: string;
  icon: string;
  title: string;
  tag: string;
  /** A key in the image registry, e.g. "svc-web". */
  image: string;
  desc: string;
  points: string[];
  /**
   * The service page each bullet point leads to, in the same order as `points`.
   * A parent service's points name its sub-services, so a point links to that
   * page instead of to a section of this one. Blank entries link to the section.
   */
  pointPages?: string[];
  /** The URL segment under /services/. Falls back to the slugified title. */
  slug?: string;
  seo?: { title: string; description: string };
  /** The detail page's overview; paragraphs are separated by a blank line. */
  intro?: string;
  /** One paragraph per bullet point, in the same order as `points`. */
  details?: string[];
  benefits?: string[];
  /** One per entry, written as "Question? | Answer". */
  faqs?: string[];
  /** Portfolio artwork, one per entry: "image-key | Title | Brand | light or dark". */
  gallery?: string[];
  /** The bullet point whose section links to the gallery. */
  galleryPoint?: string;
  /** Portfolio reels, one per entry: "key | Title | Brand", naming video-<key>.mp4 and its poster. */
  videos?: string[];
  /** The bullet point whose section links to the reels. */
  videoPoint?: string;
};

/** One entry in content/projects.json: a case study shown on a service page. */
export type Project = {
  title: string;
  category: string;
  /** The slug of the service whose page shows this project. */
  service: string;
  /** Optional bullet point of that service the project demonstrates. */
  point?: string;
  url: string;
  /** The live-site button text. Defaults to "Visit <domain>". */
  linkLabel?: string;
  /** A key in the image registry, e.g. "project-attend". */
  image: string;
  summary: string;
  challenge: string;
  solution: string;
  outcome?: string;
  /** One per entry, written as "Value | Label". */
  facts: string[];
  /** Plain-language highlights for business readers. */
  business: string[];
  /** Implementation detail for technical readers. */
  technical: string[];
  stack: string[];
  /** Client feedback. The block is hidden until a quote is filled in. */
  quote?: string;
  quoteName?: string;
  quoteRole?: string;
};

export type Platform = {
  icon: string;
  title: string;
  tools: string[];
  /** What the group's tools are used for. */
  desc?: string;
  /** The related service page, written as "Label | service-slug". */
  service?: string;
};

export type Testimonial = {
  initials: string;
  name: string;
  role: string;
  quote: string;
};

/** One entry in content/blog.json: an article, edited in the admin's Blog view. */
export type BlogPost = {
  /** The URL path after /blog/. Lower-case letters, numbers and hyphens. */
  slug: string;
  title: string;
  /** One or two sentences for the listing card, and the fallback description. */
  excerpt: string;
  /** Site-relative path ("/uploads/blog/…") or a full URL. Empty for none. */
  cover: string;
  coverAlt: string;
  author: string;
  /** Publication date, YYYY-MM-DD. */
  date: string;
  category: string;
  tags: string[];
  /** HTML from the editor. Always passed through sanitizeBlogHtml() before rendering. */
  body: string;
  seo: { title: string; description: string };
  /** Drafts are left out of the build entirely, not just hidden. */
  draft?: boolean;
};
