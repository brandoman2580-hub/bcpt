/**
 * Sends one test message via Resend using the current process env.
 * Usage: vercel env run -e production -- node scripts/resend-smoke-test.mjs
 */
import { Resend } from 'resend';

const CONTACT_RECIPIENT = 'bcptspeechservices@outlook.com';
const key = (process.env.RESEND_API_KEY || '').trim();
const from =
  (process.env.RESEND_FROM || '').trim().replace(/[\r\n]/g, '') ||
  'Blossoming Connections <onboarding@resend.dev>';

console.log('RESEND_API_KEY present:', Boolean(key));
console.log('RESEND_API_KEY length:', key.length);
console.log('RESEND_API_KEY starts with re_:', key.startsWith('re_'));
console.log('RESEND_FROM:', JSON.stringify(from));

if (!key) {
  console.error('RESEND_API_KEY is missing in this environment.');
  process.exit(1);
}

const resend = new Resend(key);
const { data, error } = await resend.emails.send({
  from,
  to: [CONTACT_RECIPIENT],
  replyTo: 'resend-smoke-test@example.com',
  subject: 'Website message from Resend Smoke Test',
  text: 'Automated Resend smoke test from scripts/resend-smoke-test.mjs.',
});

if (error) {
  console.error('Resend error:', JSON.stringify(error, null, 2));
  process.exit(2);
}

console.log('Resend OK:', data);
process.exit(0);
