import { resolveLocalSupabase } from "./local-supabase";

// Reader for the local mail catcher (mailpit, REST API v1). Used by
// AUTH-FL-01-AC-22 (sign-up sends no mail) and any test that must prove a
// message was or was not sent. Local only: the URL is checked as loopback.

export type CaughtMessage = {
  id: string;
  subject: string;
  to: string[];
  created: string;
};

type MailpitList = {
  messages: {
    ID: string;
    Subject: string;
    To: { Address: string }[];
    Created: string;
  }[];
};

async function call(path: string, init?: RequestInit): Promise<Response> {
  const { mailpitUrl } = resolveLocalSupabase();
  const response = await fetch(`${mailpitUrl}${path}`, init);
  if (!response.ok) {
    throw new Error(`mail catcher ${path} answered ${response.status}`);
  }
  return response;
}

/** Messages in the catcher, optionally only those sent to one address. */
export async function listMessages(
  options: { to?: string } = {},
): Promise<CaughtMessage[]> {
  const query =
    options.to === undefined
      ? "/api/v1/messages?limit=500"
      : `/api/v1/search?limit=500&query=${encodeURIComponent(`to:"${options.to}"`)}`;
  const body = (await (await call(query)).json()) as MailpitList;
  return body.messages.map((message) => ({
    id: message.ID,
    subject: message.Subject,
    to: message.To.map((recipient) => recipient.Address),
    created: message.Created,
  }));
}

/** Deletes every message (or only those sent to one address). */
export async function clearMessages(
  options: { to?: string } = {},
): Promise<void> {
  if (options.to === undefined) {
    await call("/api/v1/messages", { method: "DELETE" });
    return;
  }
  await call(
    `/api/v1/search?query=${encodeURIComponent(`to:"${options.to}"`)}`,
    {
      method: "DELETE",
    },
  );
}
