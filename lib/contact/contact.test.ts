import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertSmtpConfig,
  buildContactEmail,
  CANONICAL_SITE_ORIGIN,
  CONTACT_RECIPIENT,
  FORMSUBMIT_ACTIVATED_ORIGIN,
  MailNotConfiguredError,
  resolveFormSubmitOrigin,
  resolvePublicSiteOrigin,
} from './message';
import { createRateLimiter } from './rate-limit';
import { formatPhoneInput, formatUsPhone, normalizePhoneDigits } from './phone';
import { parseContactForm, validateContactFields, type ContactMessage } from './schema';

function validForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  const values = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '(509) 499-6047',
    childAge: '2 years old',
    message: 'I would like to ask about an evaluation.',
    ...overrides,
  };

  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }

  return formData;
}

function validMessage(overrides: Partial<ContactMessage> = {}): ContactMessage {
  return {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '(509) 499-6047',
    childAge: '2 years old',
    message: 'I would like to ask about an evaluation.',
    ...overrides,
  };
}

test('accepts a complete contact form', () => {
  const parsed = parseContactForm(validForm());
  assert.equal(parsed.status, 'valid');
  if (parsed.status !== 'valid') return;
  assert.equal(parsed.message.email, 'ada@example.com');
  assert.equal('contact_trap' in parsed.message, false);
});

test('rejects header injection in the name and email', () => {
  const name = parseContactForm(validForm({ name: 'Ada\r\nBcc: attacker@example.com' }));
  assert.equal(name.status, 'invalid');

  const email = parseContactForm(validForm({ email: 'ada@example.com\r\nBcc: attacker@example.com' }));
  assert.equal(email.status, 'invalid');
});

test('rejects duplicate fields, files, and unknown fields', () => {
  const duplicate = validForm();
  duplicate.append('email', 'other@example.com');
  assert.equal(parseContactForm(duplicate).status, 'invalid');

  const file = validForm();
  file.append('resume', new Blob(['not allowed']), 'resume.txt');
  assert.equal(parseContactForm(file).status, 'invalid');

  const extra = validForm();
  extra.set('to', 'attacker@example.com');
  const extraResult = parseContactForm(extra);
  assert.equal(extraResult.status, 'invalid');
  if (extraResult.status === 'invalid') {
    assert.equal(extraResult.formError, 'The form could not be submitted.');
    assert.equal(JSON.stringify(extraResult).includes('attacker@example.com'), false);
  }
});

test('ignores Next.js server action fields', () => {
  const formData = validForm();
  formData.set('$ACTION_REF_1', '');
  formData.set('$ACTION_1:0', '{"id":"abc"}');
  formData.set('$ACTION_1:1', 'null');
  const parsed = parseContactForm(formData);
  assert.equal(parsed.status, 'valid');
});

test('rejects a filled honeypot without treating it as a valid message', () => {
  const parsed = parseContactForm(validForm({ contact_trap: 'https://spam.example' }));
  assert.equal(parsed.status, 'bot');
});

test('rejects a short message and an invalid phone number', () => {
  const message = parseContactForm(validForm({ message: 'Hi' }));
  assert.equal(message.status, 'invalid');
  if (message.status === 'invalid') assert.equal(message.fieldErrors?.message, 'Please enter at least 10 characters.');

  const phone = parseContactForm(validForm({ phone: 'call me' }));
  assert.equal(phone.status, 'invalid');
  if (phone.status === 'invalid') assert.match(phone.fieldErrors?.phone ?? '', /phone number/);

  const incomplete = parseContactForm(validForm({ phone: '(509) 499' }));
  assert.equal(incomplete.status, 'invalid');
  if (incomplete.status === 'invalid') assert.match(incomplete.fieldErrors?.phone ?? '', /10-digit/);
});

test('normalizes phone numbers to a US display format', () => {
  const parsed = parseContactForm(validForm({ phone: '15094996047' }));
  assert.equal(parsed.status, 'valid');
  if (parsed.status !== 'valid') return;
  assert.equal(parsed.message.phone, '(509) 499-6047');
});

test('formats phone input as the user types', () => {
  assert.equal(normalizePhoneDigits('1 (509) 499-6047'), '5094996047');
  assert.equal(formatPhoneInput('509'), '(509');
  assert.equal(formatPhoneInput('509499'), '(509) 499');
  assert.equal(formatPhoneInput('5094996047'), '(509) 499-6047');
  assert.equal(formatUsPhone('509.499.6047'), '(509) 499-6047');
});

test('client validation mirrors server rules', () => {
  const valid = validateContactFields({
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '(509) 499-6047',
    childAge: '2 years old',
    message: 'I would like to ask about an evaluation.',
  });
  assert.equal(valid.ok, true);

  const invalid = validateContactFields({
    name: '',
    email: 'not-an-email',
    phone: '(509) 4',
    childAge: '2 <years>',
    message: 'Short',
  });
  assert.equal(invalid.ok, false);
  if (invalid.ok) return;
  assert.equal(invalid.fieldErrors.name, 'Please enter your name.');
  assert.match(invalid.fieldErrors.email ?? '', /email/);
  assert.match(invalid.fieldErrors.phone ?? '', /10-digit/);
  assert.match(invalid.fieldErrors.childAge ?? '', /age/);
  assert.match(invalid.fieldErrors.message ?? '', /10 characters/);
});

test('allows an empty phone and child age', () => {
  const formData = validForm();
  formData.delete('phone');
  formData.delete('childAge');
  const parsed = parseContactForm(formData);
  assert.equal(parsed.status, 'valid');
  if (parsed.status !== 'valid') return;
  assert.equal(parsed.message.phone, '');
  assert.equal(parsed.message.childAge, '');
});

test('builds mail only to the clinic mailbox', () => {
  const email = buildContactEmail(
    validMessage({
      name: 'Ada\r\nBcc: attacker@example.com',
      message: 'Hello\r\nBcc: attacker@example.com\r\n--boundary\r\nContent-Type: text/html',
    }),
    { NEXT_PUBLIC_SITE_URL: 'https://example.com' },
  );

  assert.equal(email.to, CONTACT_RECIPIENT);
  assert.equal(email.replyTo, 'ada@example.com');
  assert.equal(/[\r\n]/.test(email.subject), false);
  assert.match(email.text, /^ /m);
  assert.equal(email.text.includes('\nBcc:'), false);
  assert.equal(email.text.includes('\nContent-Type:'), false);
  assert.match(email.html, /Blossoming Connections/);
  assert.match(email.html, /bcpt-icon-email\.png/);
  assert.equal(email.html.includes('<script'), false);
  assert.match(email.html, /Hello<br \/>/);
  assert.equal(email.logoUrl, 'https://example.com/bcpt-icon-email.png');
});

test('refuses an SMTP login that is not the clinic mailbox', () => {
  const validTransport = {
    SMTP_HOST: 'smtp-mail.outlook.com',
    SMTP_PORT: '587',
  };

  assert.throws(
    () =>
      assertSmtpConfig({
        SMTP_USER: 'attacker@example.com',
        SMTP_PASSWORD: 'long-enough-password',
        ...validTransport,
      }),
    MailNotConfiguredError,
  );
  assert.throws(
    () => assertSmtpConfig({ SMTP_USER: CONTACT_RECIPIENT, SMTP_PASSWORD: '', ...validTransport }),
    MailNotConfiguredError,
  );
  assert.throws(
    () =>
      assertSmtpConfig({
        SMTP_USER: CONTACT_RECIPIENT,
        SMTP_PASSWORD: 'your-microsoft-app-password',
        ...validTransport,
      }),
    MailNotConfiguredError,
  );
  assert.throws(
    () =>
      assertSmtpConfig({
        SMTP_USER: CONTACT_RECIPIENT,
        SMTP_PASSWORD: 'app-password-value',
        SMTP_HOST: 'not a host',
        SMTP_PORT: '587',
      }),
    MailNotConfiguredError,
  );
  assert.throws(
    () =>
      assertSmtpConfig({
        SMTP_USER: CONTACT_RECIPIENT,
        SMTP_PASSWORD: 'app-password-value',
        SMTP_HOST: 'smtp-mail.outlook.com',
        SMTP_PORT: 'abc',
      }),
    MailNotConfiguredError,
  );

  const config = assertSmtpConfig({
    SMTP_USER: 'BCPTSpeechServices@outlook.com',
    SMTP_PASSWORD: 'abcd efgh ijkl mnop',
    ...validTransport,
  });
  assert.equal(config.user, CONTACT_RECIPIENT);
  assert.equal(config.password, 'abcdefghijklmnop');
  assert.equal(config.host, 'smtp-mail.outlook.com');
  assert.equal(config.port, 587);
});

test('keeps FormSubmit activation on a stable origin and never uses VERCEL_URL', () => {
  assert.equal(resolveFormSubmitOrigin({}), FORMSUBMIT_ACTIVATED_ORIGIN);
  assert.equal(
    resolveFormSubmitOrigin({
      VERCEL_URL: 'bcpt-git-feature-team.vercel.app',
      NEXT_PUBLIC_SITE_URL: 'https://bcpt-swart.vercel.app',
    }),
    FORMSUBMIT_ACTIVATED_ORIGIN,
  );
  assert.equal(
    resolveFormSubmitOrigin({
      CONTACT_FORMSUBMIT_ORIGIN: 'https://bcpt-swart.vercel.app/',
      NEXT_PUBLIC_SITE_URL: 'https://example.com',
      VERCEL_URL: 'bcpt-git-feature-team.vercel.app',
    }),
    'https://bcpt-swart.vercel.app',
  );
  assert.equal(
    resolvePublicSiteOrigin({ VERCEL_URL: 'bcpt-swart.vercel.app' }),
    'https://bcpt-swart.vercel.app',
  );
  assert.equal(resolvePublicSiteOrigin({}), CANONICAL_SITE_ORIGIN);
});

test('rate limit closes after the configured number of attempts', () => {
  let time = 0;
  const limiter = createRateLimiter({ limit: 2, windowMs: 1_000, now: () => time });

  assert.equal(limiter.allow('203.0.113.5'), true);
  assert.equal(limiter.allow('203.0.113.5'), true);
  assert.equal(limiter.allow('203.0.113.5'), false);
  assert.equal(limiter.allow('203.0.113.6'), true);

  time = 1_000;
  assert.equal(limiter.allow('203.0.113.5'), true);
});
