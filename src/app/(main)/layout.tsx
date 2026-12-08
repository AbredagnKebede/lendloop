import { AppNav } from "@/components/shell";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppNav />
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
        {children}
      </main>
    </>
  );
}
