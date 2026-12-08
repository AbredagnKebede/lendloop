import { preloadQuery } from "convex/nextjs";
import type { Preloaded } from "convex/react";
import { PublicCatalog } from "@/components/catalog";
import { HomeCta, PublicHeader } from "@/components/shell";
import { api } from "../../convex/_generated/api";

export const dynamic = "force-dynamic";

async function preloadedTools(): Promise<Preloaded<typeof api.tools.listPublic> | null> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url || url.includes("placeholder")) return null;
  try {
    return await preloadQuery(api.tools.listPublic, {});
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const preloaded = await preloadedTools();
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-moss">
          Neighborhood lending
        </p>
        <h1 className="mt-3 max-w-3xl font-serif text-5xl leading-tight sm:text-6xl">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-mist">
          LendLoop is a small board for tools that would otherwise sit in a garage. Neighbors list
          what they can spare, ask for a few days, and get a reminder if something stays out.
        </p>
        <div className="mt-6">
          <HomeCta signedOutLabel="Sign in to lend or borrow" />
        </div>
        <PublicCatalog preloaded={preloaded} />
      </main>
    </>
  );
}
