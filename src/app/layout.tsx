import type { ReactNode } from "react";

export const metadata = {
  title: "Expat Tax Compliance Workpaper",
  description: "Zero-PII U.S. expat FBAR, FATCA and Streamlined workpaper tool",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
