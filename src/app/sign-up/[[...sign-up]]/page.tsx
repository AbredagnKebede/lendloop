import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main id="main" className="grid min-h-screen place-items-center px-4 py-16">
      <SignUp
        forceRedirectUrl="/board"
        fallbackRedirectUrl="/board"
        signInForceRedirectUrl="/board"
        signInFallbackRedirectUrl="/board"
      />
    </main>
  );
}
