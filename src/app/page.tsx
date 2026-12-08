import { PublicCatalog } from "@/components/catalog";
import { PublicHeader, SignInCta } from "@/components/shell";

export default function HomePage() {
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
          <SignInCta>Sign in to lend or borrow</SignInCta>
        </div>
        <PublicCatalog />
      </main>
    </>
  );
}
