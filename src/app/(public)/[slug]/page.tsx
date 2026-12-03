import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { BioPage } from "@/lib/renderer/BioPage";
import { getPublishedPage } from "@/lib/publishing/published";

type Params = Promise<{ slug: string }>;

// PUB-02 / V2-14b: public pages live at /{slug} and render the live version only. The first visit renders and stores the page;
// "Xuất bản", rename and delete refresh it through updateTag().
export default function PublicPage({ params }: { params: Params }) {
  return <PublishedContent params={params} />;
}

async function PublishedContent({ params }: { params: Params }) {
  const { slug } = await params;
  const page = await getPublishedPage(slug);
  if (!page) notFound();
  // Old addresses moved for good; the proxy answers 308 first, this covers client navigations.
  if ("redirectTo" in page) permanentRedirect(page.redirectTo);
  return (
    <PageTransition>
      <main className="grid min-h-dvh">
        <BioPage site={page.site} />
      </main>
    </PageTransition>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublishedPage(slug);
  if (!page || "redirectTo" in page) return {};
  const { title, subtitle } = page.site.profile;
  return { title, description: subtitle || undefined };
}
