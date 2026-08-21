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

  it('never responds to a non-owner and requires persistent owner activation', async () => {
    expect(
      await handler.handle({ senderId: '923001111111@s.whatsapp.net', text: 'active stock' }),
    ).toBe('');
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      false,
    );
    expect(await handler.handle({ senderId: OWNER, text: 'portfolio' })).toContain(
      'active stock',
    );
    expect(await handler.handle({ senderId: OWNER, text: '  ACTIVE   STOCK ' })).toContain(
      'Furqan',
    );
    expect(database.assistantState.getOrCreate(OWNER, '2026-08-21T07:00:00.000Z').stockModeActive).toBe(
      true,
    );
  });

  it('routes exact and malformed deterministic commands away from the model', async () => {
    await handler.handle({ senderId: OWNER, text: 'active stock' });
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
    await handler.handle({ senderId: OWNER, text: 'active stock' });
    const response = await handler.handle({
      senderId: OWNER,
      text: 'EFERT ke position risk ko simple Roman Urdu mein samjhao',
    });
    expect(response).toContain('local snapshot');
    expect(modelRequests).toHaveLength(1);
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
});
