import { AuthCard } from "@/components/AuthCard";
import { BrandLoading } from "@/components/brand-loading";
import { PageTransition } from "@/components/page-transition";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNext } from "@/lib/auth";
import { signInWithGoogle } from "./actions";
import { GoogleSignInButton } from "./GoogleSignInButton";

export const metadata: Metadata = { title: "Đăng nhập · Linktree" };

// V2-24g: sign-in is Google only; accounts come from Eosoft's whitelist.
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <PageTransition>
      <AuthCard title="Đăng nhập Linktree" description="Đăng nhập bằng tài khoản Google của bạn.">
        <Suspense fallback={<BrandLoading />}>
          <Form searchParams={searchParams} />
        </Suspense>
      </AuthCard>
    </PageTransition>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next, error } = await searchParams;
  const destination = safeNext(Array.isArray(next) ? next[0] : next);
  return (
    <form action={signInWithGoogle} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={destination} />
      {error === "google" && (
        <Alert variant="destructive">
          <AlertDescription>Không đăng nhập được với Google. Vui lòng thử lại.</AlertDescription>
        </Alert>
      )}
      {/* V2-24d: signed out because the account is not an active, whitelisted Eosoft user. */}
      {error === "inactive" && (
        <Alert variant="destructive">
          <AlertDescription>
            Tài khoản chưa được cấp quyền. Liên hệ quản trị viên để được thêm vào danh sách truy cập.
          </AlertDescription>
        </Alert>
      )}
      <GoogleSignInButton />
    </form>
  );
}
