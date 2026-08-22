import { describe, expect, it } from 'vitest';
import type {
  ConversationMode,
  StockConversationRequest,
  StockLanguageModel,
} from '../../src/app/ports/stockLanguageModel';
import { RoutedLanguageModel } from '../../src/infrastructure/ai/routedLanguageModel';

function request(mode: ConversationMode, text: string): StockConversationRequest {
  return {
    ownerJid: '923007654321@s.whatsapp.net',
    mode,
    ...(mode === 'STOCK' ? { portfolioContext: '{"holdings":[]}' } : {}),
    history: [{ role: 'user', content: text }],
  };
}

describe('RoutedLanguageModel', () => {
  it('uses Grok only for Sabeen and OpenAI for Furqan, public, and stock chat', async () => {
    const calls: string[] = [];
    const openAi: StockLanguageModel = {
      async respond() { calls.push('openai'); return 'openai'; },
    };
    const grok: StockLanguageModel = {
      async respond() { calls.push('grok'); return 'grok'; },
    };
    const router = new RoutedLanguageModel({ openAi, grok });

    expect(await router.respond(request('SABEEN', 'salam'))).toBe('grok');
    expect(await router.respond(request('FURQAN', 'salam'))).toBe('openai');
    expect(await router.respond(request('PUBLIC', 'salam'))).toBe('openai');
    expect(await router.respond(request('STOCK', 'EFERT risk?'))).toBe('openai');
    expect(calls).toEqual(['grok', 'openai', 'openai', 'openai']);
  });

  it('allows one OpenAI review only for explicit Sabeen consultation', async () => {
    const openAiRequests: StockConversationRequest[] = [];
    const grokRequests: StockConversationRequest[] = [];
    const openAi: StockLanguageModel = {
      async respond(value) {
        openAiRequests.push(value);
        return 'openai-review';
      },
    };
    const grok: StockLanguageModel = {
      async respond(value) {
        grokRequests.push(value);
        return value.reviewerNotes === undefined ? 'grok-unreviewed' : 'grok-final';
      },
    };
    const router = new RoutedLanguageModel({ openAi, grok });

    expect(await router.respond(request('SABEEN', 'is plan ko double check karo'))).toBe('grok-final');
    expect(grokRequests).toHaveLength(1);
    expect(openAiRequests).toHaveLength(1);
    expect(openAiRequests[0]?.mode).toBe('FURQAN');
    expect(openAiRequests[0]?.approvedPreferences).toBeUndefined();
    expect(grokRequests[0]?.reviewerNotes).toBe('openai-review');

    expect(await router.respond(request('STOCK', 'EFERT ko double check karo'))).toBe('openai-review');
    expect(grokRequests).toHaveLength(1);
    expect(openAiRequests).toHaveLength(2);
  });
});
