/**
 * Verifies Nodemailer/SMTP login against the configured clinic mailbox.
 * Does not print secrets. Exit 0 only when SMTP AUTH succeeds.
 *
 * Usage: node scripts/smtp-smoke-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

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
const user = (process.env.SMTP_USER || '').trim().toLowerCase();
const password = (process.env.SMTP_PASSWORD || '').trim().replace(/\s+/g, '');
const host = (process.env.SMTP_HOST || '').trim().toLowerCase();
const port = Number.parseInt((process.env.SMTP_PORT || '').trim(), 10);

if (user !== CONTACT_RECIPIENT || !password || !host || !Number.isInteger(port)) {
  console.error('SMTP_* env is missing or SMTP_USER is not the clinic inbox.');
  process.exit(1);
}

console.log('SMTP host:', host);
console.log('SMTP port:', port);
console.log('SMTP user:', user);

const transport = nodemailer.createTransport({
  host,
  port,
  secure: port === 465,
  requireTLS: port !== 465,
  auth: { user, pass: password },
});

try {
  await transport.verify();
  console.log('SMTP verify: OK');
  process.exit(0);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('SMTP verify FAIL:', message.slice(0, 400));
  if (/5\.7\.139|SmtpClientAuthentication is disabled/i.test(message)) {
    console.error(
      'Enable SMTP AUTH for the clinic mailbox (https://aka.ms/smtp_auth_disabled). SMTP_PASSWORD alone is not enough.',
    );
  }
  process.exit(2);
} finally {
  transport.close();
}
