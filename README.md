This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Browser tests with EOS-SOFT

Start a disposable local EOS-SOFT Supabase stack with the Linktree migrations applied and `linktree` included in the Data API exposed schemas. The tests create employees, Social Pages and Linktrees in that database.

In the EOS-SOFT workspace, save the local settings from `supabase status -o env` to a temporary file outside Git. From the LinkBio workspace, load that file and run the suite.

```sh
source /path/to/local-supabase.env
export SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${PUBLISHABLE_KEY:-$ANON_KEY}"
export SUPABASE_PUBLISHABLE_KEY="$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
export SUPABASE_SECRET_KEY="${SECRET_KEY:-$SERVICE_ROLE_KEY}"
pnpm exec playwright install chromium
pnpm build
pnpm e2e
```

The suite starts LinkBio at `http://127.0.0.1:3100`. Set `PLAYWRIGHT_CHANNEL=chrome` to use a local Chrome installation. Playwright requires a loopback Supabase URL. The fixture signs in through local Supabase Auth and exercises the resulting session through the same server and RLS checks as the dashboard. Google OAuth and deployed environments are verified separately.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
# linkbio-v2
