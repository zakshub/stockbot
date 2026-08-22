import { describe, expect, it } from 'vitest';
import {
  detectPreferenceCandidate,
  parseOwnerMemoryCommand,
  validatePreferenceText,
} from '../../src/domain/ownerPreference';

describe('owner preference detection', () => {
  it.each([
    'I prefer short replies',
    'mujhe Roman Urdu pasand hai',
    'مجھے مختصر جواب پسند ہے',
  ])('detects a bounded multilingual candidate: %s', (text) => {
    expect(detectPreferenceCandidate(text)).toBe(text);
  });

  it('does not treat ordinary chat or secrets as memory', () => {
    expect(detectPreferenceCandidate('aaj kya plan hai?')).toBeUndefined();
    expect(validatePreferenceText('my api key is abc')).toBeUndefined();
    expect(validatePreferenceText('OTP 123456')).toBeUndefined();
    expect(validatePreferenceText('https://example.com')).toBeUndefined();
  });

  it('parses explicit lifecycle commands', () => {
    expect(parseOwnerMemoryCommand('remember that short replies')).toEqual({
      kind: 'REMEMBER', text: 'short replies',
    });
    expect(parseOwnerMemoryCommand('yes remember')).toEqual({ kind: 'APPROVE_LATEST' });
    expect(parseOwnerMemoryCommand('forget preference 12')).toEqual({ kind: 'FORGET_ID', id: 12 });
  });
});
