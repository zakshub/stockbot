import { describe, expect, it } from 'vitest';
import type {
  StockConversationRequest,
  StockLanguageModel,
} from '../../src/app/ports/stockLanguageModel';
import { RoutedLanguageModel } from '../../src/infrastructure/ai/routedLanguageModel';

function request(mode: 'NORMAL' | 'STOCK', text: string): StockConversationRequest {
  return {
    ownerJid: '923007654321@s.whatsapp.net',
    mode,
    ...(mode === 'STOCK' ? { portfolioContext: '{"holdings":[]}' } : {}),
    history: [{ role: 'user', content: text }],
  };
}

describe('RoutedLanguageModel', () => {
  it('uses Grok for normal chat and OpenAI for stock chat', async () => {
    const calls: string[] = [];
    const openAi: StockLanguageModel = {
      async respond() { calls.push('openai'); return 'openai'; },
    };
    const grok: StockLanguageModel = {
      async respond() { calls.push('grok'); return 'grok'; },
    };
    const router = new RoutedLanguageModel({ openAi, grok });

    expect(await router.respond(request('NORMAL', 'salam'))).toBe('grok');
    expect(await router.respond(request('STOCK', 'EFERT risk?'))).toBe('openai');
    expect(calls).toEqual(['grok', 'openai']);
  });

  it('consults once only on an explicit second-opinion phrase and keeps the primary final', async () => {
    const openAiRequests: StockConversationRequest[] = [];
    const grokRequests: StockConversationRequest[] = [];
    const openAi: StockLanguageModel = {
      async respond(value) {
        openAiRequests.push(value);
        return value.reviewerNotes === undefined ? 'openai-review' : 'openai-final';
      },
    };
    const grok: StockLanguageModel = {
      async respond(value) { grokRequests.push(value); return 'grok-review'; },
    };
    const router = new RoutedLanguageModel({ openAi, grok });

    expect(await router.respond(request('STOCK', 'EFERT ko double check karo'))).toBe('openai-final');
    expect(grokRequests).toHaveLength(1);
    expect(openAiRequests).toHaveLength(1);
    expect(openAiRequests[0]?.reviewerNotes).toBe('grok-review');
  });
});
