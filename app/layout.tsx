import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
import { Ribbon } from "@/components/shell/Ribbon";
import { isSampleData } from "@/lib/env";

export const metadata: Metadata = {
  title: { default: "Londa", template: "%s · Londa" },
  description: "A weekly working tool for licensed South African bookmakers.",
};

// Runs before first paint so the chosen theme never flashes. Light is the default.
const themeScript = `(function(){try{var t=localStorage.getItem("londa-theme");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t}}catch(e){}})()`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sample = isSampleData();
  // The one-time number proxy.ts made for this request: without it the browser refuses the script.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body data-sample={sample ? "1" : undefined}>
        {sample ? <Ribbon /> : null}
        {children}
      </body>
    </html>
  );
}
