/**
 * Renders a sample branded contact notification to a local HTML preview file.
 * Usage: node scripts/preview-contact-email.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const sample = {
  name: 'Jordan Lee',
  email: 'jordan.lee@example.com',
  phone: '(509) 555-0142',
  childAge: '3 years',
  message:
    "Hi! We're looking for early language support for our toddler. He'd love play-based sessions, and we're available weekday mornings.\n\nThank you!",
};

// Inline a minimal copy of the HTML builder so this script stays dependency-light.
function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const logoUrl = pathToFileURL(path.join(root, 'public', 'bcpt-icon-email.png')).href;
const rows = [
  { label: 'Name', value: sample.name },
  { label: 'Email', value: sample.email },
  { label: 'Phone', value: sample.phone },
  { label: "Child's age", value: sample.childAge },
];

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

const safeMessage = escapeHtml(sample.message).replace(/\r?\n/g, '<br />');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Contact email preview</title>
</head>
<body style="margin:0;padding:0;background:#f3f7f6;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f7f6;margin:0;padding:0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #d7e8e4;">
          <tr>
            <td style="padding:28px 32px 20px;background:linear-gradient(135deg,#0f766e 0%,#115e59 55%,#134e4a 100%);">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td width="72" valign="middle">
                    <img src="${logoUrl}" width="64" height="64" alt="Blossoming Connections Pediatric Therapy" style="display:block;border:0;outline:none;text-decoration:none;width:64px;height:64px;" />
                  </td>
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
              <p style="margin:0 0 8px;font:600 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:0.1em;text-transform:uppercase;color:#0f766e;">New message</p>
              <h1 style="margin:0 0 12px;font:700 26px/1.25 Georgia,'Times New Roman',serif;color:#134e4a;">Someone reached out through the website</h1>
              <p style="margin:0;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:#3f5f5b;">
                A visitor submitted the contact form. Use <strong>Reply</strong> to respond directly to their email address.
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

const outDir = path.join(root, '.tmp');
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'contact-email-preview.html');
writeFileSync(outFile, html, 'utf8');
console.log(outFile);
