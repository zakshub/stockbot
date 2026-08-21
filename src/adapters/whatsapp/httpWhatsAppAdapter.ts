import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TextMessageHandler } from '../../app/ports/textMessageHandler';
import type { WhatsAppAdapter } from './whatsappAdapter';

export interface HttpWhatsAppAdapterOptions {
  readonly host: string;
  readonly port: number;
  readonly maxBodyBytes: number;
  readonly allowMessages?: boolean;
}

class HttpRequestError extends Error {
  public constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpRequestError';
  }
}

interface MessagePayload {
  readonly senderId: string;
  readonly text: string;
}

function sendJson(response: ServerResponse, statusCode: number, body: object): void {
  const encoded = JSON.stringify(body);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(encoded),
    'cache-control': 'no-store',
  });
  response.end(encoded);
}

function validatePayload(value: unknown): MessagePayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpRequestError(400, 'Body must be a JSON object');
  }

  const candidate = value as Record<string, unknown>;
  if (typeof candidate.senderId !== 'string' || candidate.senderId.trim() === '') {
    throw new HttpRequestError(400, 'senderId must be a non-empty string');
  }
  if (typeof candidate.text !== 'string' || candidate.text.trim() === '') {
    throw new HttpRequestError(400, 'text must be a non-empty string');
  }

  return { senderId: candidate.senderId.trim(), text: candidate.text };
}

async function readJsonBody(request: IncomingMessage, maxBodyBytes: number): Promise<unknown> {
  const contentType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new HttpRequestError(415, 'Content-Type must be application/json');
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    totalBytes += buffer.length;
    if (totalBytes > maxBodyBytes) {
      throw new HttpRequestError(413, 'Request body is too large');
    }
    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    throw new HttpRequestError(400, 'Request body is required');
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpRequestError(400, 'Request body is not valid JSON');
  }
}

export class HttpWhatsAppAdapter implements WhatsAppAdapter {
  private server: Server | undefined;

  public constructor(
    private readonly handler: TextMessageHandler,
    private readonly options: HttpWhatsAppAdapterOptions,
  ) {}

  get boundPort(): number | undefined {
    const address = this.server?.address();
    return typeof address === 'object' && address !== null
      ? (address as AddressInfo).port
      : undefined;
  }

  async start(): Promise<void> {
    if (this.server !== undefined) {
      return;
    }

    const server = createServer((request, response) => {
      void this.handleRequest(request, response);
    });

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error): void => reject(error);
      server.once('error', onError);
      server.listen(this.options.port, this.options.host, () => {
        server.off('error', onError);
        resolve();
      });
    });

    this.server = server;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    if (server === undefined || !server.listening) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error === undefined ? resolve() : reject(error)));
    });
  }

  private async handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/health') {
        sendJson(response, 200, { status: 'ok' });
        return;
      }

      if (
        request.method !== 'POST' ||
        url.pathname !== '/messages' ||
        this.options.allowMessages === false
      ) {
        sendJson(response, 404, { error: 'Not found' });
        return;
      }

      const payload = validatePayload(await readJsonBody(request, this.options.maxBodyBytes));
      const message = await this.handler.handle(payload);
      sendJson(response, 200, { senderId: payload.senderId, message });
    } catch (error: unknown) {
      if (error instanceof HttpRequestError) {
        sendJson(response, error.statusCode, { error: error.message });
        return;
      }

      console.error('Message handling failed');
      sendJson(response, 500, { error: 'Unable to process message' });
    }
  }
}
