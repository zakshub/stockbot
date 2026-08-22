const MAX_PREFERENCE_LENGTH = 240;
const SENSITIVE_PATTERN = /(?:https?:\/\/|\b(?:api[ _-]?key|password|passcode|otp|secret|bearer|access[ _-]?token|private[ _-]?key)\b|\b(?:\d[ -]?){13,19}\b)/i;

const AUTO_PATTERNS: readonly RegExp[] = [
  /\b(?:i prefer|i like|i don't like|i do not like|please always)\b/i,
  /\b(?:mujhe .+ pasand (?:hai|nahi)|meri preference|hamesha)\b/i,
  /(?:مجھے .+ پسند (?:ہے|نہیں)|میری ترجیح|ہمیشہ)/u,
];

export type OwnerMemoryCommand =
  | { readonly kind: 'REMEMBER'; readonly text: string }
  | { readonly kind: 'APPROVE_LATEST' }
  | { readonly kind: 'REJECT_LATEST' }
  | { readonly kind: 'LIST_APPROVED' }
  | { readonly kind: 'LIST_PENDING' }
  | { readonly kind: 'APPROVE_ID'; readonly id: number }
  | { readonly kind: 'REJECT_ID'; readonly id: number }
  | { readonly kind: 'FORGET_ID'; readonly id: number };

export function normalizePreferenceText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

export function validatePreferenceText(text: string): string | undefined {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean === '' || clean.length > MAX_PREFERENCE_LENGTH || SENSITIVE_PATTERN.test(clean)) {
    return undefined;
  }
  return clean;
}

export function detectPreferenceCandidate(text: string): string | undefined {
  const clean = validatePreferenceText(text);
  return clean !== undefined && AUTO_PATTERNS.some((pattern) => pattern.test(clean))
    ? clean
    : undefined;
}

export function parseOwnerMemoryCommand(text: string): OwnerMemoryCommand | undefined {
  const phrase = text.trim().replace(/\s+/g, ' ');
  const normalized = phrase.toLowerCase();
  if (normalized === 'yes remember') return { kind: 'APPROVE_LATEST' };
  if (normalized === 'no forget') return { kind: 'REJECT_LATEST' };
  if (normalized === 'what do you remember about me') return { kind: 'LIST_APPROVED' };
  if (normalized === 'show pending preferences') return { kind: 'LIST_PENDING' };
  const remember = phrase.match(/^remember that\s+(.+)$/i);
  if (remember?.[1] !== undefined) return { kind: 'REMEMBER', text: remember[1] };
  const byId = normalized.match(/^(approve|reject|forget) preference (\d+)$/);
  if (byId?.[1] !== undefined && byId[2] !== undefined) {
    const id = Number(byId[2]);
    if (!Number.isSafeInteger(id) || id <= 0) return undefined;
    return byId[1] === 'approve'
      ? { kind: 'APPROVE_ID', id }
      : byId[1] === 'reject'
        ? { kind: 'REJECT_ID', id }
        : { kind: 'FORGET_ID', id };
  }
  return undefined;
}

export function looksLikeOwnerMemoryCommand(text: string): boolean {
  const normalized = text.trim().replace(/\s+/g, ' ').toLowerCase();
  return normalized.startsWith('remember that ') ||
    normalized === 'yes remember' ||
    normalized === 'no forget' ||
    normalized === 'what do you remember about me' ||
    normalized === 'show pending preferences' ||
    /^(?:approve|reject|forget) preference\b/.test(normalized);
}
