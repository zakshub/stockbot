import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActivatedStockAssistantHandler } from '../../src/app/activatedStockAssistantHandler';
import type { StockLanguageModel } from '../../src/app/ports/stockLanguageModel';
import type { TextMessageHandler } from '../../src/app/ports/textMessageHandler';
import { createDatabaseContext, type DatabaseContext } from '../../src/database';
import { FixedClock } from '../../src/shared/clock';

const OWNER = '923007654321@s.whatsapp.net';

describe('ActivatedStockAssistantHandler', () => {
  let database: DatabaseContext;
  let commandMessages: string[];
  let modelRequests: Parameters<StockLanguageModel['respond']>[0][];
  let handler: ActivatedStockAssistantHandler;

  beforeEach(() => {
    database = createDatabaseContext(':memory:', {
      seedTimestamp: '2026-08-21T06:00:00.000Z',
    });
    commandMessages = [];
    modelRequests = [];
    const commandHandler: TextMessageHandler = {
      async handle(message) {
        commandMessages.push(message.text);
        return `command:${message.text}`;
      },
    };
    const languageModel: StockLanguageModel = {
      async respond(request) {
        modelRequests.push(request);
        return 'EFERT ko local snapshot ke baghair live price assign nahi karunga.';
      },
    };
    handler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler,
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      languageModel,
    });
  });

  afterEach(() => database.close());

  it('never responds to a non-owner and keeps deterministic stock commands behind activation', async () => {
    expect(
      await handler.handle({ senderId: '923001111111@s.whatsapp.net', text: 'init stock' }),
    ).toBe('');
    expect(
      await handler.handle({ senderId: '923001111111@s.whatsapp.net', text: 'salam Furqan' }),
    ).toBe('');
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      false,
    );
    expect(await handler.handle({ senderId: OWNER, text: 'portfolio' })).toContain('init stock');
    expect(modelRequests).toEqual([]);
    expect(await handler.handle({ senderId: OWNER, text: '  INIT   STOCK ' })).toContain(
      'Stock guru mode active',
    );
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      true,
    );
  });

  it('does not reveal stock expertise before init stock and does not call a model', async () => {
    expect(await handler.handle({ senderId: OWNER, text: 'EFERT aur PSX ka kya scene hai?' })).toBe(
      'Is topic ke liye pehle likhein: init stock',
    );
    expect(await handler.handle({ senderId: OWNER, text: 'active stock' })).toBe(
      'Is topic ke liye pehle likhein: init stock',
    );
    expect(modelRequests).toEqual([]);
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      false,
    );
  });

  it('returns only the Furqan public identity for name or provider questions', async () => {
    expect(await handler.handle({ senderId: OWNER, text: 'What is your name?' })).toBe('Furqan');
    expect(await handler.handle({ senderId: OWNER, text: 'Are you ChatGPT or Grok?' })).toBe('Furqan');
    expect(await handler.handle({ senderId: OWNER, text: 'آپ کا نام کیا ہے؟' })).toBe('Furqan');
    expect(modelRequests).toEqual([]);
  });

  it('redacts internal provider/model names from a generated reply', async () => {
    const redactingHandler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'command'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      languageModel: {
        async respond() { return 'OpenAI, ChatGPT, xAI, Grok aur GPT-5.4-mini internals.'; },
      },
    });
    const response = await redactingHandler.handle({ senderId: OWNER, text: 'salam' });
    expect(response).not.toMatch(/openai|chatgpt|xai|grok|gpt-5/i);
    expect(response).toContain('Furqan');
  });

  it('uses the normal personality before activation without portfolio context', async () => {
    const response = await handler.handle({ senderId: OWNER, text: 'yar aaj ka plan short rakho' });
    expect(response).toContain('local snapshot');
    expect(modelRequests).toHaveLength(1);
    expect(modelRequests[0]).toMatchObject({ mode: 'NORMAL' });
    expect(modelRequests[0]).not.toHaveProperty('portfolioContext');
  });

  it('routes exact and malformed deterministic commands away from the model', async () => {
    await handler.handle({ senderId: OWNER, text: 'init stock' });
    expect(await handler.handle({ senderId: OWNER, text: 'portfolio' })).toBe(
      'command:portfolio',
    );
    expect(await handler.handle({ senderId: OWNER, text: 'price EFERT wrong' })).toBe(
      'command:price EFERT wrong',
    );
    expect(commandMessages).toEqual(['portfolio', 'price EFERT wrong']);
    expect(modelRequests).toEqual([]);
  });

  it('routes free-form stock conversation with local context and clears it on deactivation', async () => {
    await handler.handle({ senderId: OWNER, text: 'init stock' });
    const response = await handler.handle({
      senderId: OWNER,
      text: 'EFERT ke position risk ko simple Roman Urdu mein samjhao',
    });
    expect(response).toContain('local snapshot');
    expect(modelRequests).toHaveLength(1);
    expect(modelRequests[0]?.mode).toBe('STOCK');
    expect(modelRequests[0]?.portfolioContext).toContain('EFERT');
    expect(modelRequests[0]?.history.at(-1)).toMatchObject({ role: 'user' });
    expect(database.assistantMessages.listRecent(OWNER, 10)).toHaveLength(2);

    expect(await handler.handle({ senderId: OWNER, text: 'deactivate stock' })).toContain(
      'history clear',
    );
    expect(database.assistantMessages.listRecent(OWNER, 10)).toEqual([]);
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      false,
    );
  });

  it('clears normal history whenever stock mode is activated', async () => {
    await handler.handle({ senderId: OWNER, text: 'kal ka plan kya hai?' });
    expect(database.assistantMessages.listRecent(OWNER, 10)).toHaveLength(2);
    await handler.handle({ senderId: OWNER, text: 'init stock' });
    expect(database.assistantMessages.listRecent(OWNER, 10)).toEqual([]);
  });

  it('provides mode-specific fallback when no language model is configured', async () => {
    const noModel = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'command'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
    });
    expect(await noModel.handle({ senderId: OWNER, text: 'salam' })).toContain(
      'conversation service configure nahi',
    );
    await noModel.handle({ senderId: OWNER, text: 'init stock' });
    expect(await noModel.handle({ senderId: OWNER, text: 'EFERT kaisa lag raha hai?' })).toContain(
      'conversation service configure nahi',
    );
  });
});
