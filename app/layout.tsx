import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { EmergencyBar } from "@/components/layout/emergency-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { getSiteDetails } from "@/lib/site-details-queries";
import "./globals.css";

// Variable Inter with the optical-size axis: large headings automatically use the tighter display cut.
const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
  variable: "--font-inter",
});

export async function generateMetadata(): Promise<Metadata> {
  const { name, description } = await getSiteDetails();
  return { title: { default: name, template: `%s | ${name}` }, description };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-small focus:text-white"
        >
          Skip to main content
        </a>
        <EmergencyBar />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
