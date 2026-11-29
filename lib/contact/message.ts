import type { ContactMessage } from './schema';

/** The only address this form is allowed to deliver to. */
export const CONTACT_RECIPIENT = 'bcptspeechservices@outlook.com';

/** Stable production site — used for public `_url` / logo links. */
export const CANONICAL_SITE_ORIGIN = 'https://bcpt-swart.vercel.app';

/**
 * FormSubmit activation channel already confirmed for this mailbox.
 * Do not swap this for VERCEL_URL or an unactivated public hostname — that
 * re-triggers “Activate Form” and breaks production delivery.
 */
export const FORMSUBMIT_ACTIVATED_ORIGIN = 'http://localhost:3000';

/**
 * Public site origin for `_url` / logo links. May use VERCEL_URL as a last resort
 * because it only affects displayed links, not FormSubmit activation.
 */
export function resolvePublicSiteOrigin(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const vercel = env.VERCEL_URL?.trim().replace(/\/$/, '');
  if (vercel) return `https://${vercel}`;
  return CANONICAL_SITE_ORIGIN;
}

/**
 * FormSubmit keys one-time activation to Origin/Referer. Changing that value
 * (for example using VERCEL_URL, which differs per deploy) re-triggers
 * activation and breaks delivery. Keep this origin stable across environments.
 */
export function resolveFormSubmitOrigin(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicit = env.CONTACT_FORMSUBMIT_ORIGIN?.trim().replace(/\/$/, '');
  if (explicit) return explicit;

  // Intentionally ignore NEXT_PUBLIC_SITE_URL / VERCEL_URL here. Those values
  // change or are not activated, which caused recurring production failures.
  return FORMSUBMIT_ACTIVATED_ORIGIN;
}

const HEADER_CONTROL = /[\u0000-\u001F\u007F\u2028\u2029]/g;
const MIME_HEADER_LINE =
  /^(--|content-|mime-version:|subject:|from:|to:|cc:|bcc:|reply-to:|return-path:|sender:)/i;

export class MailNotConfiguredError extends Error {
  constructor() {
    super('Mail transport is not configured.');
    this.name = 'MailNotConfiguredError';
  }
}

const HOSTNAME_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export type SmtpConfig = {
  user: string;
  password: string;
  host: string;
  port: number;
};

export type BuiltContactEmail = {
  to: typeof CONTACT_RECIPIENT;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  /** Public HTTPS URL for the clinic mark, when a site origin is known. */
  logoUrl: string | null;
};

const PLACEHOLDER_PASSWORDS = new Set([
  'smtp_password',
  'your-microsoft-app-password',
  'changeme',
  'password',
  'secret',
  'app-password-value',
]);

/**
 * Reads SMTP credentials and transport settings from the environment.
 * The authenticated mailbox must be the clinic address. A different SMTP user
 * cannot become the sender or the recipient.
 */
export function assertSmtpConfig(env: Record<string, string | undefined>): SmtpConfig {
  const user = env.SMTP_USER?.trim().replace(/[\r\n]/g, '').toLowerCase() ?? '';
  // Microsoft app passwords are often shown with spaces; accept either form.
  const password = env.SMTP_PASSWORD?.trim().replace(/[\r\n]/g, '').replace(/\s+/g, '') ?? '';
  const host = env.SMTP_HOST?.trim().replace(/[\r\n]/g, '').toLowerCase() ?? '';
  const portRaw = env.SMTP_PORT?.trim().replace(/[\r\n]/g, '') ?? '';
  const port = Number.parseInt(portRaw, 10);

  if (
    user !== CONTACT_RECIPIENT ||
    password.length < 8 ||
    PLACEHOLDER_PASSWORDS.has(password.toLowerCase()) ||
    !HOSTNAME_PATTERN.test(host) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new MailNotConfiguredError();
  }

  return { user: CONTACT_RECIPIENT, password, host, port };
}

function shieldBody(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => (MIME_HEADER_LINE.test(line.trimStart()) ? ` ${line}` : line))
    .join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function siteOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const vercel = env.VERCEL_URL?.trim().replace(/\/$/, '');
  if (vercel) return `https://${vercel}`;
  return null;
}

function resolveLogoUrl(env: Record<string, string | undefined> = process.env): string | null {
  const origin = siteOrigin(env);
  return origin ? `${origin}/bcpt-icon-email.png` : null;
}

function detailRows(message: ContactMessage): Array<{ label: string; value: string }> {
  return [
    { label: 'Name', value: message.name },
    { label: 'Email', value: message.email },
    { label: 'Phone', value: message.phone || 'Not provided' },
    { label: "Child's age", value: message.childAge || 'Not provided' },
  ];
}

function buildPlainText(message: ContactMessage): string {
  return [
    'A visitor submitted the contact form on the Blossoming Connections website.',
    'Reply directly to this email to reach the visitor.',
    '',
    ...detailRows(message).map((row) => `${row.label}: ${shieldBody(row.value)}`),
    '',
    'Message:',
    shieldBody(message.message),
  ].join('\n');
}

/**
 * Builds a multipurpose contact notification: plain text + branded HTML.
 * Visitor text is escaped in HTML and never copied into SMTP headers except reply-to.
 */
export function buildContactEmail(
  message: ContactMessage,
  env: Record<string, string | undefined> = process.env,
): BuiltContactEmail {
  const subjectName = message.name.replace(HEADER_CONTROL, ' ').slice(0, 80);
  const logoUrl = resolveLogoUrl(env);
  const rows = detailRows(message);
  const safeMessage = escapeHtml(message.message).replace(/\r?\n/g, '<br />');
  const logoBlock = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="64" height="64" alt="Blossoming Connections Pediatric Therapy" style="display:block;border:0;outline:none;text-decoration:none;width:64px;height:64px;" />`
    : `<div style="width:64px;height:64px;border-radius:999px;background:#0f766e;color:#ffffff;font:700 18px Georgia,'Times New Roman',serif;text-align:center;line-height:64px;">BC</div>`;

  const detailHtml = rows
    .map(
      (row, index) => `
        <tr>
          <td style="padding:14px 0;${index === 0 ? '' : 'border-top:1px solid #d9ebe8;'}">
            <p style="margin:0 0 4px;font:600 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:0.08em;text-transform:uppercase;color:#0f766e;">${escapeHtml(row.label)}</p>
            <p style="margin:0;font:400 15px/1.5 Georgia,'Times New Roman',serif;color:#134e4a;">${escapeHtml(row.value)}</p>
          </td>
        </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New website message</title>
</head>
<body style="margin:0;padding:0;background:#f3f7f6;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    New contact form message from ${escapeHtml(subjectName)}
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f7f6;margin:0;padding:0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #d7e8e4;">
          <tr>
            <td style="padding:28px 32px 20px;background:linear-gradient(135deg,#0f766e 0%,#115e59 55%,#134e4a 100%);">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td width="72" valign="middle">${logoBlock}</td>
                  <td valign="middle" style="padding-left:16px;">
                    <p style="margin:0 0 4px;font:700 18px/1.3 Georgia,'Times New Roman',serif;color:#ffffff;">Blossoming Connections</p>
                    <p style="margin:0;font:400 13px/1.4 Arial,Helvetica,sans-serif;color:#ccfbf1;">Pediatric Therapy · Website contact</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;">
              <p style="margin:0 0 8px;font:600 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:0.1em;text-transform:uppercase;color:#0f766e;">New BCPT Website message</p>
              <h1 style="margin:0 0 12px;font:700 26px/1.25 Georgia,'Times New Roman',serif;color:#134e4a;">New Message from ${escapeHtml(subjectName)}</h1>
              <p style="margin:0;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:#3f5f5b;">
                A visitor submitted the contact form on the Blossoming Connections Pediatric Therapy website. Use <strong>Reply</strong> to respond directly to their email address.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 12px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f7fbfa;border:1px solid #d9ebe8;border-radius:14px;">
                <tr>
                  <td style="padding:8px 20px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                      ${detailHtml}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 32px 28px;">
              <p style="margin:0 0 10px;font:600 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:0.08em;text-transform:uppercase;color:#0f766e;">Message</p>
              <div style="padding:18px 20px;background:#ffffff;border:1px solid #d9ebe8;border-left:4px solid #0d9488;border-radius:12px;font:400 15px/1.7 Georgia,'Times New Roman',serif;color:#1f3d3a;">
                ${safeMessage}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 28px;border-top:1px solid #e5f0ee;background:#fafcfb;">
              <p style="margin:0;font:400 12px/1.5 Arial,Helvetica,sans-serif;color:#6b8581;">
                Delivered by the Blossoming Connections Pediatric Therapy website contact form.
                Reply-To is set to the visitor so your response goes to them.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    to: CONTACT_RECIPIENT,
    replyTo: message.email,
    subject: `Website message from ${subjectName}`,
    text: buildPlainText(message),
    html,
    logoUrl,
  };
}
