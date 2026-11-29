import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import {
  assertSmtpConfig,
  buildContactEmail,
  CONTACT_RECIPIENT,
  MailNotConfiguredError,
} from './message';
import type { ContactMessage } from './schema';

const EMAIL_LOGO_CID = 'bcpt-icon@blossoming-connections';

function assertResendKey(env: Record<string, string | undefined>): string {
  const key = env.RESEND_API_KEY?.trim() ?? '';
  if (!key || key === 'RESEND_API_KEY' || !key.startsWith('re_')) {
    throw new MailNotConfiguredError();
  }
  return key;
}

function withCidLogo(html: string, logoUrl: string | null): string {
  if (!logoUrl) {
    return html.replace(
      /src="[^"]*bcpt-icon-email\.png"/i,
      `src="cid:${EMAIL_LOGO_CID}"`,
    );
  }
  return html.replace(logoUrl, `cid:${EMAIL_LOGO_CID}`);
}

async function loadEmailLogo(): Promise<Buffer> {
  const logoPath = path.join(process.cwd(), 'public', 'bcpt-icon-email.png');
  return readFile(logoPath);
}

async function deliverWithResend(message: ContactMessage): Promise<void> {
  const apiKey = assertResendKey(process.env);
  const email = buildContactEmail(message);

  if (email.to !== CONTACT_RECIPIENT) {
    throw new Error('Refusing to deliver to an unexpected recipient.');
  }

  const resend = new Resend(apiKey);
  const from =
    process.env.RESEND_FROM?.trim() || 'Blossoming Connections <onboarding@resend.dev>';
  const logo = await loadEmailLogo();

  const { error } = await resend.emails.send({
    from,
    to: [email.to],
    replyTo: email.replyTo,
    subject: email.subject,
    text: email.text,
    html: withCidLogo(email.html, email.logoUrl),
    attachments: [
      {
        filename: 'bcpt-icon-email.png',
        content: logo,
        contentId: EMAIL_LOGO_CID,
        contentType: 'image/png',
      },
    ],
  });

  if (error) {
    const err = new Error(error.message || 'Resend delivery failed');
    Object.assign(err, {
      responseCode: typeof error.statusCode === 'number' ? error.statusCode : undefined,
    });
    throw err;
  }
}

/**
 * Delivers via FormSubmit's AJAX API. Works with Outlook.com recipients without
 * SMTP AUTH. FormSubmit only supports its built-in templates (not custom HTML).
 */
async function deliverWithFormSubmit(message: ContactMessage): Promise<void> {
  const email = buildContactEmail(message);
  if (email.to !== CONTACT_RECIPIENT) {
    throw new Error('Refusing to deliver to an unexpected recipient.');
  }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

  const response = await fetch(`https://formsubmit.co/ajax/${CONTACT_RECIPIENT}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: siteUrl,
      Referer: `${siteUrl}/contact`,
    },
    body: JSON.stringify({
      name: message.name,
      email: message.email,
      phone: message.phone || 'Not provided',
      childAge: message.childAge || 'Not provided',
      message: message.message,
      _replyto: message.email,
      _subject: email.subject,
      _template: 'box',
    }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { success?: string | boolean; message?: string }
    | null;

  const success = payload?.success === true || payload?.success === 'true';
  if (!response.ok || !success) {
    const detail = payload?.message || `FormSubmit returned HTTP ${response.status}`;
    const err = new Error(detail);
    if (/activation/i.test(detail)) {
      Object.assign(err, { responseCode: 403, code: 'formsubmit_activation_required' });
    }
    throw err;
  }
}

async function deliverWithSmtp(message: ContactMessage): Promise<void> {
  const { user, password, host, port } = assertSmtpConfig(process.env);
  const email = buildContactEmail(message);
  const useImplicitTls = port === 465;
  const logo = await loadEmailLogo();

  if (email.to !== CONTACT_RECIPIENT) {
    throw new Error('Refusing to deliver to an unexpected recipient.');
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: useImplicitTls,
    requireTLS: !useImplicitTls,
    servername: host,
    name: 'blossoming-connections',
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    auth: { user, pass: password },
    logger: false,
    debug: false,
    transactionLog: false,
    disableFileAccess: true,
    disableUrlAccess: true,
    maxRecipients: 1,
    tls: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
      servername: host,
    },
  });

  try {
    await transport.sendMail({
      from: `Blossoming Connections <${user}>`,
      to: email.to,
      replyTo: email.replyTo,
      envelope: { from: user, to: email.to },
      subject: email.subject,
      text: email.text,
      html: withCidLogo(email.html, email.logoUrl),
      attachments: [
        {
          filename: 'bcpt-icon-email.png',
          content: logo,
          cid: EMAIL_LOGO_CID,
          contentType: 'image/png',
          contentDisposition: 'inline',
        },
      ],
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  } finally {
    transport.close();
  }
}

/**
 * Delivers one contact message to the clinic mailbox.
 * Order: Resend (branded HTML) → FormSubmit (reliable Outlook path) → SMTP fallback.
 * Set CONTACT_DELIVERY=smtp to force the branded HTML SMTP path.
 * Personal Outlook.com mailboxes often block SMTP AUTH (5.7.139).
 */
export async function deliverContactMessage(message: ContactMessage): Promise<void> {
  if (process.env.RESEND_API_KEY?.trim()) {
    await deliverWithResend(message);
    return;
  }

  const preferSmtp = process.env.CONTACT_DELIVERY?.trim().toLowerCase() === 'smtp';
  if (preferSmtp) {
    await deliverWithSmtp(message);
    return;
  }

  try {
    await deliverWithFormSubmit(message);
  } catch (error) {
    // If SMTP credentials exist, try them as a last resort (branded HTML).
    try {
      assertSmtpConfig(process.env);
    } catch {
      throw error;
    }
    await deliverWithSmtp(message);
  }
}
