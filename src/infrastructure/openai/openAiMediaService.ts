import OpenAI, { toFile } from 'openai';
import type {
  AudioTranscriber,
  AudioTranscriptionRequest,
  GeneratedImage,
  ImageGenerator,
} from '../../app/ports/mediaServices.js';

export interface OpenAiMediaServiceOptions {
  readonly apiKey: string;
  readonly transcriptionModel: string;
  readonly imageModel: string;
  readonly timeoutMs: number;
}

export class OpenAiMediaService implements AudioTranscriber, ImageGenerator {
  private readonly client: OpenAI;

  public constructor(private readonly options: OpenAiMediaServiceOptions) {
    this.client = new OpenAI({ apiKey: options.apiKey, timeout: options.timeoutMs });
  }

  public async transcribe(request: AudioTranscriptionRequest): Promise<string> {
    const file = await toFile(Buffer.from(request.data), request.fileName, {
      type: request.mimeType,
    });
    const response = await this.client.audio.transcriptions.create({
      file,
      model: this.options.transcriptionModel,
      prompt:
        'The speaker may mix Roman Urdu, Urdu, and English and may mention PSX symbols such as EFERT, ENGROH, KEL, LUCK, MARI, OGDC, and PAEL.',
    });
    return response.text.trim();
  }

  public async generate(prompt: string): Promise<GeneratedImage> {
    const response = await this.client.images.generate({
      model: this.options.imageModel,
      prompt,
      n: 1,
      output_format: 'png',
      quality: 'low',
      size: '1024x1024',
    });
    const encoded = response.data?.[0]?.b64_json;
    if (encoded === undefined || encoded === '') {
      throw new Error('Image provider returned no image data');
    }
    return { data: Buffer.from(encoded, 'base64'), mimeType: 'image/png' };
  }
}
