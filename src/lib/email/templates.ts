/**
 * Rehevo-branded transactional email templates.
 * The logo is embedded via CID attachment (see mailer.ts).
 */

const COLORS = {
  bg: "#0B0F14",
  card: "#11161C",
  border: "#2A2F36",
  amber: "#F59E3B",
  text: "#EBE6E1",
  textDim: "rgba(235,230,225,0.55)",
  textFaint: "rgba(235,230,225,0.35)",
};

const SERIF = `'Instrument Serif', Georgia, 'Times New Roman', serif`;
const SANS = `'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
const MONO = `'Geist Mono', 'Courier New', monospace`;

function shell({
  preheader,
  heading,
  body,
}: {
  preheader: string;
  heading: string;
  body: string;
}) {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>REHEVO</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.bg};">
  <div style="display:none;max-height:0;overflow:hidden;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${COLORS.bg};">
    <tr>
      <td align="center" style="padding:48px 16px;">
        <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;">

          <!-- Logo -->
          <tr>
            <td style="padding-bottom:40px;">
              <img src="cid:rehevo-logo" alt="REHEVO" width="110" style="display:block;height:auto;" />
            </td>
          </tr>

          <!-- Amber cue -->
          <tr>
            <td style="padding-bottom:24px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="width:8px;height:8px;border-radius:50%;background-color:${COLORS.amber};"></td>
                  <td style="width:48px;height:1px;background-color:${COLORS.amber};font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Heading -->
          <tr>
            <td style="font-family:${SERIF};font-size:34px;line-height:1.15;color:${COLORS.text};padding-bottom:16px;">
              ${heading}
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="font-family:${SANS};font-size:14px;line-height:1.7;color:${COLORS.textDim};padding-bottom:32px;">
              ${body}
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="border-top:1px solid ${COLORS.border};padding-top:28px;">
              <p style="margin:0;font-family:${SANS};font-size:11px;letter-spacing:0.14em;color:${COLORS.textFaint};">
                PREPARE &nbsp;&rarr;&nbsp; REHEARSE &nbsp;&rarr;&nbsp; REFLECT
              </p>
              <p style="margin:10px 0 0;font-family:${SANS};font-size:11px;line-height:1.6;color:${COLORS.textFaint};">
                Private rehearsal environment. If you didn&rsquo;t request this email, you can safely ignore it.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function otpBlock(otp: string) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0;">
      <tr>
        <td style="background-color:${COLORS.card};border:1px solid ${COLORS.border};border-radius:6px;padding:20px 36px;">
          <span style="font-family:${MONO};font-size:32px;letter-spacing:0.35em;color:${COLORS.amber};">${otp}</span>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 8px;font-size:12px;color:${COLORS.textFaint};">
      This code expires in 60 minutes.
    </p>`;
}

function ctaButton(label: string, url: string) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;">
      <tr>
        <td style="background-color:${COLORS.amber};border-radius:3px;">
          <a href="${url}" style="display:inline-block;padding:13px 30px;font-family:${SANS};font-size:13px;font-weight:600;letter-spacing:0.02em;color:${COLORS.bg};text-decoration:none;">
            ${label}
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:20px 0 0;font-size:11px;line-height:1.6;color:${COLORS.textFaint};word-break:break-all;">
      Or paste this link into your browser:<br />
      <a href="${url}" style="color:${COLORS.amber};text-decoration:none;">${url}</a>
    </p>`;
}

export function verificationEmail({
  otp,
  actionUrl,
}: {
  otp: string;
  actionUrl: string;
}) {
  return shell({
    preheader: `Your Rehevo verification code is ${otp}`,
    heading: "Confirm your email.",
    body: `
      <p style="margin:0;">
        Welcome to Rehevo. Use the code below to verify your email address
        and step into your rehearsal room.
      </p>
      ${otpBlock(otp)}
      ${ctaButton("Verify email", actionUrl)}
    `,
  });
}

export function passwordResetEmail({
  otp,
  actionUrl,
}: {
  otp: string;
  actionUrl: string;
}) {
  return shell({
    preheader: `Your Rehevo password reset code is ${otp}`,
    heading: "Reset your password.",
    body: `
      <p style="margin:0;">
        We received a request to reset the password for your Rehevo account.
        Use the code below, or continue with the button.
      </p>
      ${otpBlock(otp)}
      ${ctaButton("Reset password", actionUrl)}
    `,
  });
}

export function welcomeEmail({ name }: { name?: string }) {
  return shell({
    preheader: "Welcome to Rehevo — your rehearsal room is ready.",
    heading: `Welcome to the room${name ? `, ${name}` : ""}.`,
    body: `
      <p style="margin:0 0 16px;">
        Your email is verified and your account is ready. Rehevo is a private
        space to practice the conversations that matter — interviews, pitches,
        presentations, and the difficult ones.
      </p>
      <p style="margin:0;">
        Pick a scenario, step into the room, and rehearse until it feels natural.
      </p>
      ${ctaButton("Start rehearsing", process.env.NEXT_PUBLIC_SITE_URL + "/dashboard")}
    `,
  });
}
