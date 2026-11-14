import type { Metadata } from "next";

import { redirectSignedInVisitor } from "@/app/_lib/redirect-signed-in-visitor";
import { AuthLayout } from "@/components/layout/auth-layout";
import { TextLink } from "@/components/ui/text-link";
import { authCopy, SignUpForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: authCopy.signUp.title,
};

/** Sign-up screen (AUTH-FR-01): the layout and the link to log in; the form is a client component. */
export default async function SignUpPage() {
  await redirectSignedInVisitor();
  return (
    <AuthLayout
      title={authCopy.signUp.title}
      description={authCopy.signUp.description}
      footer={
        <p className="flex flex-col items-center gap-1">
          <span>{authCopy.signUp.loginPrompt}</span>
          <TextLink href="/login">{authCopy.signUp.loginLink}</TextLink>
        </p>
      }
    >
      <SignUpForm />
    </AuthLayout>
  );
}
