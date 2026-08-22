import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import type { ResponseInput } from 'openai/resources/responses/responses';
import type {
  StockConversationRequest,
  StockLanguageModel,
} from '../../app/ports/stockLanguageModel.js';
import { buildFurqanInstructions } from './furqanInstructions.js';

export interface OpenAiCompatibleLanguageModelOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
  readonly provider: 'OPENAI' | 'XAI';
  readonly baseUrl?: string;
  readonly publicName: string;
  readonly stockActivationCommand: string;
  readonly sabeenRuntimeProfile: string;
  readonly sabeenPrivateProfileProvider: () => string;
}

function buildInput(request: StockConversationRequest): ResponseInput {
  let lastUserIndex = -1;
  for (let index = request.history.length - 1; index >= 0; index -= 1) {
    if (request.history[index]?.role === 'user') {
      lastUserIndex = index;
      break;
    }
  }
  return request.history.map((turn, index) => {
    if (index !== lastUserIndex || request.images === undefined || request.images.length === 0) {
      return { role: turn.role, content: turn.content };
    }
    return {
      role: turn.role,
      content: [
        { type: 'input_text', text: turn.content },
        ...request.images.map((image) => ({
          type: 'input_image' as const,
          detail: 'high' as const,
          image_url: `data:${image.mimeType};base64,${Buffer.from(image.data).toString('base64')}`,
        })),
      ],
    };
  });
}

export function resolvePersonaProfile(
  mode: StockConversationRequest['mode'],
  runtimeProfile: string,
  privateProfileProvider: () => string,
): string {
  return mode === 'SABEEN'
    ? `${runtimeProfile}\n\nPRIVATE OWNER PERSONALITY SOURCE:\n${privateProfileProvider()}`
    : runtimeProfile;
}

export class OpenAiCompatibleLanguageModel implements StockLanguageModel {
  private readonly client: OpenAI;

  public constructor(private readonly options: OpenAiCompatibleLanguageModelOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      timeout: options.timeoutMs,
      ...(options.baseUrl === undefined ? {} : { baseURL: options.baseUrl }),
    });
  }

  public async respond(request: StockConversationRequest): Promise<string> {
    const sabeenProfile = resolvePersonaProfile(
      request.mode,
      this.options.sabeenRuntimeProfile,
      this.options.sabeenPrivateProfileProvider,
    );
    const shared = {
      model: this.options.model,
      instructions: buildFurqanInstructions(
        request.mode,
        request.portfolioContext,
        request.reviewerNotes,
        {
          publicName: this.options.publicName,
          stockActivationCommand: this.options.stockActivationCommand,
          sabeenProfile,
          approvedPreferences: request.approvedPreferences ?? [],
        },
      ),
      input: buildInput(request),
      max_output_tokens: this.options.maxOutputTokens,
      store: false,
    } as const;
    const response =
      this.options.provider === 'OPENAI'
        ? await this.client.responses.create({
            ...shared,
            safety_identifier: createHash('sha256').update(request.ownerJid).digest('hex'),
          })
        : await this.client.responses.create({
            ...shared,
            prompt_cache_key: createHash('sha256').update(request.ownerJid).digest('hex'),
          });
    return response.output_text;
  }
}
