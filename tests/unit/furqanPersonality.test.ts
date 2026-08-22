import { describe, expect, it } from 'vitest';
import { buildFurqanInstructions } from '../../src/infrastructure/openai/openAiStockLanguageModel';

describe('Furqan personality prompts', () => {
  it('keeps normal mode conversational and sends stock requests to activation', () => {
    const prompt = buildFurqanInstructions('NORMAL');
    expect(prompt).toContain('MODE: NORMAL CONVERSATION');
    expect(prompt).toContain('init stock');
    expect(prompt).toContain('only public identity is Furqan');
    expect(prompt).toContain('Never disclose');
    expect(prompt).not.toContain('LOCAL PORTFOLIO CONTEXT');
  });

  it('keeps stock mode inside PSX safety and local-data boundaries', () => {
    const prompt = buildFurqanInstructions('STOCK', '{"holdings":[]}');
    expect(prompt).toContain('MODE: STOCK GURU');
    expect(prompt).toContain('Pakistan Stock Exchange');
    expect(prompt).toContain('Never promise profit');
    expect(prompt).toContain('no broker connection');
    expect(prompt).toContain('LOCAL PORTFOLIO CONTEXT');
  });

  it('requires portfolio context in stock mode', () => {
    expect(() => buildFurqanInstructions('STOCK')).toThrow('portfolio context');
  });
});
