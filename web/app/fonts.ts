import { IBM_Plex_Mono, Instrument_Sans } from "next/font/google";

/**
 * UI face (DESIGN 7.1, D-55): Instrument Sans, self-hosted by next/font as one variable file
 * (weights 400 to 600 are used; width stays 100) and preloaded.
 */
export const instrumentSans = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  style: "normal",
  display: "swap",
  variable: "--font-instrument",
});

/** Evidence face: ids, order numbers, models, keys. Not above the fold, so not preloaded. */
export const plexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  subsets: ["latin", "latin-ext"],
  style: "normal",
  display: "swap",
  variable: "--font-plex-mono",
  preload: false,
});
