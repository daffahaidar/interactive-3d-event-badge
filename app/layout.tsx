import type { Metadata } from "next";
import { Anton, Inter, Poppins } from "next/font/google";
import "@/styles/globals.css";

const inter = Inter({ subsets: ["latin"] });
// Drawn onto the card by components/band.tsx, which finds them through these CSS variables.
const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-anton",
});
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Interactive 3D Event Badge",
  description: "An interactive 3D event badge",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${poppins.variable}`}
      suppressHydrationWarning
    >
      <body className={inter.className}>{children}</body>
    </html>
  );
}
