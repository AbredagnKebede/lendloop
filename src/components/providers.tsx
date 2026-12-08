"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useEffect, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { ToastProvider } from "./feedback";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

const appearance = {
  variables: {
    colorPrimary: "#1f6b4a",
    colorBackground: "#fffdf8",
    colorText: "#1c1915",
    colorInputBackground: "#fffdf8",
    borderRadius: "0.75rem",
  },
};

function SyncUser() {
  const { isLoaded, isSignedIn } = useAuth();
  const sync = useMutation(api.users.sync);
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    void sync().catch(() => {
      // The next mutation creates the profile if this one fails.
    });
  }, [isLoaded, isSignedIn, sync]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  if (!convex || !clerkKey) {
    return <ConfigurationNeeded />;
  }
  return (
    <ClerkProvider publishableKey={clerkKey} appearance={appearance}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        <ToastProvider>
          <SyncUser />
          {children}
        </ToastProvider>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

function ConfigurationNeeded() {
  const missing = [
    !clerkKey ? "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY" : null,
    !convexUrl ? "NEXT_PUBLIC_CONVEX_URL" : null,
  ].filter((item): item is string => Boolean(item));

  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-20">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-moss">LendLoop</p>
      <h1 className="mt-3 font-serif text-4xl">Add your keys to start.</h1>
      <p className="mt-3 text-sm leading-6 text-mist">
        Copy <code>.env.example</code> to <code>.env.local</code> and fill in Clerk and Convex.
        <code>CLERK_SECRET_KEY</code> belongs in that file too. The README has the short version.
      </p>
      {missing.length > 0 ? (
        <ul className="mt-6 space-y-2 text-sm">
          {missing.map((name) => (
            <li key={name} className="rounded-xl bg-card px-3 py-2 font-mono text-xs">
              {name}
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
