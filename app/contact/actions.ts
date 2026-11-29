'use server';

import { headers } from 'next/headers';
import { MailNotConfiguredError } from '@/lib/contact/message';
import { deliveryLimiter, submissionLimiter } from '@/lib/contact/rate-limit';
import { parseContactForm, type ContactActionResult } from '@/lib/contact/schema';
import { deliverContactMessage } from '@/lib/contact/send-mail';

const DELIVERY_ERROR =
  'We could not send your message right now. Please email bcptspeechservices@outlook.com or call (509) 499-6047.';
const ACTIVATION_ERROR =
  'Email delivery is waiting for a one-time activation. Please check bcptspeechservices@outlook.com for a FormSubmit “Activate Form” email, click the link, then try again.';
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
      // 535 = authentication rejected (bad password / SMTP AUTH disabled)
      if (code === 535) return 'auth_rejected';
      return `smtp_${code}`;
    }
  }
  if (error instanceof Error && /invalid login|authentication failed/i.test(error.message)) {
    return 'auth_rejected';
  }
  return 'unavailable';
}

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

  try {
    await deliverContactMessage(parsed.message);
    return { ok: true };
  } catch (error) {
    const code = deliveryErrorCode(error);
    console.error(`Contact form delivery failed (${code}).`);
    if (code === 'activation_required') {
      console.error(
        'FormSubmit sent an Activate Form email to bcptspeechservices@outlook.com. Click that link once for the stable site origin (NEXT_PUBLIC_SITE_URL / CONTACT_FORMSUBMIT_ORIGIN), then retry. Do not use VERCEL_URL as the FormSubmit origin.',
      );
      return { ok: false, error: ACTIVATION_ERROR };
    }
    if (code === 'not_configured') {
      console.error(
        'Mail is not configured. Default delivery uses FormSubmit (check the clinic inbox for an Activate Form email), or set RESEND_API_KEY.',
      );
    } else if (code === 'auth_rejected') {
      console.error(
        'Outlook rejected SMTP login (5.7.139 SmtpClientAuthentication disabled is common on Outlook.com). Unset CONTACT_DELIVERY=smtp so FormSubmit is used instead.',
      );
    }
    return { ok: false, error: DELIVERY_ERROR };
  }
}
