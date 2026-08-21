export interface WhatsAppAdapter {
  start(): Promise<void>;
  stop(): Promise<void>;
}
