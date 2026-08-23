import { describe, expect, it } from 'vitest';
import { buildFurqanInstructions } from '../../src/infrastructure/openai/openAiStockLanguageModel';
import { resolvePersonaProfile } from '../../src/infrastructure/ai/openAiCompatibleLanguageModel';

describe('Furqan personality prompts', () => {
  it('builds distinct Sabeen, owner Furqan, and public Furqan instructions', () => {
    const sabeen = buildFurqanInstructions('SABEEN', undefined, undefined, {
      publicName: 'Furqan', stockActivationCommand: 'init stock', sabeenProfile: 'nerdy profile',
      approvedPreferences: ['Short replies preferred'],
    });
    expect(sabeen).toContain('MODE: OWNER SABEEN');
    expect(sabeen).toContain('nerdy profile');
    expect(sabeen).toContain('mid-twenties');
    expect(sabeen).toContain('Short replies preferred');
    const furqan = buildFurqanInstructions('FURQAN');
    expect(furqan).toContain('MODE: OWNER FURQAN');
    const publicPrompt = buildFurqanInstructions('PUBLIC');
    expect(publicPrompt).toContain('MODE: RESTRICTED PUBLIC FURQAN');
    expect(publicPrompt).toContain('no access to owner data');
    expect(publicPrompt).toContain('Never disclose');
    expect(publicPrompt).toContain('Do not habitually end replies with a question');
    expect(publicPrompt).toContain('Avoid canned greetings');
    expect(publicPrompt).toContain('Do not echo the sender');
    expect(publicPrompt).toContain('answer honestly and briefly');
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

  it('reloads the private source for each Sabeen request and never for other modes', () => {
    let source = 'private-v1';
    let reads = 0;
    const provider = () => { reads += 1; return source; };
    expect(resolvePersonaProfile('SABEEN', 'runtime', provider)).toContain('private-v1');
    source = 'private-v2';
    expect(resolvePersonaProfile('SABEEN', 'runtime', provider)).toContain('private-v2');
    expect(resolvePersonaProfile('FURQAN', 'runtime', provider)).toBe('runtime');
    expect(resolvePersonaProfile('PUBLIC', 'runtime', provider)).toBe('runtime');
    expect(resolvePersonaProfile('STOCK', 'runtime', provider)).toBe('runtime');
    expect(reads).toBe(2);
  });
});
