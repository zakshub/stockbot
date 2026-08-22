import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type {
  AudioTranscriber,
  VideoAnalysisInput,
  VideoPreprocessor,
} from '../../app/ports/mediaServices.js';

const execFileAsync = promisify(execFile);

export interface FfmpegVideoPreprocessorOptions {
  readonly ffmpegPath: string;
  readonly maximumFrames: number;
  readonly frameIntervalSeconds: number;
  readonly transcriber?: AudioTranscriber;
}

export class FfmpegVideoPreprocessor implements VideoPreprocessor {
  public constructor(private readonly options: FfmpegVideoPreprocessorOptions) {}

  public async process(data: Uint8Array, mimeType: string): Promise<VideoAnalysisInput> {
    const directory = await mkdtemp(join(tmpdir(), 'psx-signalbot-video-'));
    const inputPath = join(directory, `input.${mimeType.includes('webm') ? 'webm' : 'mp4'}`);
    const audioPath = join(directory, 'audio.mp3');
    const framePattern = join(directory, 'frame-%03d.jpg');
    try {
      await writeFile(inputPath, data);
      const transcript = await this.extractTranscript(inputPath, audioPath);
      await execFileAsync(
        this.options.ffmpegPath,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          inputPath,
          '-vf',
          `fps=1/${this.options.frameIntervalSeconds},scale=min(1280\\,iw):-2`,
          '-frames:v',
          String(this.options.maximumFrames),
          '-q:v',
          '3',
          framePattern,
        ],
        { windowsHide: true, maxBuffer: 1_048_576, timeout: 60_000 },
      );
      const frameNames = (await readdir(directory))
        .filter((name) => /^frame-\d{3}\.jpg$/.test(name))
        .sort()
        .slice(0, this.options.maximumFrames);
      if (frameNames.length === 0) {
        throw new Error('Video contained no extractable frames');
      }
      const frames = await Promise.all(
        frameNames.map(async (name) => ({
          data: await readFile(join(directory, name)),
          mimeType: 'image/jpeg' as const,
        })),
      );
      return {
        frames,
        ...(transcript === undefined ? {} : { transcript }),
      };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private async extractTranscript(
    inputPath: string,
    audioPath: string,
  ): Promise<string | undefined> {
    if (this.options.transcriber === undefined) {
      return undefined;
    }
    try {
      await execFileAsync(
        this.options.ffmpegPath,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          inputPath,
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-y',
          audioPath,
        ],
        { windowsHide: true, maxBuffer: 1_048_576, timeout: 60_000 },
      );
      const text = await this.options.transcriber.transcribe({
        data: await readFile(audioPath),
        mimeType: 'audio/mpeg',
        fileName: 'video-audio.mp3',
      });
      return text.trim() || undefined;
    } catch {
      return undefined;
    }
  }
}
