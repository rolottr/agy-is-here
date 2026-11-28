import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Inter, JetBrains_Mono, Press_Start_2P, Silkscreen } from "next/font/google";
import { SITE_URL } from "@/lib/site-url";
import "./globals.css";

// Only the body face is preloaded. The others swap in when a screen first uses them (HUD labels,
// terminal, nameplates), so the browser never warns about preloaded fonts going unused.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap", preload: false });
const silkscreen = Silkscreen({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-silkscreen",
  display: "swap",
  preload: false,
});
const arcade = Press_Start_2P({ subsets: ["latin"], weight: "400", variable: "--font-arcade", display: "swap", preload: false });

const SITE_TITLE = "AGY IS HERE — Learn Antigravity by rescuing Valencia's lost dogs";
const SITE_DESCRIPTION =
  "A lost puppy, a late night in Valencia, and one command. Learn Antigravity by rescuing Valencia's lost dogs.";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "AGY IS HERE",
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: "/",
  },
  keywords: [
    "AGY IS HERE",
    "Antigravity",
    "Google Antigravity",
    "Valencia",
    "pixel art adventure",
    "interactive coding game",
    "AI coding agent",
    "rescue dogs",
  ],
  authors: [{ name: "Rolo", url: "https://x.com/rolottr" }],
  creator: "@rolottr",
  publisher: "AGY IS HERE",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "AGY IS HERE",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    siteName: "AGY IS HERE",
    type: "website",
    locale: "en_US",
    alternateLocale: ["es_ES"],
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "AGY IS HERE — Learn Antigravity by rescuing Valencia's lost dogs",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    creator: "@rolottr",
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#03040c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${silkscreen.variable} ${arcade.variable} h-full antialiased`}
    >
      <body className="h-full">
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
