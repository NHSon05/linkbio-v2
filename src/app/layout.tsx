import type { Metadata } from "next";
import { Toaster } from "@/components/ui/sonner";
import { Be_Vietnam_Pro, DM_Sans, Geist_Mono, Inter, Manrope, Sora } from "next/font/google";
import "./globals.css";

const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// The page fonts (FONTS in schemas/page-v2.ts); the renderer reads them as var(--font-<name>) (fontStack).
// Sora is the default font, so only Sora is preloaded; the others are @font-face rules the browser
// downloads only when a page uses them. Sora and DM Sans have no Vietnamese subset on Google Fonts.
const sora = Sora({ variable: "--font-sora", subsets: ["latin", "latin-ext"], display: "swap" });
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "vietnamese"],
  display: "swap",
  preload: false,
});
const inter = Inter({ variable: "--font-inter", subsets: ["latin", "vietnamese"], display: "swap", preload: false });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin", "latin-ext"], display: "swap", preload: false });
const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam-pro",
  // Not a variable font: the weights the renderer uses (normal, medium, semibold, bold).
  weight: ["400", "500", "600", "700"],
  subsets: ["latin", "vietnamese"],
  display: "swap",
  preload: false,
});
const fonts = [geistMono, sora, manrope, inter, dmSans, beVietnamPro].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: "Linktree",
  description: "Quản trị landing page link-in-bio: template, layout, theme, preview.",
  icons: {
    icon: {
      url: "/logo/linktree.png?v=brandmark",
      type: "image/png",
      sizes: "204x204",
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${fonts} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        {/* Top: the editor's save/publish bar is at the bottom right, where toasts would cover it. */}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
