/**
 * Sends one test message using FormSubmit / Resend / SMTP (same order as the app).
 *
 * Usage: npx tsx scripts/smtp-smoke-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocal() {
  const filePath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(filePath)) throw new Error('.env.local not found');

  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq);
    let value = line.slice(eq + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvLocal();

// Avoid server-only guard by calling FormSubmit the same way send-mail does.
const CONTACT_RECIPIENT = 'bcptspeechservices@outlook.com';

const response = await fetch(`https://formsubmit.co/ajax/${CONTACT_RECIPIENT}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Origin: 'http://localhost:3000',
    Referer: 'http://localhost:3000/contact',
  },
  body: JSON.stringify({
    name: 'SMTP Smoke Test',
    email: 'smoke-test@example.com',
    phone: '(509) 499-6047',
    childAge: '2 years old',
    message: 'This is an automated smoke test from scripts/smtp-smoke-test.mjs.',
    _replyto: 'smoke-test@example.com',
    _subject: 'Website message from SMTP Smoke Test',
    _template: 'table',
  }),
});

const payload = await response.json().catch(() => null);
console.log('status', response.status);
console.log(payload);

if (payload?.success === true || payload?.success === 'true') {
  console.log('Send OK via FormSubmit');
  process.exit(0);
}

if (typeof payload?.message === 'string' && /activation/i.test(payload.message)) {
  console.error(
    'FormSubmit needs a one-time activation. Check the inbox for bcptspeechservices@outlook.com, click Activate Form, then re-run this script.',
  );
  process.exit(2);
}

console.error('Send failed');
process.exit(1);
