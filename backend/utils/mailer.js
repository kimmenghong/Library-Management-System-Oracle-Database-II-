const nodemailer = require('nodemailer');

function createTransporter() {
  const host = process.env.EMAIL_HOST || process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.EMAIL_PORT || process.env.SMTP_PORT || 587);
  const secure = (process.env.EMAIL_SECURE || process.env.SMTP_SECURE) === 'true' || port === 465;
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASSWORD || process.env.SMTP_PASS;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
    tls: {
      rejectUnauthorized: false
    }
  });
}

async function sendOtpEmail(toAddress, otpCode) {
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASSWORD || process.env.SMTP_PASS;
  const targetEmail = toAddress;
  const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_FROM || `"Library Management System" <${user || targetEmail}>`;

  if (!targetEmail) {
    const errorMsg = 'Unable to send OTP email. The staff account does not have a configured email address.';
    console.error(`[SMTP ERROR] ${errorMsg}`);
    return { success: false, error: errorMsg };
  }

  if (!user) {
    const errorMsg = 'Unable to send OTP email. EMAIL_USER / SMTP_USER configuration missing in backend/.env.';
    console.error(`[SMTP ERROR] ${errorMsg}`);
    return { success: false, error: errorMsg };
  }

  if (!pass) {
    const errorMsg = 'Unable to send OTP email. EMAIL_PASSWORD / SMTP_PASS configuration missing in backend/.env.';
    console.error(`[SMTP ERROR] ${errorMsg}`);
    return { success: false, error: errorMsg };
  }

  const transporter = createTransporter();

  const mailOptions = {
    from: fromAddress,
    to: targetEmail,
    subject: 'Library Management System - Password Reset OTP',
    html: `
      <div style="font-family: Arial, sans-serif; padding: 25px; color: #1e293b; max-width: 500px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
        <h2 style="color: #2563eb; margin-top: 0; font-size: 20px;">Library Management System</h2>
        <p style="font-size: 15px; color: #334155;">Hello,</p>
        <p style="font-size: 15px; color: #334155;">Your password reset verification code is:</p>
        <div style="font-size: 36px; font-weight: 700; letter-spacing: 6px; color: #0f172a; background: #f8fafc; padding: 18px; text-align: center; border-radius: 8px; margin: 20px 0; border: 1px dashed #cbd5e1;">
          ${otpCode}
        </div>
        <p style="font-size: 14px; color: #64748b; margin-bottom: 10px;">This OTP will expire in 10 minutes.</p>
        <p style="font-size: 14px; color: #dc2626; margin-bottom: 20px; font-weight: bold;">Do not share this OTP with anyone for security reasons.</p>
        <p style="font-size: 14px; color: #64748b;">If you did not request a password reset, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 20px 0;">
        <p style="font-size: 13px; color: #94a3b8; margin: 0;">Regards,<br><strong>Library Management System</strong></p>
      </div>
    `,
    text: `Hello,\n\nYour password reset verification code is:\n\n${otpCode}\n\nThis OTP will expire in 10 minutes.\n\nDo not share this OTP with anyone for security reasons.\n\nIf you did not request a password reset, please ignore this email.\n\nRegards,\nLibrary Management System`
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`[SMTP SUCCESS] OTP email successfully sent to ${targetEmail}. Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[SMTP ERROR] Failed to send email to ${targetEmail}:`, err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  sendOtpEmail
};
