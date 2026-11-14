import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PersonaRAG – Personal AI",
  description:
    "An intelligent AI assistant powered by Retrieval-Augmented Generation (RAG) that answers questions about Bhavani Shankar's background, experience, projects, skills, and certifications.",
  openGraph: {
    title: "PersonaRAG – Personal AI",
    description:
      "An intelligent AI assistant powered by Retrieval-Augmented Generation (RAG) that answers questions about Bhavani Shankar's background, experience, projects, skills, and certifications.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
