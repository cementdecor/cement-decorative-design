function sanitizeExternalUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function sanitizePortraitUrl(value: string | undefined): string {
  if (!value) return "/assets/artisan-portrait.jpg";
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) {
    return trimmed;
  }
  return "/assets/artisan-portrait.jpg";
}

const rawWhatsapp = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "919943555349";
const whatsappDigits = rawWhatsapp.replace(/\D/g, "") || "919943555349";

const rawPhone = process.env.NEXT_PUBLIC_PHONE_NUMBER || "+91 9943555349";
const phoneDigits = rawPhone.replace(/\D/g, "") || whatsappDigits;

const artisanName = (process.env.NEXT_PUBLIC_ARTISAN_NAME || "").trim() || "Luffy";

export const SITE_CONFIG = {
  studioName: process.env.NEXT_PUBLIC_STUDIO_NAME || "Cement Decorative Design",
  tagline: "Decorative cement work, shaped by hand.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  credit: "Designed & Developed by Poovarason",
  artisan: {
    name: artisanName,
    portraitUrl: sanitizePortraitUrl(process.env.NEXT_PUBLIC_ARTISAN_PORTRAIT_URL),
    experienceYears: "20+ years",
    experienceStat: "20+",
    bioParagraphs: [
      `With over twenty years of hands-on experience in cement decorative work, lead artisan ${artisanName} has crafted ceiling medallions, carved pillars, wall reliefs, murals, and elevation ornamentation for homes, showrooms, and commercial façades.`,
      "Work spans custom on-site moulding, layered relief carving, and structural detailing — proportioned cleanly to match your architect’s drawings and stay crisp for decades.",
      "Every project follows a disciplined craft process: thorough surface prep, calibrated cement mixes, controlled curing, and a careful final finish before handover.",
    ],
  },
  contact: {
    whatsappNumber: whatsappDigits,
    phoneDisplay: rawPhone,
    phoneHref: `tel:+${phoneDigits}`,
    address: process.env.NEXT_PUBLIC_STUDIO_ADDRESS || "Edappadi, Salem, Tamil Nadu",
    email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "cementdecor.official@gmail.com",
    facebookUrl: sanitizeExternalUrl(process.env.NEXT_PUBLIC_FACEBOOK_URL),
    instagramUrl: sanitizeExternalUrl(process.env.NEXT_PUBLIC_INSTAGRAM_URL),
  },
  defaultCategories: [
    { name: "Ceiling Design", slug: "ceiling-design" },
    { name: "Pillar Design", slug: "pillar-design" },
    { name: "Wall Design", slug: "wall-design" },
    { name: "Mural Art", slug: "mural-art" },
    { name: "Elevation Design", slug: "elevation-design" },
  ],
} as const;

export function getWhatsAppUrl(
  message = "Hello, I would like to discuss a cement design project."
): string {
  return `https://wa.me/${SITE_CONFIG.contact.whatsappNumber}?text=${encodeURIComponent(message)}`;
}
