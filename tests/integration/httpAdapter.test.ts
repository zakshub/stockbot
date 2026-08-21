import { afterEach, describe, expect, it } from 'vitest';
import { HttpWhatsAppAdapter } from '../../src/adapters/whatsapp/httpWhatsAppAdapter';
import type { TextMessageHandler } from '../../src/app/ports/textMessageHandler';

describe('HttpWhatsAppAdapter', () => {
  let adapter: HttpWhatsAppAdapter | undefined;

  afterEach(async () => {
    await adapter?.stop();
  });

  it('exposes health and delegates a valid message', async () => {
    const seen: Array<{ senderId: string; text: string }> = [];
    const handler: TextMessageHandler = {
      async handle(message) {
        seen.push(message);
        return `handled: ${message.text}`;
      },
    };

    adapter = new HttpWhatsAppAdapter(handler, {
      host: '127.0.0.1',
      port: 0,
      maxBodyBytes: 1024,
    });
    await adapter.start();
    const port = adapter.boundPort;
    expect(port).toBeTypeOf('number');

    const health = await fetch(`http://127.0.0.1:${String(port)}/health`);
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: 'ok' });

    const response = await fetch(`http://127.0.0.1:${String(port)}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ senderId: 'owner', text: 'portfolio' }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      senderId: 'owner',
      message: 'handled: portfolio',
    });
    expect(seen).toEqual([{ senderId: 'owner', text: 'portfolio' }]);
  });

  it('rejects unsupported content and oversized payloads without invoking the handler', async () => {
    let calls = 0;
    const handler: TextMessageHandler = {
      async handle() {
        calls += 1;
        return 'unexpected';
      },
    };

    adapter = new HttpWhatsAppAdapter(handler, {
      host: '127.0.0.1',
      port: 0,
      maxBodyBytes: 32,
    });
    await adapter.start();
    const port = adapter.boundPort;

    const unsupported = await fetch(`http://127.0.0.1:${String(port)}/messages`, {
      method: 'POST',
      body: 'portfolio',
    });
    expect(unsupported.status).toBe(415);

    const oversized = await fetch(`http://127.0.0.1:${String(port)}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ senderId: 'owner', text: 'x'.repeat(100) }),
    });
    expect(oversized.status).toBe(413);
    expect(calls).toBe(0);
  });
});
