'use server';

import { headers } from 'next/headers';
import { MailNotConfiguredError } from '@/lib/contact/message';
import { deliveryLimiter, submissionLimiter } from '@/lib/contact/rate-limit';
import { parseContactForm, type ContactActionResult } from '@/lib/contact/schema';
import { tryServerMailDelivery } from '@/lib/contact/send-mail';

const DELIVERY_ERROR =
  'We could not send your message right now. Please email bcptspeechservices@outlook.com or call (509) 499-6047.';
const RATE_LIMIT_ERROR =
  'Too many messages were sent from this network. Please wait a few minutes and try again.';
const FORM_ERROR = 'The form could not be submitted.';

function clientAddress(headerStore: Headers): string {
  const realIp = headerStore.get('x-real-ip');
  const forwarded = headerStore.get('x-forwarded-for');
  const candidate = (realIp || forwarded?.split(',')[0] || 'unknown').trim();
  const safe = candidate.replace(/[^a-zA-Z0-9:.\-]/g, '').slice(0, 64);
  return safe || 'unknown';
}

function deliveryErrorCode(error: unknown): string {
  if (error instanceof MailNotConfiguredError) return 'not_configured';
  if (error instanceof Error && /activation/i.test(error.message)) return 'activation_required';
  if (typeof error === 'object' && error && 'responseCode' in error) {
    const code = error.responseCode;
    if (typeof code === 'number') {
      if (code === 535) return 'auth_rejected';
      return `smtp_${code}`;
    }
  }
  if (error instanceof Error && /invalid login|authentication failed/i.test(error.message)) {
    return 'auth_rejected';
  }
  return 'unavailable';
}

/**
 * Validates and rate-limits the contact form. Delivers on the server when Resend
 * (or opt-in SMTP) is configured; otherwise returns `clientDelivery` so the
 * browser can finish via FormSubmit (Cloudflare blocks FormSubmit from Vercel).
 */
export async function sendContactMessage(
  _previous: ContactActionResult | null,
  formData: FormData,
): Promise<ContactActionResult> {
  const headerStore = await headers();
  const address = clientAddress(headerStore);

  if (!submissionLimiter.allow(address)) {
    return { ok: false, error: RATE_LIMIT_ERROR };
  }

  const parsed = parseContactForm(formData);
  if (parsed.status === 'bot') {
    return { ok: false, error: FORM_ERROR };
  }
  if (parsed.status === 'invalid') {
    return { ok: false, error: parsed.formError, fieldErrors: parsed.fieldErrors };
  }

  if (!deliveryLimiter.allow(address)) {
    return { ok: false, error: RATE_LIMIT_ERROR };
  }

  const delivery = await tryServerMailDelivery(parsed.message);
  if (delivery.status === 'delivered') {
    return { ok: true };
  }
  if (delivery.status === 'use_client_formsubmit') {
    return { ok: true, clientDelivery: parsed.message };
  }

  const code = deliveryErrorCode(delivery.error);
  const detail =
    delivery.error instanceof Error ? delivery.error.message.slice(0, 240) : String(delivery.error);
  console.error(`Contact form delivery failed (${code}): ${detail}`);
  if (code === 'auth_rejected') {
    console.error(
      'Outlook rejected SMTP login (5.7.139). Unset CONTACT_DELIVERY=smtp or set RESEND_API_KEY.',
    );
  }
  return { ok: false, error: DELIVERY_ERROR };
}
