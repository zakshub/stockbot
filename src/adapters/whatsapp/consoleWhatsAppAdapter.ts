import { createInterface, type Interface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import type { TextMessageHandler } from '../../app/ports/textMessageHandler';
import type { WhatsAppAdapter } from './whatsappAdapter';

export class ConsoleWhatsAppAdapter implements WhatsAppAdapter {
  private interface: Interface | undefined;

  public constructor(private readonly handler: TextMessageHandler) {}

  async start(): Promise<void> {
    if (this.interface !== undefined) {
      return;
    }

    const terminal = createInterface({ input: stdin, output: stdout, prompt: 'psx> ' });
    this.interface = terminal;
    stdout.write('psx-signalbot local console. Type help or press Ctrl+C to exit.\n');
    terminal.prompt();

    terminal.on('line', (line) => {
      void this.handler
        .handle({ senderId: 'local-console', text: line })
        .then((response) => stdout.write(`${response}\n`))
        .catch(() => stdout.write('Unable to process command.\n'))
        .finally(() => terminal.prompt());
    });
  }

  async stop(): Promise<void> {
    this.interface?.close();
    this.interface = undefined;
  }
}
