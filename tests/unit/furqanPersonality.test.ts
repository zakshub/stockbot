import { describe, expect, it } from 'vitest';
import { buildFurqanInstructions } from '../../src/infrastructure/openai/openAiStockLanguageModel';

describe('Furqan personality prompts', () => {
  it('builds distinct Sabeen, owner Furqan, and public Furqan instructions', () => {
    const sabeen = buildFurqanInstructions('SABEEN', undefined, undefined, {
      publicName: 'Furqan', stockActivationCommand: 'init stock', sabeenProfile: 'nerdy profile',
    });
    expect(sabeen).toContain('MODE: OWNER SABEEN');
    expect(sabeen).toContain('nerdy profile');
    expect(sabeen).toContain('mid-twenties');
    const furqan = buildFurqanInstructions('FURQAN');
    expect(furqan).toContain('MODE: OWNER FURQAN');
    const publicPrompt = buildFurqanInstructions('PUBLIC');
    expect(publicPrompt).toContain('MODE: RESTRICTED PUBLIC FURQAN');
    expect(publicPrompt).toContain('no access to owner data');
    expect(publicPrompt).toContain('Never disclose');
    expect(publicPrompt).not.toContain('LOCAL PORTFOLIO CONTEXT');
  });

  it('keeps stock mode inside PSX safety and local-data boundaries', () => {
    const prompt = buildFurqanInstructions('STOCK', '{"holdings":[]}');
    expect(prompt).toContain('MODE: OWNER STOCK SPECIALIST');
    expect(prompt).toContain('Pakistan Stock Exchange');
    expect(prompt).toContain('Never promise profit');
    expect(prompt).toContain('no broker connection');
    expect(prompt).toContain('LOCAL PORTFOLIO CONTEXT');
  });

  it('requires portfolio context in stock mode', () => {
    expect(() => buildFurqanInstructions('STOCK')).toThrow('portfolio context');
  });
});
