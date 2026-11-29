/**
 * Sends one test message using FormSubmit with the same origin rules as the app.
 *
 * Usage: node scripts/smtp-smoke-test.mjs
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

const CONTACT_RECIPIENT = 'bcptspeechservices@outlook.com';
const CANONICAL_SITE_ORIGIN = 'https://bcpt-swart.vercel.app';
const FORMSUBMIT_ACTIVATED_ORIGIN = 'http://localhost:3000';

function resolveFormSubmitOrigin(env) {
  const explicit = env.CONTACT_FORMSUBMIT_ORIGIN?.trim().replace(/\/$/, '');
  if (explicit) return explicit;
  return FORMSUBMIT_ACTIVATED_ORIGIN;
}

function resolvePublicSiteOrigin(env) {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const vercel = env.VERCEL_URL?.trim().replace(/\/$/, '');
  if (vercel) return `https://${vercel}`;
  return CANONICAL_SITE_ORIGIN;
}

const formOrigin = resolveFormSubmitOrigin(process.env);
const publicOrigin = resolvePublicSiteOrigin(process.env);

console.log('FormSubmit origin:', formOrigin);
console.log('Public site origin:', publicOrigin);

const response = await fetch(`https://formsubmit.co/ajax/${CONTACT_RECIPIENT}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Origin: formOrigin,
    Referer: `${formOrigin}/contact`,
  },
  body: JSON.stringify({
    name: 'SMTP Smoke Test',
    email: 'smoke-test@example.com',
    phone: '(509) 499-6047',
    childAge: '2 years old',
    message: 'This is an automated smoke test from scripts/smtp-smoke-test.mjs.',
    _replyto: 'smoke-test@example.com',
    _subject: 'Website message from SMTP Smoke Test',
    _template: 'box',
    _url: `${publicOrigin}/contact`,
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
    'FormSubmit needs a one-time activation for this origin. Check bcptspeechservices@outlook.com for Activate Form, click it, then re-run.',
  );
  process.exit(2);
}

console.error('Send failed');
process.exit(1);
