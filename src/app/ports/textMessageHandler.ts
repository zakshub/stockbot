import type { IncomingTextMessage } from '../../domain/types';

export interface TextMessageHandler {
  handle(message: IncomingTextMessage): Promise<string>;
}
