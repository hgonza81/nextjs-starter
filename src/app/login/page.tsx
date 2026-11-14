import type { Metadata } from "next";

import { redirectSignedInVisitor } from "@/app/_lib/redirect-signed-in-visitor";
import { AuthLayout } from "@/components/layout/auth-layout";
import { TextLink } from "@/components/ui/text-link";
import { authCopy, LoginForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: authCopy.login.title,
};

/** Login screen (AUTH-FR-05): no description line (wireframes 2.2); the form is a client component. */
export default async function LoginPage() {
  await redirectSignedInVisitor();
  return (
    <AuthLayout
      title={authCopy.login.title}
      footer={
        <p className="flex flex-col items-center gap-1">
          <span>{authCopy.login.signUpPrompt}</span>
          <TextLink href="/signup">{authCopy.login.signUpLink}</TextLink>
        </p>
      }
    >
      <LoginForm />
    </AuthLayout>
  );
}
