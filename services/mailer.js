'use strict';

const nodemailer = require('nodemailer');

/**
 * Sends alert notifications via SMTP when configured, or logs safely in demo mode.
 */
function createMailer(config) {
  const hasSmtp = Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
  let transporter = null;

  if (hasSmtp) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }

  async function deliverAlert({ to, subject, text }) {
    if (!hasSmtp || !to) {
      const msg = `[MAILER DEMO MODE] Would send "${subject}" to ${to || 'subscribed-students'}: ${text}`;
      console.log(msg);
      return { status: 'demo_logged' };
    }

    try {
      await transporter.sendMail({
        from: config.smtp.from,
        to,
        subject,
        text,
      });
      return { status: 'smtp_sent' };
    } catch (err) {
      console.error('SMTP delivery error:', err.message);
      return { status: `smtp_failed:${err.message.slice(0, 80)}` };
    }
  }

  return { deliverAlert, isSmtpConfigured: hasSmtp };
}

module.exports = { createMailer };
