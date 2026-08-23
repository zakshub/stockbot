import pino from 'pino';
import qrcode from 'qrcode-terminal';
import type {
  IncomingMediaKind,
  WhatsAppHandlerResponse,
  WhatsAppMessageHandler,
} from '../../app/ports/whatsAppMessageHandler.js';
import type { ProcessedMessageRepository } from '../../domain/repositories/repositories.js';
import { normalizePhoneNumber, normalizeWhatsAppJid } from '../../shared/whatsappIdentity.js';
import type { WhatsAppAdapter } from './whatsappAdapter.js';

export interface EventPort {
  on(event: string, listener: (value: unknown) => void): void;
}

export interface SocketPort {
  readonly ev: EventPort;
  readonly user?: { readonly id: string };
  sendMessage(
    jid: string,
    content:
      | { readonly text: string }
      | { readonly image: Uint8Array; readonly caption: string },
  ): Promise<unknown>;
  end(error?: Error): void;
}

export interface SocketBundle {
  readonly socket: SocketPort;
  readonly saveCreds: () => Promise<void>;
}

export interface BaileysWhatsAppAdapterOptions {
  readonly authDirectory: string;
  readonly expectedBotNumber: string;
  readonly allowedNumbers: readonly string[];
  readonly blockedNumbers?: readonly string[];
  readonly publicRepliesEnabled: boolean;
  readonly reconnectMaximumMs: number;
  readonly socketFactory?: () => Promise<SocketBundle>;
  readonly renderQr?: (qr: string) => void;
  readonly now?: () => Date;
  readonly mediaDownloader?: (rawMessage: unknown) => Promise<Uint8Array>;
}

export interface ExtractedInboundMessage {
  readonly messageId: string;
  readonly senderJid: string;
  readonly text: string;
  readonly media?: {
    readonly kind: IncomingMediaKind;
    readonly mimeType: string;
    readonly rawMessage: unknown;
  };
}

function normalizedPhoneJid(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const jid = value.trim().toLowerCase();
  if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@c.us')) {
    return undefined;
  }
  return normalizeWhatsAppJid(jid);
}

function canonicalDirectSenderJid(
  key: Record<string, unknown>,
  remoteJid: string,
): string | undefined {
  const directPhoneJid = normalizedPhoneJid(remoteJid);
  if (directPhoneJid !== undefined) {
    return directPhoneJid;
  }
  if (!remoteJid.endsWith('@lid')) {
    return undefined;
  }
  return normalizedPhoneJid(key.remoteJidAlt) ?? normalizedPhoneJid(key.participantAlt);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function extractTextContent(value: unknown, depth = 0): string | undefined {
  if (depth > 4) {
    return undefined;
  }
  const content = asRecord(value);
  if (content === undefined) {
    return undefined;
  }
  if (typeof content.conversation === 'string') {
    return content.conversation;
  }
  const extended = asRecord(content.extendedTextMessage);
  if (typeof extended?.text === 'string') {
    return extended.text;
  }

  for (const wrapperName of [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
  ]) {
    const wrapper = asRecord(content[wrapperName]);
    if (wrapper?.message !== undefined) {
      const nested = extractTextContent(wrapper.message, depth + 1);
      if (nested !== undefined) {
        return nested;
      }
    }
  }
  return undefined;
}

function unwrapMessageContent(value: unknown, depth = 0): Record<string, unknown> | undefined {
  if (depth > 4) return undefined;
  const content = asRecord(value);
  if (content === undefined) return undefined;
  for (const wrapperName of [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
  ]) {
    const wrapper = asRecord(content[wrapperName]);
    if (wrapper?.message !== undefined) {
      return unwrapMessageContent(wrapper.message, depth + 1);
    }
  }
  return content;
}

function canonicalMimeType(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  return value.split(';', 1)[0]?.trim().toLowerCase() || fallback;
}

function extractMediaContent(
  rawMessage: unknown,
): ExtractedInboundMessage['media'] | undefined {
  const message = asRecord(rawMessage);
  const content = unwrapMessageContent(message?.message);
  if (content === undefined) return undefined;
  const image = asRecord(content.imageMessage);
  if (image !== undefined) {
    return {
      kind: 'IMAGE',
      mimeType: canonicalMimeType(image.mimetype, 'image/jpeg'),
      rawMessage,
    };
  }
  const video = asRecord(content.videoMessage);
  if (video !== undefined) {
    return {
      kind: 'VIDEO',
      mimeType: canonicalMimeType(video.mimetype, 'video/mp4'),
      rawMessage,
    };
  }
  const audio = asRecord(content.audioMessage);
  if (audio !== undefined) {
    return {
      kind: 'AUDIO',
      mimeType: canonicalMimeType(audio.mimetype, 'audio/ogg'),
      rawMessage,
    };
  }
  return undefined;
}

function extractMediaCaption(value: unknown): string | undefined {
  const message = asRecord(value);
  const content = unwrapMessageContent(message?.message);
  const image = asRecord(content?.imageMessage);
  const video = asRecord(content?.videoMessage);
  const caption = image?.caption ?? video?.caption;
  return typeof caption === 'string' ? caption : undefined;
}

export function extractInboundMessage(value: unknown): ExtractedInboundMessage | undefined {
  const message = asRecord(value);
  const key = asRecord(message?.key);
  if (
    message === undefined ||
    key === undefined ||
    key.fromMe === true ||
    typeof key.remoteJid !== 'string' ||
    typeof key.id !== 'string' ||
    key.id.trim() === ''
  ) {
    return undefined;
  }

  const rawJid = key.remoteJid.trim().toLowerCase();
  if (
    rawJid === 'status@broadcast' ||
    rawJid.endsWith('@g.us') ||
    rawJid.endsWith('@broadcast') ||
    rawJid.endsWith('@newsletter')
  ) {
    return undefined;
  }

  const senderJid = canonicalDirectSenderJid(key, rawJid);
  if (senderJid === undefined) {
    return undefined;
  }

  const media = extractMediaContent(value);
  const text = (extractTextContent(message.message) ?? extractMediaCaption(value) ?? '').trim();
  if (text === '' && media === undefined) {
    return undefined;
  }
  return {
    messageId: key.id,
    senderJid,
    text,
    ...(media === undefined ? {} : { media }),
  };
}

function statusCodeFromError(value: unknown): number | undefined {
  const error = asRecord(value);
  const output = asRecord(error?.output);
  return typeof output?.statusCode === 'number' ? output.statusCode : undefined;
}

function errorLabel(value: unknown): string {
  return value instanceof Error ? value.name : 'UnknownError';
}

export class BaileysWhatsAppAdapter implements WhatsAppAdapter {
  private readonly allowedJids: ReadonlySet<string>;
  private readonly blockedJids: ReadonlySet<string>;
  private socket: SocketPort | undefined;
  private stopping = false;
  private identityRejected = false;
  private reconnectAttempt = 0;
  private reconnectTimer: NodeJS.Timeout | undefined;
  private processing = Promise.resolve();
  private loggedOutStatusCode = 401;
  private mediaDownloader: ((rawMessage: unknown) => Promise<Uint8Array>) | undefined;

  public constructor(
    private readonly handler: WhatsAppMessageHandler,
    private readonly receipts: ProcessedMessageRepository,
    private readonly options: BaileysWhatsAppAdapterOptions,
  ) {
    const primaryOwner = options.allowedNumbers[0];
    if (primaryOwner === undefined) {
      throw new Error('Baileys adapter requires one owner number');
    }
    this.allowedJids = new Set([normalizeWhatsAppJid(primaryOwner)]);
    this.blockedJids = new Set((options.blockedNumbers ?? []).map(normalizeWhatsAppJid));
    if ([...this.allowedJids].some((jid) => this.blockedJids.has(jid))) {
      throw new Error('A WhatsApp owner cannot also be blocked');
    }
    this.mediaDownloader = options.mediaDownloader;
  }

  public async start(): Promise<void> {
    if (this.socket !== undefined || this.stopping) {
      return;
    }
    await this.connect();
  }

  public async stop(): Promise<void> {
    this.stopping = true;
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    await this.processing.catch(() => undefined);
    const socket = this.socket;
    this.socket = undefined;
    socket?.end();
  }

  private async connect(): Promise<void> {
    const bundle =
      this.options.socketFactory === undefined
        ? await this.createDefaultSocket()
        : await this.options.socketFactory();
    if (this.stopping) {
      bundle.socket.end();
      return;
    }
    this.socket = bundle.socket;

    bundle.socket.ev.on('creds.update', () => {
      void bundle.saveCreds().catch((error: unknown) => {
        console.error('WhatsApp credential persistence failed', errorLabel(error));
      });
    });
    bundle.socket.ev.on('connection.update', (value: unknown) => {
      this.handleConnectionUpdate(value);
    });
    bundle.socket.ev.on('messages.upsert', (value: unknown) => {
      this.processing = this.processing
        .then(() => this.handleMessageUpsert(value))
        .catch((error: unknown) => {
          console.error('WhatsApp inbound processing failed', errorLabel(error));
        });
    });
  }

  private async createDefaultSocket(): Promise<SocketBundle> {
    const baileys = await import('@whiskeysockets/baileys');
    this.loggedOutStatusCode = baileys.DisconnectReason.loggedOut;
    const { state, saveCreds } = await baileys.useMultiFileAuthState(
      this.options.authDirectory,
    );
    const actual = baileys.default({
      auth: state,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      logger: pino({ level: 'silent' }),
    });
    const mediaLogger = pino({ level: 'silent' });
    this.mediaDownloader = async (rawMessage: unknown) => {
      const downloaded = await baileys.downloadMediaMessage(
        rawMessage as never,
        'buffer',
        {},
        {
          logger: mediaLogger as never,
          reuploadRequest: actual.updateMediaMessage,
        },
      );
      if (!Buffer.isBuffer(downloaded)) {
        throw new Error('WhatsApp media downloader returned a stream instead of a buffer');
      }
      return downloaded;
    };
    return {
      socket: actual as unknown as SocketPort,
      saveCreds,
    };
  }

  private handleConnectionUpdate(value: unknown): void {
    const update = asRecord(value);
    if (update === undefined) {
      return;
    }
    if (typeof update.qr === 'string') {
      console.log('Scan this QR from the dedicated Furqan WhatsApp account:');
      (this.options.renderQr ?? ((qr) => qrcode.generate(qr, { small: true })))(update.qr);
    }

    if (update.connection === 'open') {
      if (!this.verifyConnectedIdentity()) {
        return;
      }
      this.reconnectAttempt = 0;
      console.log('Furqan WhatsApp connection opened for the configured bot account.');
      void this.flushReadyResponses();
      return;
    }

    if (update.connection !== 'close' || this.stopping || this.identityRejected) {
      return;
    }
    this.socket = undefined;
    const disconnect = asRecord(update.lastDisconnect);
    const statusCode = statusCodeFromError(disconnect?.error);
    if (statusCode === this.loggedOutStatusCode) {
      console.error('WhatsApp session is logged out. Run pairing again; automatic reconnect stopped.');
      return;
    }
    this.scheduleReconnect();
  }

  private verifyConnectedIdentity(): boolean {
    const connectedId = this.socket?.user?.id;
    if (connectedId === undefined) {
      console.error('WhatsApp connected without a readable account identity; processing disabled.');
      this.identityRejected = true;
      this.socket?.end(new Error('Connected WhatsApp identity is unavailable'));
      return false;
    }
    const connected = normalizePhoneNumber(connectedId);
    const expected = normalizePhoneNumber(this.options.expectedBotNumber);
    if (connected !== expected) {
      console.error(
        `Wrong WhatsApp account paired (ending ${connected.slice(-4)}); expected bot ending ${expected.slice(-4)}. Processing disabled.`,
      );
      this.identityRejected = true;
      this.socket?.end(new Error('Wrong WhatsApp account paired'));
      return false;
    }
    return true;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== undefined || this.stopping) {
      return;
    }
    const delay = Math.min(
      2_000 * 2 ** Math.min(this.reconnectAttempt, 8),
      this.options.reconnectMaximumMs,
    );
    this.reconnectAttempt += 1;
    console.log(`WhatsApp disconnected; reconnecting in ${delay} ms.`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect().catch((error: unknown) => {
        console.error('WhatsApp reconnect attempt failed', errorLabel(error));
        this.scheduleReconnect();
      });
    }, delay);
  }

  private async handleMessageUpsert(value: unknown): Promise<void> {
    const event = asRecord(value);
    if (event?.type !== 'notify' || !Array.isArray(event.messages)) {
      return;
    }
    for (const raw of event.messages) {
      const inbound = extractInboundMessage(raw);
      if (inbound === undefined || !this.isSenderEnabled(inbound.senderJid)) {
        continue;
      }
      await this.processAuthorizedMessage(inbound);
    }
  }

  private async processAuthorizedMessage(inbound: ExtractedInboundMessage): Promise<void> {
    const messageKey = `${inbound.senderJid}:${inbound.messageId}`;
    const existing = this.receipts.find(messageKey);
    if (existing !== undefined) {
      if (existing.status === 'RESPONSE_READY' && existing.responseText !== undefined) {
        await this.sendStoredResponse(existing.messageKey, existing.senderJid, existing.responseText);
      }
      return;
    }

    const now = this.nowIso();
    const claimed = this.receipts.claim({
      messageKey,
      messageId: inbound.messageId,
      senderJid: inbound.senderJid,
      commandText: inbound.text || `[${inbound.media?.kind ?? 'MESSAGE'}]`,
      receivedAt: now,
    });
    if (!claimed) {
      return;
    }

    try {
      const media =
        inbound.media === undefined
          ? undefined
          : this.allowedJids.has(inbound.senderJid)
            ? await this.downloadAuthorizedMedia(inbound)
            : {
                kind: inbound.media.kind,
                mimeType: inbound.media.mimeType,
                data: new Uint8Array(),
              };
      const response = await this.handler.handle({
        senderId: inbound.senderJid,
        text: inbound.text,
        messageId: inbound.messageId,
        receivedAt: now,
        ...(media === undefined ? {} : { media }),
      });
      if (typeof response !== 'string') {
        await this.sendImageResponse(messageKey, inbound.senderJid, response);
        return;
      }
      const clean = response.trim();
      if (clean === '') {
        this.receipts.markIgnored(messageKey, this.nowIso());
        return;
      }
      this.receipts.saveResponse(messageKey, clean, this.nowIso());
      await this.sendStoredResponse(messageKey, inbound.senderJid, clean);
    } catch (error: unknown) {
      const current = this.receipts.find(messageKey);
      if (current?.status === 'RECEIVED') {
        this.receipts.markFailed(messageKey, errorLabel(error), this.nowIso());
      }
      console.error('Authorized WhatsApp message failed', errorLabel(error));
    }
  }

  private async downloadAuthorizedMedia(
    inbound: ExtractedInboundMessage,
  ): Promise<
    | {
        readonly kind: IncomingMediaKind;
        readonly mimeType: string;
        readonly data: Uint8Array;
      }
    | undefined
  > {
    if (inbound.media === undefined) return undefined;
    if (this.mediaDownloader === undefined) {
      throw new Error('WhatsApp media downloader is unavailable');
    }
    return {
      kind: inbound.media.kind,
      mimeType: inbound.media.mimeType,
      data: await this.mediaDownloader(inbound.media.rawMessage),
    };
  }

  private async sendImageResponse(
    messageKey: string,
    senderJid: string,
    response: Exclude<WhatsAppHandlerResponse, string>,
  ): Promise<void> {
    const socket = this.socket;
    if (socket === undefined) return;
    try {
      await socket.sendMessage(senderJid, {
        image: response.data,
        caption: response.caption,
      });
      this.receipts.saveResponse(
        messageKey,
        '[Generated image delivered; binary media was not retained]',
        this.nowIso(),
      );
      this.receipts.markSent(messageKey, this.nowIso());
    } catch (error: unknown) {
      this.receipts.markFailed(messageKey, errorLabel(error), this.nowIso());
      throw error;
    }
  }

  private async sendStoredResponse(
    messageKey: string,
    senderJid: string,
    responseText: string,
  ): Promise<void> {
    const socket = this.socket;
    if (socket === undefined) {
      return;
    }
    try {
      await socket.sendMessage(senderJid, { text: responseText });
      this.receipts.markSent(messageKey, this.nowIso());
    } catch (error: unknown) {
      this.receipts.recordSendFailure(messageKey, errorLabel(error), this.nowIso());
      throw error;
    }
  }

  private async flushReadyResponses(): Promise<void> {
    for (const receipt of this.receipts.listReady(100)) {
      if (receipt.responseText === undefined || !this.isSenderEnabled(receipt.senderJid)) {
        continue;
      }
      try {
        await this.sendStoredResponse(receipt.messageKey, receipt.senderJid, receipt.responseText);
      } catch (error: unknown) {
        console.error('Pending WhatsApp response send failed', errorLabel(error));
        return;
      }
    }
  }

  private nowIso(): string {
    return (this.options.now ?? (() => new Date()))().toISOString();
  }

  private isSenderEnabled(senderJid: string): boolean {
    return !this.blockedJids.has(senderJid) &&
      (this.allowedJids.has(senderJid) || this.options.publicRepliesEnabled);
  }
}
