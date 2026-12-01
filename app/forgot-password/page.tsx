import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";
import { AuthPage } from "@/components/auth/auth-page";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Forgot your password",
  robots: { index: false, follow: false },
};

/** Ask for a password reset link. Signed-in people change their password in their account instead. */
export default async function ForgotPasswordPage() {
  if (await getSession()) redirect("/account");

  return (
    <AuthPage
      title="Forgot your password?"
      description="Enter the email you sign in with, and we’ll send you a link to choose a new password."
      footer={
        <>
          Remembered it?{" "}
          <Link href="/sign-in" className="link">
            Sign in
          </Link>
          .
        </>
      }
    >
      <ForgotPasswordForm />
    </AuthPage>
  );
}
