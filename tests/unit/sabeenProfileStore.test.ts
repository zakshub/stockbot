import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SabeenProfileStore } from '../../src/infrastructure/personality/sabeenProfileStore';
import type { OwnerPreference } from '../../src/domain/types';

function preference(id: number, text: string, status: OwnerPreference['status']): OwnerPreference {
  return {
    id, ownerJid: 'owner', normalizedText: text.toLowerCase(), preferenceText: text,
    sourceKind: 'EXPLICIT', status, createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('SabeenProfileStore', () => {
  it('preserves the private base and replaces only the managed approved appendix', () => {
    const directory = mkdtempSync(join(tmpdir(), 'sabeen-profile-'));
    const path = join(directory, 'sabeen.txt');
    try {
      writeFileSync(path, 'PRIVATE BASE\nstyle rules');
      const store = new SabeenProfileStore(path);
      store.syncApproved([
        preference(1, 'Short replies', 'APPROVED'),
        preference(2, 'Never persisted', 'PENDING'),
      ]);
      expect(store.readCurrentProfile()).toContain('PRIVATE BASE');
      expect(store.readCurrentProfile()).toContain('[preference:1] Short replies');
      expect(store.readCurrentProfile()).not.toContain('Never persisted');
      store.syncApproved([]);
      const current = readFileSync(path, 'utf8');
      expect(current).toContain('PRIVATE BASE');
      expect(current).not.toContain('Short replies');
      expect(store.status().sha256).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
