import type {
  StockConversationRequest,
  StockLanguageModel,
} from '../../app/ports/stockLanguageModel.js';

const CONSULTATION_PATTERN = /\b(double\s*check|second\s+opinion|mashwara|verify|confirm)\b/i;

export interface RoutedLanguageModelOptions {
  readonly openAi?: StockLanguageModel;
  readonly grok?: StockLanguageModel;
}

function latestOwnerText(request: StockConversationRequest): string {
  return [...request.history].reverse().find((turn) => turn.role === 'user')?.content ?? '';
}

function advisorRequest(request: StockConversationRequest): StockConversationRequest {
  return {
    ownerJid: request.ownerJid,
    mode: request.mode,
    ...(request.mode === 'STOCK'
      ? {
          portfolioContext:
            'Detailed local portfolio is intentionally withheld from the reviewer. Do not invent data; provide only a brief risk/logic critique.',
        }
      : {}),
    history: [{
      role: 'user',
      content: `Act only as a concise second-opinion reviewer. Identify a material factual, logic, or safety issue in this request; do not answer at length:\n${latestOwnerText(request)}`,
    }],
  };
}

export class RoutedLanguageModel implements StockLanguageModel {
  public constructor(private readonly options: RoutedLanguageModelOptions) {}

  public async respond(request: StockConversationRequest): Promise<string> {
    const primary =
      request.mode === 'STOCK'
        ? this.options.openAi
        : (this.options.grok ?? this.options.openAi);
    if (primary === undefined) {
      throw new Error(`${request.mode} conversation provider is not configured`);
    }

    const shouldConsult =
      CONSULTATION_PATTERN.test(latestOwnerText(request)) &&
      this.options.openAi !== undefined &&
      this.options.grok !== undefined;
    if (!shouldConsult) {
      return primary.respond(request);
    }

    const reviewer = request.mode === 'STOCK' ? this.options.grok : this.options.openAi;
    let reviewerNotes: string | undefined;
    try {
      reviewerNotes = (await reviewer.respond(advisorRequest(request))).trim() || undefined;
    } catch (error: unknown) {
      console.error(
        'Second-provider consultation failed',
        error instanceof Error ? error.name : 'UnknownError',
      );
    }
    return primary.respond({
      ...request,
      ...(reviewerNotes === undefined ? {} : { reviewerNotes }),
    });
  }
}
