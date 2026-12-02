import type { ReactNode } from "react";
import { Globe } from "lucide-react";

// lucide-react 1.x ships no brand marks. Static monochrome outlines in lucide's 24px stroke style:
// instagram, facebook and youtube from lucide's former set (ISC), tiktok, twitter (X) and spotify from Tabler Icons (MIT),
// zalo drawn here (speech bubble with a Z), whatsapp from Tabler Icons (MIT), email = lucide's mail (ISC).
const MARKS: Record<string, ReactNode> = {
  instagram: (
    <>
      <rect width="20" height="20" x="2" y="2" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  facebook: (
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  ),
  tiktok: (
    <path d="M21 7.917v4.034a9.948 9.948 0 0 1-5-1.951v4.5a6.5 6.5 0 1 1-8-6.326v4.326a2.5 2.5 0 1 0 4 2V3h4.083A6.005 6.005 0 0 0 21 7.917z" />
  ),
  youtube: (
    <>
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3z" />
    </>
  ),
  twitter: (
    <>
      <path d="M4 4l11.733 16H20L8.267 4z" />
      <path d="m4 20 6.768-6.768m2.46-2.46L20 4" />
    </>
  ),
  spotify: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 11.973c2.5-1.473 5.5-.973 7.5.527" />
      <path d="M9 15c1.5-1 4-1 5 .5" />
      <path d="M7 9c2-1 6-2 10 .5" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
      <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
    </>
  ),
  email: (
    <>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  zalo: (
    <>
      <path d="M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-5l-5 3v-3a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" />
      <path d="M9 8.5h6l-6 5h6" />
    </>
  ),
};

/** Icon of a profile social link; "website" and unknown networks get a globe. */
export function SocialIcon({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  // hasOwn: `type` is user data, so "constructor" and friends must not reach Object.prototype.
  if (!Object.hasOwn(MARKS, type))
    return <Globe aria-hidden className={className} />;
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {MARKS[type]}
    </svg>
  );
}
