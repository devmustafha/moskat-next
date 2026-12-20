/**
 * Photography for the marketing pages: the hospital's own photos from `public/images/`, and
 * Unsplash CDN photos (free to use under the Unsplash License), whose base URL
 * components/ui/photo.tsx extends with sizing parameters.
 */
export type ImageAsset = {
  /** Unsplash CDN base URL, or a path under `public/` starting with "/" (served as it is). */
  src: string;
  /** Intrinsic aspect ratio used for layout; the CDN crops to it. */
  width: number;
  height: number;
  alt: string;
  credit: string;
};

export const images = {
  /** The banner from the hospital's previous website (moskathospital.com). */
  hero: {
    src: "/images/home-hero.jpg",
    width: 1600,
    height: 900,
    alt: "A doctor checks a patient's blood pressure at his bedside while two colleagues review his notes",
    credit: "Moskat Specialist Hospital",
  },
  videoConsultation: {
    src: "https://images.unsplash.com/photo-1758691461932-d0aa0ebf6b31",
    width: 1200,
    height: 900,
    alt: "A doctor speaks with a smiling patient over a video call on a laptop",
    credit: "Vitaly Gariev on Unsplash",
  },
  waitingRoom: {
    src: "https://images.unsplash.com/photo-1629909614456-6b1c5c94cecc",
    width: 1200,
    height: 900,
    alt: "A bright, quiet waiting area with teal sofas and a plant",
    credit: "Benyamin Bohlouli on Unsplash",
  },
} satisfies Record<string, ImageAsset>;
