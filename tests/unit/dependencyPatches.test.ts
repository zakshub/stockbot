import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('security patches', () => {
  it('does not serialize libsignal session objects to stdout or stderr', () => {
    const sourcePath = require.resolve('libsignal/src/session_record.js');
    const source = readFileSync(sourcePath, 'utf8');
    expect(source).not.toContain('console.info("Closing session:", session)');
    expect(source).not.toContain('console.warn("Session already closed", session)');
    expect(source).not.toContain('console.info("Opening session:", session)');
  });
});
