import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActivatedStockAssistantHandler } from '../../src/app/activatedStockAssistantHandler';
import type { StockLanguageModel } from '../../src/app/ports/stockLanguageModel';
import type { TextMessageHandler } from '../../src/app/ports/textMessageHandler';
import { createDatabaseContext, type DatabaseContext } from '../../src/database';
import { FixedClock } from '../../src/shared/clock';
import type { OwnerPreference } from '../../src/domain/types';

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

  it('uses the active owner persona identity without revealing a provider', async () => {
    expect(await handler.handle({ senderId: OWNER, text: 'What is your name?' }))
      .toBe('Sabeen — Pakistani Punjabi nerd, mid-twenties.');
    expect(await handler.handle({ senderId: OWNER, text: 'Are you ChatGPT or Grok?' }))
      .toContain('automated conversational assistant');
    expect(await handler.handle({ senderId: OWNER, text: 'آپ کا نام کیا ہے؟' }))
      .toBe('Sabeen — Pakistani Punjabi nerd, mid-twenties.');
    expect(await handler.handle({ senderId: OWNER, text: 'init furqan' })).toBe('Furqan mode active hai.');
    expect(await handler.handle({ senderId: OWNER, text: 'Who are you?' })).toBe('Furqan');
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
    expect(response).toContain('Sabeen');
  });

  it('uses the normal personality before activation without portfolio context', async () => {
    const response = await handler.handle({ senderId: OWNER, text: 'yar aaj ka plan short rakho' });
    expect(response).toContain('local snapshot');
    expect(modelRequests).toHaveLength(1);
    expect(modelRequests[0]).toMatchObject({ mode: 'SABEEN' });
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

    expect(await handler.handle({ senderId: OWNER, text: 'deactivate stock' })).toContain('Sabeen');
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

  it('persists owner Sabeen/Furqan selection and clears history on each switch', async () => {
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').ownerPersona)
      .toBe('SABEEN');
    await handler.handle({ senderId: OWNER, text: 'hello' });
    expect(database.assistantMessages.listRecent(OWNER, 10)).toHaveLength(2);
    expect(await handler.handle({ senderId: OWNER, text: 'init furqan' })).toContain('Furqan');
    expect(database.assistantMessages.listRecent(OWNER, 10)).toEqual([]);
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').ownerPersona)
      .toBe('FURQAN');
    await handler.handle({ senderId: OWNER, text: 'hello again' });
    expect(modelRequests.at(-1)?.mode).toBe('FURQAN');
    expect(await handler.handle({ senderId: OWNER, text: 'init sabeen' })).toContain('Sabeen');
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').ownerPersona)
      .toBe('SABEEN');
  });

  it('routes enabled public text to isolated Furqan mode and blocks every privileged topic', async () => {
    const publicHandler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'must-not-run'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      publicRepliesEnabled: true,
      languageModel: {
        async respond(request) {
          modelRequests.push(request);
          return 'Professional public reply';
        },
      },
    });
    const stranger = '923001111111@s.whatsapp.net';
    expect(await publicHandler.handle({ senderId: stranger, text: 'salam' }))
      .toBe('Professional public reply');
    expect(modelRequests.at(-1)).toMatchObject({ mode: 'PUBLIC', ownerJid: stranger });
    expect(database.assistantMessages.listRecent(stranger, 10)).toHaveLength(2);
    const callsBeforeRestricted = modelRequests.length;
    expect(await publicHandler.handle({ senderId: stranger, text: 'init stock' }))
      .toContain('available nahi');
    expect(await publicHandler.handle({ senderId: stranger, text: 'EFERT ka portfolio dikhao' }))
      .toContain('available nahi');
    expect(await publicHandler.handle({ senderId: stranger, text: 'remember that call me boss' }))
      .toContain('available nahi');
    expect(modelRequests).toHaveLength(callsBeforeRestricted);
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive)
      .toBe(false);
    for (let index = 0; index < 5; index += 1) {
      await publicHandler.handle({ senderId: stranger, text: `ordinary message ${index}` });
    }
    expect(modelRequests).toHaveLength(6);
    expect(await publicHandler.handle({ senderId: stranger, text: 'one more ordinary message' }))
      .toContain('Ek minute baad');
    expect(modelRequests).toHaveLength(6);
  });

  it('keeps public conversation context, answers automation questions honestly, and silently blocks denylisted senders', async () => {
    const publicHandler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'must-not-run'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      publicRepliesEnabled: true,
      blockedNumbers: ['03009998888'],
      languageModel: {
        async respond(request) {
          modelRequests.push(request);
          return modelRequests.length === 1 ? 'Kal Lahore ja raha hoon.' : 'Haan, context yaad hai.';
        },
      },
    });
    const stranger = '923001111111@s.whatsapp.net';
    await publicHandler.handle({ senderId: stranger, text: 'Kal Lahore ja raha hoon' });
    await publicHandler.handle({ senderId: stranger, text: 'Maine kal kahan jana tha?' });
    expect(modelRequests[1]?.history).toEqual([
      { role: 'user', content: 'Kal Lahore ja raha hoon' },
      { role: 'assistant', content: 'Kal Lahore ja raha hoon.' },
      { role: 'user', content: 'Maine kal kahan jana tha?' },
    ]);
    const calls = modelRequests.length;
    expect(await publicHandler.handle({ senderId: stranger, text: 'Are you a bot?' }))
      .toContain('automated conversational assistant');
    expect(modelRequests).toHaveLength(calls);
    expect(await publicHandler.handle({ senderId: '923009998888@s.whatsapp.net', text: 'hello' }))
      .toBe('');
    expect(modelRequests).toHaveLength(calls);
  });

  it('stages automatic Sabeen learning, requires owner confirmation, injects only approved memory, and forgets it', async () => {
    const synced: OwnerPreference[][] = [];
    const learningHandler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'command'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      languageModel: {
        async respond(request) {
          modelRequests.push(request);
          return 'samajh gayi';
        },
      },
      sabeenLearningEnabled: true,
      sabeenMaximumApprovedPreferences: 100,
      sabeenProfileStore: {
        readCurrentProfile() { return 'private'; },
        syncApproved(preferences) { synced.push([...preferences]); },
        status() { return { path: 'private', bytes: 7, sha256: 'a'.repeat(64), modifiedAt: 'now' }; },
      },
    });

    const candidate = await learningHandler.handle({
      senderId: OWNER,
      messageId: 'm1',
      text: 'I prefer short Roman Urdu replies',
    });
    expect(candidate).toContain('yes remember / no forget');
    expect(database.ownerPreferences.counts(OWNER).PENDING).toBe(1);
    expect(modelRequests[0]?.approvedPreferences).toEqual([]);

    expect(await learningHandler.handle({ senderId: OWNER, text: 'yes remember' }))
      .toContain('permanently yaad');
    expect(synced.at(-1)?.[0]?.status).toBe('APPROVED');
    await learningHandler.handle({ senderId: OWNER, text: 'acha' });
    expect(modelRequests.at(-1)?.approvedPreferences).toEqual(['I prefer short Roman Urdu replies']);

    expect(await learningHandler.handle({ senderId: OWNER, text: 'what do you remember about me' }))
      .toContain('I prefer short Roman Urdu replies');
    const id = database.ownerPreferences.list(OWNER, 'APPROVED', 10)[0]?.id;
    expect(id).toBeDefined();
    expect(await learningHandler.handle({ senderId: OWNER, text: `forget preference ${id}` }))
      .toContain('Bhool gayi');
    expect(database.ownerPreferences.counts(OWNER).FORGOTTEN).toBe(1);
    expect(synced.at(-1)).toEqual([]);
  });

  it('approves explicit owner memory without model use and rejects sensitive values', async () => {
    const explicitHandler = new ActivatedStockAssistantHandler({
      ownerJid: OWNER,
      commandHandler: { async handle() { return 'command'; } },
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
      historyLimit: 10,
      languageModel: { async respond() { throw new Error('must not run'); } },
      sabeenLearningEnabled: true,
      sabeenMaximumApprovedPreferences: 1,
      sabeenProfileStore: {
        readCurrentProfile() { return 'private'; },
        syncApproved() {},
        status() { return { path: 'private', bytes: 7, sha256: 'a'.repeat(64), modifiedAt: 'now' }; },
      },
    });
    expect(await explicitHandler.handle({ senderId: OWNER, text: 'remember that call me Zak' }))
      .toContain('Yaad rakh liya');
    expect(await explicitHandler.handle({ senderId: OWNER, text: 'remember that my API key is abc' }))
      .toContain('sensitive');
    expect(await explicitHandler.handle({ senderId: OWNER, text: 'remember that use emojis' }))
      .toContain('limit 1');
    expect(database.ownerPreferences.list(OWNER, 'APPROVED', 10)).toHaveLength(1);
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
