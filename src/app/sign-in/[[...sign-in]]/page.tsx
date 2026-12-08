import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main id="main" className="grid min-h-screen place-items-center px-4 py-16">
      <SignIn
        forceRedirectUrl="/board"
        fallbackRedirectUrl="/board"
        signUpForceRedirectUrl="/board"
        signUpFallbackRedirectUrl="/board"
      />
    </main>
  );
}
