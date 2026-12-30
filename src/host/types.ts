import type { Video, PreviewSettings } from '../core/preview';
export interface Library { id: string; name: string }
export interface StreamQuality { bitrate?: number; adaptive: boolean }
export interface PlaybackInfo {
  method?: 'Original' | 'Direct stream' | 'Transcoding';
  sourceBitrate?: number;
  renditionBitrate?: number;
}
export interface Stream extends PlaybackInfo { url: string; hls: boolean; offset: number; dispose(): Promise<void> }
export interface CastMember { id: string; name: string; role?: string; image?: string; profileUrl?: string }
export interface VideoDetails { favorite: boolean; cast: CastMember[] }
export interface ShortsHost {
  details?(id: string, signal: AbortSignal): Promise<VideoDetails>;
  setFavorite?(id: string, favorite: boolean): Promise<boolean>;
  libraries(signal: AbortSignal): Promise<Library[]>;
  videos(library: string, signal: AbortSignal): Promise<Video[]>;
  stream(video: Video, start: number, signal: AbortSignal, quality?: StreamQuality): Promise<Stream>;
  openVideo(video: Video): void;
  exit(): void;
  exitLabel?: string;
  previewSettings?: PreviewSettings;
  settingsPage?: boolean;
  libraryId?: string;
  artwork?(video: Video): string;
  savePreviewSettings?(settings: PreviewSettings): void;
}
