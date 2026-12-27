import type { Metadata } from "next";
import "./globals.css";
import { ByokKeyBar } from "@/components/ByokKeyBar";

export const metadata: Metadata = {
  title: "AI Study & Quiz Buddy | Gemini-Powered Learning",
  description:
    "Paste your notes or pick any topic to ask an AI tutor, generate interactive flashcards, and take instant practice quizzes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
        <ByokKeyBar />
      </body>
    </html>
  );
}
