import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { readTheme } from "@/lib/server/theme";
import { themeViewport } from "@/lib/theme";
import { instrumentSans, plexMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Support Copilot", template: "%s · Support Copilot" },
  description: "Review the AI's replies to your store's customer emails.",
  robots: { index: false, follow: false },
};

export async function generateViewport(): Promise<Viewport> {
  return themeViewport(await readTheme());
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await readTheme();
  return (
    <html
      lang="en"
      data-theme={theme}
      className={`${instrumentSans.variable} ${plexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
