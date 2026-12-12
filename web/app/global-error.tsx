"use client";

import { instrumentSans, plexMono } from "./fonts";
import "./globals.css";
import { RouteError } from "@/components/states/route-error";

/**
 * Replaces the root layout when it fails; it brings its own document, styles and fonts. It has
 * no access to cookies, so it follows the operating system's theme (DESIGN 12.5).
 */
export default function GlobalError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html
      lang="en"
      data-theme="system"
      className={`${instrumentSans.variable} ${plexMono.variable}`}
    >
      <body>
        <title>Something went wrong · Support Copilot</title>
        <main id="main">
          <RouteError {...props} />
        </main>
      </body>
    </html>
  );
}
