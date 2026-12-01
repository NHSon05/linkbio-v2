function loopbackUrl(value: string, variable: string) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(variable + " must be a local HTTP origin for E2E.");
  }
  return url.origin;
}

export const supabaseUrl = loopbackUrl(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  "NEXT_PUBLIC_SUPABASE_URL",
);
if (
  process.env.SUPABASE_URL &&
  loopbackUrl(process.env.SUPABASE_URL, "SUPABASE_URL") !== supabaseUrl
) {
  throw new Error("E2E Supabase URLs must point to the same local stack.");
}

export const e2eBaseUrl = loopbackUrl(
  process.env.E2E_BASE_URL || "http://127.0.0.1:3100",
  "E2E_BASE_URL",
);
function localKey(value: string | undefined): string {
  if (!value)
    throw new Error("Set both Supabase keys for the local E2E stack.");
  return value;
}

export const publishableKey = localKey(
  process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
export const secretKey = localKey(process.env.SUPABASE_SECRET_KEY);
