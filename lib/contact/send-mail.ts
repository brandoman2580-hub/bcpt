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

function isOutlookSmtpAuthDisabledError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message;
  if (/5\.7\.139|SmtpClientAuthentication is disabled/i.test(message)) return true;
  if (typeof error === 'object' && error && 'responseCode' in error) {
    return (error as { responseCode?: number }).responseCode === 535;
  }
  return false;
}

function hasSmtpCredentials(env: Record<string, string | undefined> = process.env): boolean {
  try {
    assertSmtpConfig(env);
    return true;
  } catch {
    return false;
  }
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

export type ServerMailDeliveryResult =
  | { status: 'delivered' }
  | { status: 'failed'; error: unknown };

/**
 * Delivers contact mail on the server only.
 * Prefer Resend when configured; otherwise Nodemailer/SMTP to the clinic inbox.
 * FormSubmit is intentionally not used — it requires Activate Form verification.
 */
export async function tryServerMailDelivery(
  message: ContactMessage,
): Promise<ServerMailDeliveryResult> {
  const deliveryPreference = process.env.CONTACT_DELIVERY?.trim().toLowerCase();
  const preferSmtp = deliveryPreference === 'smtp';
  const preferResend = deliveryPreference === 'resend';
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = hasSmtpCredentials();

  if (!preferSmtp && (preferResend || hasResend)) {
    try {
      await deliverWithResend(message);
      return { status: 'delivered' };
    } catch (error) {
      if (!(error instanceof MailNotConfiguredError)) {
        return { status: 'failed', error };
      }
    }
  }

  if (preferSmtp || hasSmtp) {
    try {
      await deliverWithSmtp(message);
      return { status: 'delivered' };
    } catch (error) {
      if (isOutlookSmtpAuthDisabledError(error)) {
        console.error(
          'Outlook SMTP AUTH is disabled for this mailbox (5.7.139). Enable SMTP AUTH for bcptspeechservices@outlook.com or set RESEND_API_KEY.',
        );
      }
      return { status: 'failed', error };
    }
  }

  return {
    status: 'failed',
    error: new MailNotConfiguredError(),
  };
}
