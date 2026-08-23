import { afterEach, describe, expect, it } from 'vitest';
import {
  BaileysWhatsAppAdapter,
  extractInboundMessage,
  type EventPort,
  type SocketPort,
} from '../../src/adapters/whatsapp/baileysWhatsAppAdapter';
import type { TextMessageHandler } from '../../src/app/ports/textMessageHandler';
import { createDatabaseContext, type DatabaseContext } from '../../src/database';

class FakeEvents implements EventPort {
  private readonly listeners = new Map<string, ((value: unknown) => void)[]>();

  public on(event: string, listener: (value: unknown) => void): void {
    const current = this.listeners.get(event) ?? [];
    current.push(listener);
    this.listeners.set(event, current);
  }

  public emit(event: string, value: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(value);
    }
  }
}

class FakeSocket implements SocketPort {
  public readonly ev = new FakeEvents();
  public readonly sent: { jid: string; text: string }[] = [];
  public readonly sentImages: { jid: string; caption: string; bytes: number }[] = [];
  public ended = false;

  public constructor(public readonly user: { readonly id: string }) {}

  public async sendMessage(
    jid: string,
    content:
      | { readonly text: string }
      | { readonly image: Uint8Array; readonly caption: string },
  ): Promise<unknown> {
    if ('text' in content) {
      this.sent.push({ jid, text: content.text });
    } else {
      this.sentImages.push({ jid, caption: content.caption, bytes: content.image.byteLength });
    }
    return {};
  }

  public end(): void {
    this.ended = true;
  }
}

async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 10));
}

function inbound(remoteJid: string, id: string, text: string): object {
  return {
    key: { remoteJid, id, fromMe: false },
    message: { conversation: text },
  };
}

describe('BaileysWhatsAppAdapter', () => {
  let database: DatabaseContext | undefined;
  let adapter: BaileysWhatsAppAdapter | undefined;

  afterEach(async () => {
    await adapter?.stop();
    database?.close();
    adapter = undefined;
    database = undefined;
  });

  it('extracts only direct ordinary text', () => {
    expect(extractInboundMessage(inbound('923007654321@s.whatsapp.net', 'a', ' portfolio '))).toEqual({
      senderJid: '923007654321@s.whatsapp.net',
      messageId: 'a',
      text: 'portfolio',
    });
    expect(extractInboundMessage(inbound('123-456@g.us', 'b', 'portfolio'))).toBeUndefined();
    expect(
      extractInboundMessage({
        key: {
          remoteJid: '1111222233334444@lid',
          remoteJidAlt: '923007654321@s.whatsapp.net',
          id: 'lid-owner',
          fromMe: false,
        },
        message: { conversation: ' active stock ' },
      }),
    ).toEqual({
      senderJid: '923007654321@s.whatsapp.net',
      messageId: 'lid-owner',
      text: 'active stock',
    });
    expect(
      extractInboundMessage(inbound('1111222233334444@lid', 'lid-without-phone', 'portfolio')),
    ).toBeUndefined();
    expect(
      extractInboundMessage({
        key: { remoteJid: '923007654321@s.whatsapp.net', id: 'c', fromMe: true },
        message: { conversation: 'portfolio' },
      }),
    ).toBeUndefined();
    expect(
      extractInboundMessage({
        key: { remoteJid: '923007654321@s.whatsapp.net', id: 'd', fromMe: false },
        message: { imageMessage: { caption: 'what is this?', mimetype: 'image/png' } },
      }),
    ).toMatchObject({
      messageId: 'd',
      senderJid: '923007654321@s.whatsapp.net',
      text: 'what is this?',
      media: { kind: 'IMAGE', mimeType: 'image/png' },
    });
  });

  it('downloads media only after owner authorization', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923001234567:1@s.whatsapp.net' });
    let downloads = 0;
    adapter = new BaileysWhatsAppAdapter(
      { async handle() { return 'image understood'; } },
      database.processedMessages,
      {
        authDirectory: 'unused',
        expectedBotNumber: '03001234567',
        allowedNumbers: ['03007654321'],
        publicRepliesEnabled: false,
        reconnectMaximumMs: 60_000,
        socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
        mediaDownloader: async () => {
          downloads += 1;
          return Buffer.from('image');
        },
      },
    );
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '923001111111@s.whatsapp.net', id: 'bad-media', fromMe: false },
          message: { imageMessage: { mimetype: 'image/jpeg' } },
        },
        {
          key: { remoteJid: '923007654321@s.whatsapp.net', id: 'owner-media', fromMe: false },
          message: { imageMessage: { mimetype: 'image/jpeg' } },
        },
      ],
    });
    await settle();

    expect(downloads).toBe(1);
    expect(socket.sent).toEqual([
      { jid: '923007654321@s.whatsapp.net', text: 'image understood' },
    ]);
    expect(database.processedMessages.find('923001111111@s.whatsapp.net:bad-media')).toBeUndefined();
  });

  it('accepts public text when enabled but never downloads public media', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923001234567:1@s.whatsapp.net' });
    let downloads = 0;
    const seenMediaBytes: number[] = [];
    adapter = new BaileysWhatsAppAdapter(
      {
        async handle(message) {
          seenMediaBytes.push(message.media?.data.byteLength ?? -1);
          return message.media === undefined ? 'public text reply' : 'public media rejected';
        },
      },
      database.processedMessages,
      {
        authDirectory: 'unused',
        expectedBotNumber: '03001234567',
        allowedNumbers: ['03007654321'],
        publicRepliesEnabled: true,
        reconnectMaximumMs: 60_000,
        socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
        mediaDownloader: async () => {
          downloads += 1;
          return Buffer.from('must-not-download');
        },
      },
    );
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        inbound('923001111111@s.whatsapp.net', 'public-text', 'hello'),
        {
          key: { remoteJid: '923001111111@s.whatsapp.net', id: 'public-media', fromMe: false },
          message: { imageMessage: { mimetype: 'image/jpeg' } },
        },
      ],
    });
    await settle();

    expect(downloads).toBe(0);
    expect(seenMediaBytes).toEqual([-1, 0]);
    expect(socket.sent).toEqual([
      { jid: '923001111111@s.whatsapp.net', text: 'public text reply' },
      { jid: '923001111111@s.whatsapp.net', text: 'public media rejected' },
    ]);
  });

  it('silently drops a blocked number before receipts, handler calls, and sends', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923001234567:1@s.whatsapp.net' });
    const seen: string[] = [];
    adapter = new BaileysWhatsAppAdapter(
      { async handle(message) { seen.push(message.senderId); return 'reply'; } },
      database.processedMessages,
      {
        authDirectory: 'unused',
        expectedBotNumber: '03001234567',
        allowedNumbers: ['03007654321'],
        blockedNumbers: ['03009998888'],
        publicRepliesEnabled: true,
        reconnectMaximumMs: 60_000,
        socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
      },
    );
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        inbound('923009998888@s.whatsapp.net', 'blocked-1', 'hello'),
        inbound('923001111111@s.whatsapp.net', 'public-1', 'hello'),
      ],
    });
    await settle();

    expect(seen).toEqual(['923001111111@s.whatsapp.net']);
    expect(socket.sent).toEqual([{ jid: '923001111111@s.whatsapp.net', text: 'reply' }]);
    expect(database.processedMessages.find('923009998888@s.whatsapp.net:blocked-1')).toBeUndefined();
  });

  it('replies only to the owner and executes a duplicate event once', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923001234567:1@s.whatsapp.net' });
    const seen: string[] = [];
    const handler: TextMessageHandler = {
      async handle(message) {
        seen.push(message.text);
        return `reply:${message.text}`;
      },
    };
    adapter = new BaileysWhatsAppAdapter(handler, database.processedMessages, {
      authDirectory: 'unused',
      expectedBotNumber: '03001234567',
      allowedNumbers: ['03007654321'],
      publicRepliesEnabled: false,
      reconnectMaximumMs: 60_000,
      socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
      now: () => new Date('2026-08-21T07:00:00.000Z'),
    });
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        inbound('923001111111@s.whatsapp.net', 'unauthorized', 'portfolio'),
        {
          key: {
            remoteJid: '1111222233334444@lid',
            remoteJidAlt: '923007654321@s.whatsapp.net',
            id: 'owner-1',
            fromMe: false,
          },
          message: { conversation: 'portfolio' },
        },
      ],
    });
    await settle();
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [inbound('923007654321@s.whatsapp.net', 'owner-1', 'portfolio')],
    });
    await settle();

    expect(seen).toEqual(['portfolio']);
    expect(socket.sent).toEqual([
      { jid: '923007654321@s.whatsapp.net', text: 'reply:portfolio' },
    ]);
    expect(
      database.processedMessages.find('923007654321@s.whatsapp.net:owner-1')?.status,
    ).toBe('SENT');
    expect(
      database.processedMessages.find('923001111111@s.whatsapp.net:unauthorized'),
    ).toBeUndefined();
  });

  it('rejects a session paired to the wrong bot account', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923009999999:1@s.whatsapp.net' });
    adapter = new BaileysWhatsAppAdapter(
      { async handle() { return 'must not run'; } },
      database.processedMessages,
      {
        authDirectory: 'unused',
        expectedBotNumber: '03001234567',
        allowedNumbers: ['03007654321'],
        publicRepliesEnabled: false,
        reconnectMaximumMs: 60_000,
        socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
      },
    );
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    expect(socket.ended).toBe(true);
  });

  it('sends a generated image once and records delivery without retaining image bytes', async () => {
    database = createDatabaseContext(':memory:');
    const socket = new FakeSocket({ id: '923001234567:1@s.whatsapp.net' });
    adapter = new BaileysWhatsAppAdapter(
      {
        async handle() {
          return { kind: 'IMAGE', data: Buffer.from('binary-image'), caption: 'done' };
        },
      },
      database.processedMessages,
      {
        authDirectory: 'unused',
        expectedBotNumber: '03001234567',
        allowedNumbers: ['03007654321'],
        publicRepliesEnabled: false,
        reconnectMaximumMs: 60_000,
        socketFactory: async () => ({ socket, saveCreds: async () => undefined }),
      },
    );
    await adapter.start();
    socket.ev.emit('connection.update', { connection: 'open' });
    socket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [inbound('923007654321@s.whatsapp.net', 'generated-1', 'image a tree')],
    });
    await settle();

    expect(socket.sentImages).toEqual([
      { jid: '923007654321@s.whatsapp.net', caption: 'done', bytes: 12 },
    ]);
    const receipt = database.processedMessages.find(
      '923007654321@s.whatsapp.net:generated-1',
    );
    expect(receipt?.status).toBe('SENT');
    expect(receipt?.responseText).not.toContain('binary-image');
  });
});
