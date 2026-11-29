import { CONTACT_RECIPIENT } from './message';
import type { ContactMessage } from './schema';

export type FormSubmitBrowserResult =
  | { ok: true }
  | { ok: false; activationRequired?: boolean; error: string };

const DELIVERY_ERROR =
  'We could not send your message right now. Please email bcptspeechservices@outlook.com or call (509) 499-6047.';
const ACTIVATION_ERROR =
  'Email delivery is waiting for a one-time activation. Please check bcptspeechservices@outlook.com for a FormSubmit “Activate Form” email, click the link, then try again.';

/**
 * Delivers from the browser so FormSubmit/Cloudflare sees a real page Origin.
 * Vercel serverless IPs are challenged by Cloudflare and cannot call FormSubmit.
 * No secrets are used — only the public clinic inbox address.
 */
export async function deliverContactViaFormSubmitBrowser(
  message: ContactMessage,
): Promise<FormSubmitBrowserResult> {
  const subjectName = message.name.slice(0, 80);
  const response = await fetch(`https://formsubmit.co/ajax/${CONTACT_RECIPIENT}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      name: message.name,
      email: message.email,
      phone: message.phone || 'Not provided',
      childAge: message.childAge || 'Not provided',
      message: message.message,
      _replyto: message.email,
      _subject: `Website message from ${subjectName}`,
      _template: 'box',
      _url: typeof window !== 'undefined' ? `${window.location.origin}/contact` : undefined,
    }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { success?: string | boolean; message?: string }
    | null;

  const success = payload?.success === true || payload?.success === 'true';
  if (response.ok && success) return { ok: true };

  const detail = payload?.message || `FormSubmit returned HTTP ${response.status}`;
  if (/activation/i.test(detail)) {
    return { ok: false, activationRequired: true, error: ACTIVATION_ERROR };
  }

  return { ok: false, error: DELIVERY_ERROR };
}
