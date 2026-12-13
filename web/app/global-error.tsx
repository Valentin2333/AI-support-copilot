"use client";

import { instrumentSans, plexMono } from "./fonts";
import "./globals.css";
import { RouteError } from "@/components/states/route-error";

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
