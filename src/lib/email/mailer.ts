import nodemailer, { type Transporter } from "nodemailer";
import path from "path";
import { serverEnv } from "@/env";
import {
  verificationEmail,
  passwordResetEmail,
  welcomeEmail,
} from "./templates";

const FROM_NAME = "Rehevo";
const LOGO_CID = "rehevo-logo";

let transporter: Transporter | null = null;

function getTransporter() {
  if (transporter) return transporter;
  const user = serverEnv.USER_EMAIL;
  const pass = serverEnv.APP_PASSWORD;
  if (!user || !pass) {
    throw new Error("USER_EMAIL and APP_PASSWORD must be set to send email");
  }
  transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
  return transporter;
}

const logoAttachment = {
  filename: "rehevo-logo.png",
  path: path.join(process.cwd(), "public", "rehevo-logo.png"),
  cid: LOGO_CID,
};

async function send(to: string, subject: string, html: string) {
  await getTransporter().sendMail({
    from: `${FROM_NAME} <${serverEnv.USER_EMAIL}>`,
    to,
    subject,
    html,
    attachments: [logoAttachment],
  });
}

export function sendVerificationEmail(
  to: string,
  { otp, actionUrl }: { otp: string; actionUrl: string }
) {
  return send(to, "Your Rehevo verification code", verificationEmail({ otp, actionUrl }));
}

export function sendPasswordResetEmail(
  to: string,
  { otp, actionUrl }: { otp: string; actionUrl: string }
) {
  return send(to, "Reset your Rehevo password", passwordResetEmail({ otp, actionUrl }));
}

export function sendWelcomeEmail(to: string, { name }: { name?: string }) {
  return send(to, "Welcome to Rehevo", welcomeEmail({ name }));
}
