import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-24">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-moss">LendLoop</p>
      <h1 className="mt-3 font-serif text-4xl">That page is not on the board.</h1>
      <p className="mt-3 text-sm text-mist">The link may be old. The tools are still on the main page.</p>
      <Link href="/" className="btn-primary mt-6 inline-flex">
        Back to the board
      </Link>
    </main>
  );
}
