import { IBM_Plex_Mono, Instrument_Sans } from "next/font/google";

export const instrumentSans = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  style: "normal",
  display: "swap",
  variable: "--font-instrument",
});

export const plexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  subsets: ["latin", "latin-ext"],
  style: "normal",
  display: "swap",
  variable: "--font-plex-mono",
  preload: false,
});
