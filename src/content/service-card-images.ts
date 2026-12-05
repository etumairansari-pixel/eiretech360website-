import ai640 from "@/assets/service-cards/ai-640.webp";
import ai960 from "@/assets/service-cards/ai-960.webp";
import app640 from "@/assets/service-cards/app-640.webp";
import app960 from "@/assets/service-cards/app-960.webp";
import atl640 from "@/assets/service-cards/atl-640.webp";
import atl960 from "@/assets/service-cards/atl-960.webp";
import automation640 from "@/assets/service-cards/automation-640.webp";
import automation960 from "@/assets/service-cards/automation-960.webp";
import brand640 from "@/assets/service-cards/brand-640.webp";
import brand960 from "@/assets/service-cards/brand-960.webp";
import design640 from "@/assets/service-cards/design-640.webp";
import design960 from "@/assets/service-cards/design-960.webp";
import marketing640 from "@/assets/service-cards/marketing-640.webp";
import marketing960 from "@/assets/service-cards/marketing-960.webp";
import video640 from "@/assets/service-cards/video-640.webp";
import video960 from "@/assets/service-cards/video-960.webp";
import web640 from "@/assets/service-cards/web-640.webp";
import web960 from "@/assets/service-cards/web-960.webp";

type CardImage = { src: string; srcSet: string };

function responsiveImage(small: string, large: string): CardImage {
  return { src: large, srcSet: `${small} 640w, ${large} 960w` };
}

/**
 * The service listing only needs a compact, cropped image. Keeping the full
 * photography for the detail page avoids downloading a 1400px source on a
 * phone for a card that renders at roughly a third of that width.
 */
const images: Record<string, CardImage> = {
  "digital-marketing": responsiveImage(marketing640, marketing960),
  "marketing-business-automation": responsiveImage(automation640, automation960),
  "brand-management": responsiveImage(brand640, brand960),
  "atl-ttl-campaigns": responsiveImage(atl640, atl960),
  "website-development": responsiveImage(web640, web960),
  "app-development": responsiveImage(app640, app960),
  "custom-ai-development": responsiveImage(ai640, ai960),
  "graphic-design": responsiveImage(design640, design960),
  "video-editing-animation": responsiveImage(video640, video960),
};

export function serviceCardImage(slug: string, fallback: string): CardImage {
  return images[slug] ?? { src: fallback, srcSet: fallback };
}
