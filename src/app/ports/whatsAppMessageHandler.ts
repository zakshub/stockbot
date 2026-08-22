import type { IncomingTextMessage } from '../../domain/types.js';

export type IncomingMediaKind = 'AUDIO' | 'IMAGE' | 'VIDEO';

export interface IncomingWhatsAppMedia {
  readonly kind: IncomingMediaKind;
  readonly mimeType: string;
  readonly data: Uint8Array;
}

export interface IncomingWhatsAppMessage extends IncomingTextMessage {
  readonly media?: IncomingWhatsAppMedia;
}

export type WhatsAppHandlerResponse =
  | string
  | {
      readonly kind: 'IMAGE';
      readonly data: Uint8Array;
      readonly caption: string;
    };

export interface WhatsAppMessageHandler {
  handle(message: IncomingWhatsAppMessage): Promise<WhatsAppHandlerResponse>;
}
