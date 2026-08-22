import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActivatedStockAssistantHandler } from '../../src/app/activatedStockAssistantHandler';
import { FurqanWhatsAppHandler } from '../../src/app/furqanWhatsAppHandler';
import type { StockConversationRequest } from '../../src/app/ports/stockLanguageModel';
import { createDatabaseContext, type DatabaseContext } from '../../src/database';
import { FixedClock } from '../../src/shared/clock';

const OWNER = '923007654321@s.whatsapp.net';

describe('FurqanWhatsAppHandler', () => {
  let database: DatabaseContext;
  let requests: StockConversationRequest[];
  let activated: ActivatedStockAssistantHandler;

  beforeEach(() => {
    database = createDatabaseContext(':memory:');
    requests = [];
    activated = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle(message) { return `command:${message.text}`; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      languageModel: {
        async respond(request) {
          requests.push(request);
          return 'media response';
        },
      },
    });
  });

  afterEach(() => database.close());

  it('transcribes owner voice and routes the transcript as conversation, not a state command', async () => {
    let transcriptions = 0;
    const handler = new FurqanWhatsAppHandler({
      ownerJid: OWNER,
      textHandler: activated,
      imageMaximumBytes: 100,
      audioMaximumBytes: 100,
      videoMaximumBytes: 100,
      transcriber: {
        async transcribe() { transcriptions += 1; return 'cash 9000'; },
      },
    });

    expect(await handler.handle({
      senderId: OWNER,
      text: '',
      media: { kind: 'AUDIO', mimeType: 'audio/ogg', data: Buffer.from('voice') },
    })).toBe('media response');
    expect(transcriptions).toBe(1);
    expect(requests[0]?.history.at(-1)?.content).toContain('cash 9000');
    expect(database.cashState.get().cashBalance).toBe(0);
  });

  it('passes a screenshot to vision in the persisted mode', async () => {
    await activated.handle({ senderId: OWNER, text: 'init stock' });
    const handler = new FurqanWhatsAppHandler({
      ownerJid: OWNER,
      textHandler: activated,
      imageMaximumBytes: 100,
      audioMaximumBytes: 100,
      videoMaximumBytes: 100,
    });

    expect(await handler.handle({
      senderId: OWNER,
      text: 'is chart mein kya nazar aa raha hai?',
      media: { kind: 'IMAGE', mimeType: 'image/png', data: Buffer.from('png') },
    })).toBe('media response');
    expect(requests[0]?.mode).toBe('STOCK');
    expect(requests[0]?.images).toHaveLength(1);
    expect(requests[0]?.portfolioContext).toContain('EFERT');
  });

  it('returns one generated image only for an explicit owner prompt', async () => {
    const generatedPrompts: string[] = [];
    const handler = new FurqanWhatsAppHandler({
      ownerJid: OWNER,
      textHandler: activated,
      imageMaximumBytes: 100,
      audioMaximumBytes: 100,
      videoMaximumBytes: 100,
      imageGenerator: {
        async generate(prompt) {
          generatedPrompts.push(prompt);
          return { data: Buffer.from('generated'), mimeType: 'image/png' };
        },
      },
    });

    const response = await handler.handle({ senderId: OWNER, text: 'pic banao rainy Karachi' });
    expect(response).toMatchObject({ kind: 'IMAGE', data: Buffer.from('generated') });
    expect(generatedPrompts).toHaveLength(1);
    expect(generatedPrompts[0]).toContain('rainy Karachi');

    expect(await handler.handle({
      senderId: '923001111111@s.whatsapp.net',
      text: 'image unauthorized request',
    })).toBe('');
    expect(generatedPrompts).toHaveLength(1);
  });

  it('routes bounded video frames and transcript with an explicit sampling warning', async () => {
    const handler = new FurqanWhatsAppHandler({
      ownerJid: OWNER,
      textHandler: activated,
      imageMaximumBytes: 100,
      audioMaximumBytes: 100,
      videoMaximumBytes: 100,
      videoPreprocessor: {
        async process() {
          return {
            transcript: 'speaker says OGDC',
            frames: [{ data: Buffer.from('frame'), mimeType: 'image/jpeg' }],
          };
        },
      },
    });

    expect(await handler.handle({
      senderId: OWNER,
      text: 'summarize',
      media: { kind: 'VIDEO', mimeType: 'video/mp4', data: Buffer.from('video') },
    })).toBe('media response');
    expect(requests[0]?.images).toHaveLength(1);
    expect(requests[0]?.history.at(-1)?.content).toContain('sampled frames');
    expect(requests[0]?.history.at(-1)?.content).toContain('speaker says OGDC');
  });

  it('keeps public senders text-only without invoking media services', async () => {
    let transcriptions = 0;
    const publicActivated = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'command'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      publicRepliesEnabled: true,
      languageModel: { async respond() { return 'public model reply'; } },
    });
    const handler = new FurqanWhatsAppHandler({
      ownerJid: OWNER,
      textHandler: publicActivated,
      imageMaximumBytes: 100,
      audioMaximumBytes: 100,
      videoMaximumBytes: 100,
      transcriber: {
        async transcribe() { transcriptions += 1; return 'must not happen'; },
      },
    });

    expect(await handler.handle({
      senderId: '923001111111@s.whatsapp.net',
      text: '',
      media: { kind: 'AUDIO', mimeType: 'audio/ogg', data: Buffer.from('voice') },
    })).toBe('Please send a text message.');
    expect(transcriptions).toBe(0);
  });
});
