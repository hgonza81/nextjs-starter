"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { signOut } from "../actions/sign-out";
import { authCopy } from "../copy";

const { dashboard: copy, shared } = authCopy;

/**
 * "Log out" control for the dashboard top bar (AUTH-FR-07, AUTH-FL-04).
 *
 * While the request runs the button is `aria-disabled` (focus kept) and shows
 * "Logging out…"; a ref guard also drops a second activation that lands before
 * React re-renders, so a double-click sends one request (AC-5). On success the
 * action redirects to `/login`. On failure the user stays here and an error
 * toast offers "Try again"; this button stays the permanent retry path.
 */
export function LogOutButton() {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const isInFlight = useRef(false);

  async function handleLogOut() {
    if (isInFlight.current) {
      return;
    }
    isInFlight.current = true;
    setIsSigningOut(true);

    try {
      const result = await signOut({});
      // Success redirects on the server; a returned result is a failure.
      if (!result.ok && result.error.type === "forbidden") {
        // The session is already gone (for example another tab signed out).
        router.replace("/login");
        return;
      }
      if (!result.ok) {
        showErrorToast(copy.signOutError.message);
      }
    } catch {
      // The request itself failed (offline, server unreachable).
      showErrorToast(shared.networkFailure);
    } finally {
      isInFlight.current = false;
      setIsSigningOut(false);
    }
  }

  function showErrorToast(message: string) {
    toast.error(message, {
      action: { label: copy.signOutError.action, onClick: handleLogOut },
    });
  }

  return (
    <Button
      variant="ghost"
      isLoading={isSigningOut}
      onClick={() => void handleLogOut()}
    >
      {isSigningOut ? copy.loggingOut : copy.logOut}
    </Button>
  );
}
