import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import type { OwnerPreference } from '../../domain/types.js';

const MANAGED_MARKER = '\n\n---\n## APPLICATION-MANAGED OWNER PREFERENCES\n';

export interface SabeenProfileStatus {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly modifiedAt: string;
}

export interface SabeenProfilePort {
  readCurrentProfile(): string;
  syncApproved(preferences: readonly OwnerPreference[]): void;
  status(): SabeenProfileStatus;
}

export class SabeenProfileStore implements SabeenProfilePort {
  public constructor(public readonly path: string) {}

  public readCurrentProfile(): string {
    if (!existsSync(this.path)) {
      throw new Error(`Private Sabeen source is missing: ${this.path}`);
    }
    const profile = readFileSync(this.path, 'utf8').trim();
    if (profile === '') throw new Error('Private Sabeen source is empty');
    return profile;
  }

  public syncApproved(preferences: readonly OwnerPreference[]): void {
    const current = this.readCurrentProfile();
    const base = current.split(MANAGED_MARKER, 1)[0]?.trimEnd() ?? current;
    const approved = preferences.filter((item) => item.status === 'APPROVED');
    const appendix = approved.length === 0
      ? `${MANAGED_MARKER}\n_No confirmed preferences yet._\n`
      : `${MANAGED_MARKER}\n${approved
          .map((item) => `- [preference:${item.id}] ${item.preferenceText}`)
          .join('\n')}\n`;
    const temporary = join(
      dirname(this.path),
      `.${basename(this.path)}.${process.pid}.${Date.now()}.tmp`,
    );
    try {
      writeFileSync(temporary, `${base}${appendix}`, { encoding: 'utf8', mode: 0o600 });
      renameSync(temporary, this.path);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
  }

  public status(): SabeenProfileStatus {
    const bytes = readFileSync(this.path);
    const stat = statSync(this.path);
    return {
      path: this.path,
      bytes: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      modifiedAt: stat.mtime.toISOString(),
    };
  }
}
