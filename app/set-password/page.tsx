import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = {
  title: "Set your password",
  robots: { index: false, follow: false },
};

/**
 * Where a doctor's invite email lands (/set-password#token=…, lib/auth/invite.ts). The token stays
 * in the browser (ResetPasswordForm reads it from the fragment); this page never sees it.
 */
export default function SetPasswordPage() {
  return (
    <AuthPage
      title="Set your password"
      description="Choose the password for your doctor account. Pick one you don’t use anywhere else."
      footer={
        <>
          Already set it?{" "}
          <Link href="/sign-in" className="link">
            Sign in
          </Link>
          .
        </>
      }
    >
      <ResetPasswordForm invite />
    </AuthPage>
  );
}
