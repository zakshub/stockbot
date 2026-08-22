export interface AudioTranscriptionRequest {
  readonly data: Uint8Array;
  readonly mimeType: string;
  readonly fileName: string;
}

export interface AudioTranscriber {
  transcribe(request: AudioTranscriptionRequest): Promise<string>;
}

export interface GeneratedImage {
  readonly data: Uint8Array;
  readonly mimeType: 'image/png';
}

export interface ImageGenerator {
  generate(prompt: string): Promise<GeneratedImage>;
}

export interface VideoAnalysisInput {
  readonly transcript?: string;
  readonly frames: readonly {
    readonly data: Uint8Array;
    readonly mimeType: 'image/jpeg';
  }[];
}

export interface VideoPreprocessor {
  process(data: Uint8Array, mimeType: string): Promise<VideoAnalysisInput>;
}
