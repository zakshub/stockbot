import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SignalBotCommandHandler } from '../app/signalBotCommandHandler.js';
import { createDatabaseContext } from '../database/index.js';
import { FixedClock } from '../shared/clock.js';

function assertIncludes(value: string, expected: string): void {
  if (!value.includes(expected)) {
    throw new Error(`Smoke assertion failed: expected output to include ${expected}`);
  }
}

async function main(): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), 'psx-signalbot-smoke-'));
  const database = createDatabaseContext(join(directory, 'smoke.sqlite'), {
    seedTimestamp: '2026-08-21T06:00:00.000Z',
  });
  const handler = new SignalBotCommandHandler({
    repositories: database,
    clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
    timeZone: 'Asia/Karachi',
  });

  try {
    assertIncludes(await handler.handle({ senderId: 'smoke', text: 'portfolio' }), 'EFERT');
    await handler.handle({ senderId: 'smoke', text: 'cash 30000' });
    await handler.handle({ senderId: 'smoke', text: 'buying power 12000' });
    assertIncludes(
      await handler.handle({
        senderId: 'smoke',
        text: 'price EFERT 190 low 185 high 195 volume 250000 bid 600 ask 400',
      }),
      'snapshot recorded',
    );
    const prediction = await handler.handle({ senderId: 'smoke', text: 'predict EFERT' });
    assertIncludes(prediction, 'Estimated probability:');
    assertIncludes(prediction, 'Market trend');
    assertIncludes(prediction, 'Volume');
    assertIncludes(await handler.handle({ senderId: 'smoke', text: 'buy table' }), 'aggregate');
    await handler.handle({ senderId: 'smoke', text: 'close EFERT 192' });
    assertIncludes(await handler.handle({ senderId: 'smoke', text: 'review today' }), 'Reviewed: 1');
    console.log('Smoke test PASS');
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error('Smoke test failed', error);
  process.exitCode = 1;
});
