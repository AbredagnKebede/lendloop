"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "../../convex/_generated/api";

const redirectToBoard = {
  forceRedirectUrl: "/board",
  fallbackRedirectUrl: "/board",
  signUpForceRedirectUrl: "/board",
  signUpFallbackRedirectUrl: "/board",
};

export function SignInCta({ children }: { children: string }) {
  return (
    <div className="signin-cta inline-flex">
      <SignInButton mode="redirect" {...redirectToBoard}>
        {children}
      </SignInButton>
    </div>
  );
}

export function HomeCta({ signedOutLabel }: { signedOutLabel: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (isLoaded && isSignedIn) {
    return (
      <Link href="/board" className="btn-primary">
        Go to board
      </Link>
    );
  }
  return <SignInCta>{signedOutLabel}</SignInCta>;
}

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/80 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="font-serif text-2xl tracking-tight">
          LendLoop
        </Link>
        <HomeCta signedOutLabel="Sign in" />
      </div>
    </header>
  );
}

const links = [
  { href: "/board", label: "Board" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
];

export function AppNav() {
  const pathname = usePathname();
  const me = useQuery(api.users.me);
  const incoming = useQuery(api.loans.pendingIncomingCount) ?? 0;
  const items = me?.role === "admin" ? [...links, { href: "/admin", label: "Admin" }] : links;

  return (
    <header className="sticky top-0 z-20 border-b border-line/80 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
        <Link href="/board" className="mr-2 font-serif text-2xl tracking-tight">
          LendLoop
        </Link>
        <nav aria-label="Account" className="flex flex-1 flex-wrap gap-1">
          {items.map((item) => {
            const current = pathname === item.href;
            const showCount = item.href === "/incoming" && incoming > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`rounded-full px-3 py-2 text-sm font-medium ${
                  current ? "bg-ink text-white" : "text-ink hover:bg-white"
                }`}
              >
                {item.label}
                {showCount ? (
                  <span className="ml-2 rounded-full bg-moss px-1.5 py-0.5 text-xs text-white">
                    {incoming}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {me?.name ? <span className="hidden text-sm text-mist sm:inline">{me.name}</span> : null}
          <UserButton />
        </div>
      </div>
    </header>
  );
}
