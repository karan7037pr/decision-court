import type { Metadata, Viewport } from "next";
import { Libre_Caslon_Display, Libre_Franklin } from "next/font/google";
import "./globals.css";

const serif = Libre_Caslon_Display({ variable: "--font-caslon", weight: "400", subsets: ["latin"] });
const sans = Libre_Franklin({ variable: "--font-franklin", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "The courtRoom: put your decision on trial",
  description:
    "AI lawyers argue both sides of your decision, a jury of three votes, and a judge explains the verdict.",
};

export const viewport: Viewport = { themeColor: "#24120a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
