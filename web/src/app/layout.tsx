import type { Metadata } from "next";
import { Suspense } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/anybody/standard.css";
import "@fontsource/oswald/600.css";
import "@fontsource/oswald/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "flag-icons/css/flag-icons.min.css";
import "./globals.css";
import { BottomNav } from "@/components/bottom-nav";
import { ToTop } from "@/components/to-top";
import { Footer, Header, LiveBanner } from "@/components/chrome";
import { INTRO_SCRIPT } from "@/components/intro";

export const metadata: Metadata = {
  title: { default: "Mercato: what is a footballer actually worth?", template: "%s | Mercato" },
  description:
    "Fair values for every player in Europe's top five leagues, from how they play, with a range and the reasons, next to Transfermarkt.",
  metadataBase: new URL("https://mercato.kanishka-sarkar.com"),
  applicationName: "Mercato",
  openGraph: {
    type: "website",
    siteName: "Mercato",
    url: "https://mercato.kanishka-sarkar.com",
    title: "Mercato: what is a footballer actually worth?",
    description: "Fair values for every player in Europe's top five leagues, with a range and the reasons, next to Transfermarkt.",
  },
  twitter: { card: "summary_large_image" },
  // filled in once the site is verified in Google Search Console (see the README)
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};

// tells Google the site's name, so results read "Mercato" rather than the domain
const SITE_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Mercato",
  alternateName: ["Mercato football valuations", "Mercato by Kanishka Sarkar"],
  url: "https://mercato.kanishka-sarkar.com/",
  description: "Fair values for every player in Europe's top five football leagues.",
  creator: { "@type": "Person", name: "Kanishka Sarkar" },
});

// suppressHydrationWarning on <html>: the home intro's inline script adds a class to it
// before React loads
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_JSON_LD }} />
      </head>
      <body className="flex min-h-full flex-col">
        <Header />
        <Suspense fallback={null}>
          <LiveBanner />
        </Suspense>
        <main className="flex-1">{children}</main>
        <Footer />
        <BottomNav />
        <ToTop />
      </body>
    </html>
  );
}
