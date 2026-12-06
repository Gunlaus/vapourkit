import type { EncodingSettings } from './encodingSettings';
import type { VideoMetadata } from './videoMetadataExtractor';
import type { FFmpegConfig } from './ffmpegSettingsManager';
import { movflagsFor } from './ffmpegPipeArgs';

export interface DirectStream { pix_fmt?: string; field_order?: string; color_space?: string; color_transfer?: string; color_primaries?: string; color_range?: string; nb_frames?: string; tags?: { rotate?: string }; side_data_list?: Array<{ rotation?: number }>; }
export function canDirectEncode(input: {
  enabled: boolean; filters: Array<{ enabled?: boolean }>; modelPath?: string | null;
  hdr?: boolean; overwriteMatrix?: boolean; segment?: { enabled: boolean }; benchmark?: boolean;
  preview: boolean; encoding: EncodingSettings; processingFormat: string; standardTemplate: boolean; stream: DirectStream;
}): boolean {
  const formats: Record<string, string> = { 'vs.YUV420P8': 'yuv420p', 'vs.YUV420P10': 'yuv420p10le' };
  const s = input.stream;
  const unrotated = [s.tags?.rotate ?? 0, ...(s.side_data_list ?? []).map(data => data.rotation ?? 0)].every(value => Number(value) === 0);
  return input.enabled && input.standardTemplate && !input.preview && !input.hdr && !input.overwriteMatrix
    && !input.modelPath && !input.filters.some(f => f.enabled) && !input.segment?.enabled && !input.benchmark
    && unrotated
    && input.encoding.mode === 'simple' && s.field_order === 'progressive'
    && s.pix_fmt === formats[input.processingFormat] && s.color_space === 'bt709'
    && s.color_transfer === 'bt709' && s.color_primaries === 'bt709' && s.color_range === 'tv';
}
/** One real input: audio, subtitles, metadata and video share source timestamps. */
export function directEncodeArgs(input: string, output: string, metadata: VideoMetadata, config: FFmpegConfig): string[] {
  const args = ['-hide_banner', '-nostats', '-stats_period', '0.5', '-progress', 'pipe:2', '-i', input, '-map', '0:v:0'];
  for (const [kind, present, selected] of [['a', metadata.hasAudio, config.audioTracks], ['s', metadata.hasSubtitles, config.subtitleTracks]] as const) {
    if (!present) continue;
    if (selected === undefined) args.push('-map', `0:${kind}?`);
    else for (const ordinal of selected) args.push('-map', `0:${kind}:${ordinal}?`);
    args.push(`-c:${kind}`, 'copy');
  }
  const video = [...(config.videoArgs ?? [])];
  for (let i = 0; i < video.length - 1; i++) if (video[i] === '-map_metadata' && video[i + 1] === '1') video[i + 1] = '0';
  args.push(...video, '-fps_mode:v:0', 'passthrough');
  const flags = movflagsFor(output, config);
  if (flags.length) args.push('-movflags', flags.join(','));
  args.push('-y', output); return args;
}
