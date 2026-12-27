import { readJsonResponseSafe } from './apiAuthFetch';

export interface WebhookEmailAttachment {
  filename: string;
  content: string;
  contentType?: string;
  encoding?: string;
}

export interface WebhookEmailPayload {
  webhookUrl: string;
  webhookSecret?: string;
  to: string;
  cc?: string;
  subject: string;
  htmlBody: string;
  senderName?: string;
  isTest?: boolean;
  attachment?: WebhookEmailAttachment | null;
}

export interface WebhookEmailResult {
  success: boolean;
  message?: string;
  messageId?: string;
  error?: string;
}

export function isValidWebhookUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function stripDataUrlPrefix(content: string): string {
  if (!content) return '';
  if (content.startsWith('data:')) {
    const idx = content.indexOf(',');
    return idx !== -1 ? content.slice(idx + 1) : content;
  }
  return content;
}

/**
 * Dispatches an email (with optional PDF attachment) to an HTTPS webhook such as a
 * Google Apps Script Web App (`doPost`). Uses `Content-Type: text/plain;charset=utf-8`
 * so browsers perform a simple POST without triggering a CORS OPTIONS preflight
 * (Google Apps Script does not reply to OPTIONS requests).
 */
export async function sendEmailViaWebhook(
  payload: WebhookEmailPayload
): Promise<WebhookEmailResult> {
  const url = (payload.webhookUrl || '').trim();
  if (!isValidWebhookUrl(url)) {
    return {
      success: false,
      error: 'Please enter a valid HTTPS Webhook URL (e.g., https://script.google.com/macros/s/.../exec).',
    };
  }

  let normalizedAttachment: {
    filename: string;
    contentBase64: string;
    contentType: string;
  } | null = null;

  if (payload.attachment?.content && payload.attachment?.filename) {
    const safeFilename = payload.attachment.filename.toLowerCase().endsWith('.pdf')
      ? payload.attachment.filename
      : `${payload.attachment.filename.replace(/\.[^/.]+$/, '')}.pdf`;
    normalizedAttachment = {
      filename: safeFilename,
      contentBase64: stripDataUrlPrefix(payload.attachment.content),
      contentType: payload.attachment.contentType || 'application/pdf',
    };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        secret: (payload.webhookSecret || '').trim(),
        to: payload.to,
        cc: payload.cc || '',
        subject: payload.subject,
        htmlBody: payload.htmlBody,
        senderName: payload.senderName || 'Anupom Trading & Contracting Company - HR & Payroll Department',
        isTest: Boolean(payload.isTest),
        attachment: normalizedAttachment,
      }),
    });

    const { data, errorMessage } = await readJsonResponseSafe<any>(res, 'Email Webhook');
    if (errorMessage) {
      return {
        success: false,
        error: errorMessage,
      };
    }

    if (!res.ok || data?.success === false) {
      return {
        success: false,
        error: data?.error || `Webhook returned HTTP ${res.status}`,
      };
    }

    return {
      success: true,
      message: data?.message || `Email sent via webhook to ${payload.to}.`,
      messageId: data?.messageId || 'WEBHOOK_OK',
    };
  } catch (err: any) {
    return {
      success: false,
      error: `Unable to reach webhook URL: ${err?.message || 'Network or CORS error'}. Verify the Apps Script is deployed as Web app with "Who has access: Anyone".`,
    };
  }
}
