const issuer =
  process.env.CLERK_JWT_ISSUER_DOMAIN ?? "https://example.clerk.accounts.dev";

const authConfig = {
  providers: [
    {
      domain: issuer,
      applicationID: "convex",
    },
  ],
};

export default authConfig;
