import { OpenAiCompatibleLanguageModel } from '../ai/openAiCompatibleLanguageModel.js';

export interface XAiLanguageModelOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
}

export class XAiLanguageModel extends OpenAiCompatibleLanguageModel {
  public constructor(options: XAiLanguageModelOptions) {
    super({ ...options, provider: 'XAI', baseUrl: 'https://api.x.ai/v1' });
  }
}
