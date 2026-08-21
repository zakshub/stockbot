import { ConfigurationError } from './errors.js';

export function normalizePhoneNumber(value: string): string {
  const userPart = value.trim().split('@', 1)[0] ?? '';
  const withoutDevice = userPart.split(':', 1)[0] ?? '';
  const digits = withoutDevice.replace(/[^0-9]/g, '');
  return digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
}

export function phoneNumberToJid(value: string): string {
  const digits = normalizePhoneNumber(value);
  if (!/^\d{10,15}$/.test(digits)) {
    throw new ConfigurationError('WhatsApp phone number is invalid');
  }
  return `${digits}@s.whatsapp.net`;
}

export function normalizeWhatsAppJid(value: string): string {
  const digits = normalizePhoneNumber(value);
  return /^\d{10,15}$/.test(digits) ? `${digits}@s.whatsapp.net` : value.trim().toLowerCase();
}
