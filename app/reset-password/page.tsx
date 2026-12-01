import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
};

/**
 * Where the reset email's link lands (/reset-password#token=…). The token stays in the browser
 * (ResetPasswordForm reads it from the fragment); this page never sees it.
 */
export default function ResetPasswordPage() {
  return (
    <AuthPage
      title="Choose a new password"
      description="Pick a password you don’t use anywhere else. Saving it signs you out on every device."
      footer={
        <>
          Need a new link?{" "}
          <Link href="/forgot-password" className="link">
            Ask for one
          </Link>
          .
        </>
      }
    >
      <ResetPasswordForm />
    </AuthPage>
  );
}
