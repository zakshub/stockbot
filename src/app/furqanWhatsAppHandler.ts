import type { ActivatedStockAssistantHandler } from './activatedStockAssistantHandler.js';
import type {
  AudioTranscriber,
  ImageGenerator,
  VideoPreprocessor,
} from './ports/mediaServices.js';
import type {
  IncomingWhatsAppMessage,
  WhatsAppHandlerResponse,
  WhatsAppMessageHandler,
} from './ports/whatsAppMessageHandler.js';
import { normalizeWhatsAppJid } from '../shared/whatsappIdentity.js';

const IMAGE_PROMPT_PATTERNS = [
  /^image\s+(.+)$/is,
  /^generate\s+image\s+(.+)$/is,
  /^pic\s+banao\s+(.+)$/is,
  /^tasveer\s+banao\s+(.+)$/is,
] as const;

export interface FurqanWhatsAppHandlerOptions {
  readonly ownerJid: string;
  readonly textHandler: ActivatedStockAssistantHandler;
  readonly imageMaximumBytes: number;
  readonly audioMaximumBytes: number;
  readonly videoMaximumBytes: number;
  readonly transcriber?: AudioTranscriber;
  readonly imageGenerator?: ImageGenerator;
  readonly videoPreprocessor?: VideoPreprocessor;
}

function parseImagePrompt(text: string): string | undefined {
  const normalized = text.trim();
  for (const pattern of IMAGE_PROMPT_PATTERNS) {
    const match = pattern.exec(normalized);
    const prompt = match?.[1]?.trim();
    if (prompt !== undefined && prompt !== '') {
      return prompt;
    }
  }
  return undefined;
}

function audioFileName(mimeType: string): string {
  if (mimeType.includes('ogg')) return 'voice.ogg';
  if (mimeType.includes('webm')) return 'voice.webm';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'voice.m4a';
  if (mimeType.includes('wav')) return 'voice.wav';
  return 'voice.mp3';
}

export class FurqanWhatsAppHandler implements WhatsAppMessageHandler {
  private readonly ownerJid: string;

  public constructor(private readonly options: FurqanWhatsAppHandlerOptions) {
    this.ownerJid = normalizeWhatsAppJid(options.ownerJid);
  }

  public async handle(message: IncomingWhatsAppMessage): Promise<WhatsAppHandlerResponse> {
    const isOwner = normalizeWhatsAppJid(message.senderId) === this.ownerJid;
    if (!isOwner) {
      if (message.media !== undefined) {
        return this.options.textHandler.handleMediaConversation(message, '');
      }
      return this.options.textHandler.handle(message);
    }
    if (message.media !== undefined) {
      return this.handleMedia(message);
    }

    const imagePrompt = parseImagePrompt(message.text);
    if (imagePrompt === undefined) {
      return this.options.textHandler.handle(message);
    }
    if (this.options.imageGenerator === undefined) {
      return 'Image generation ke liye OpenAI API key configure nahi hai.';
    }
    try {
      const image = await this.options.imageGenerator.generate(
        `${imagePrompt}\nDo not fabricate a genuine brokerage statement, trading confirmation, or guaranteed market outcome.`,
      );
      return {
        kind: 'IMAGE',
        data: image.data,
        caption: 'Ye requested image hai. Agar style ya details change karni hon to naya prompt bhej dein.',
      };
    } catch (error: unknown) {
      this.logFailure('Image generation', error);
      return 'Abhi image generate nahi ho saki. Prompt short karke thori dair baad dobara try karein.';
    }
  }

  private async handleMedia(message: IncomingWhatsAppMessage): Promise<string> {
    const media = message.media;
    if (media === undefined) return '';
    if (media.kind === 'AUDIO') return this.handleAudio(message);
    if (media.kind === 'IMAGE') return this.handleImage(message);
    return this.handleVideo(message);
  }

  private async handleAudio(message: IncomingWhatsAppMessage): Promise<string> {
    const media = message.media;
    if (media === undefined || media.kind !== 'AUDIO') return '';
    if (media.data.byteLength > this.options.audioMaximumBytes) {
      return 'Voice message configured size limit se bari hai. Chhoti voice note bhejein.';
    }
    if (this.options.transcriber === undefined) {
      return 'Voice samajhne ke liye OpenAI transcription configure nahi hai.';
    }
    try {
      const transcript = await this.options.transcriber.transcribe({
        data: media.data,
        mimeType: media.mimeType,
        fileName: audioFileName(media.mimeType),
      });
      if (transcript.trim() === '') {
        return 'Voice clear transcribe nahi hui. Dobara short aur clear voice note bhejein.';
      }
      return this.options.textHandler.handleMediaConversation(
        message,
        `[Voice transcript; exact wording may contain errors]\n${transcript}`,
      );
    } catch (error: unknown) {
      this.logFailure('Voice transcription', error);
      return 'Abhi voice message process nahi ho rahi. Text bhej dein ya thori dair baad retry karein.';
    }
  }

  private async handleImage(message: IncomingWhatsAppMessage): Promise<string> {
    const media = message.media;
    if (media === undefined || media.kind !== 'IMAGE') return '';
    if (media.data.byteLength > this.options.imageMaximumBytes) {
      return 'Image configured size limit se bari hai. Compressed screenshot/photo bhejein.';
    }
    if (media.mimeType !== 'image/jpeg' && media.mimeType !== 'image/png') {
      return 'Filhal sirf JPEG ya PNG image samajh sakta hoon.';
    }
    const prompt =
      message.text.trim() === ''
        ? 'Is image ko describe karo. Jo cheez clear nahi hai usay guess na karo.'
        : message.text.trim();
    return this.options.textHandler.handleMediaConversation(
      message,
      `[Owner supplied image]\n${prompt}`,
      [{ data: media.data, mimeType: media.mimeType }],
    );
  }

  private async handleVideo(message: IncomingWhatsAppMessage): Promise<string> {
    const media = message.media;
    if (media === undefined || media.kind !== 'VIDEO') return '';
    if (media.data.byteLength > this.options.videoMaximumBytes) {
      return 'Video configured size limit se bari hai. Short/compressed clip bhejein.';
    }
    if (this.options.videoPreprocessor === undefined) {
      return 'Video analysis configure nahi hai. VPS par FFmpeg aur OpenAI media service chahiye.';
    }
    try {
      const analysis = await this.options.videoPreprocessor.process(media.data, media.mimeType);
      const caption = message.text.trim() || 'Is clip mein kya ho raha hai?';
      const transcript = analysis.transcript ?? '(No usable audio transcript was extracted.)';
      return this.options.textHandler.handleMediaConversation(
        message,
        `[Owner supplied video. Analysis is based on sampled frames and extracted audio, so events between samples may be missed.]\nCaption/question: ${caption}\nAudio transcript: ${transcript}`,
        analysis.frames,
      );
    } catch (error: unknown) {
      this.logFailure('Video processing', error);
      return 'Video process nahi ho saki. FFmpeg/config check karein ya short MP4 clip bhejein.';
    }
  }

  private logFailure(operation: string, error: unknown): void {
    console.error(operation, error instanceof Error ? error.name : 'UnknownError');
  }
}
