import { OpenAiCompatibleLanguageModel } from '../ai/openAiCompatibleLanguageModel.js';
export { buildFurqanInstructions } from '../ai/furqanInstructions.js';

export interface OpenAiStockLanguageModelOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
  readonly publicName: string;
  readonly stockActivationCommand: string;
  readonly sabeenRuntimeProfile: string;
  readonly sabeenPrivateProfileProvider: () => string;
}

export class OpenAiStockLanguageModel extends OpenAiCompatibleLanguageModel {
  public constructor(options: OpenAiStockLanguageModelOptions) {
    super({ ...options, provider: 'OPENAI' });
  }
}
