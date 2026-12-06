import { describe, expect, it } from 'vitest';
import { canDirectEncode, directEncodeArgs } from './directEncode';
import { DEFAULT_ENCODING } from './encodingSettings';
const input = { enabled: true, filters: [], modelPath: '', preview: false, encoding: DEFAULT_ENCODING,
  processingFormat: 'vs.YUV420P8', standardTemplate: true, stream: { pix_fmt: 'yuv420p', field_order: 'progressive', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709', color_range: 'tv' } };
describe('direct encode eligibility', () => {
  it('admits identity-format progressive SDR and refuses graph/timing/color changes', () => {
    expect(canDirectEncode(input)).toBe(true);
    for (const patch of [{ filters: [{ enabled: true }] }, { modelPath: 'model.onnx' }, { hdr: true }, { overwriteMatrix: true }, { segment: { enabled: true } }, { preview: true }, { standardTemplate: false }, { processingFormat: 'vs.YUV420P10' }, { stream: { ...input.stream, color_transfer: 'smpte2084' } }, { encoding: { ...DEFAULT_ENCODING, mode: 'advanced' as const } }]) {
      expect(canDirectEncode({ ...input, ...patch })).toBe(false);
    }
  });
  it('uses one source timeline and preserves selected track ordinals and metadata', () => {
    const args = directEncodeArgs('input.mkv', 'out.mkv', { hasAudio: true, hasSubtitles: true, dar: null, duration: 1, startTime: 0, audioStreams: 3, subtitleStreams: 2 },
      { videoArgs: ['-c:v', 'libsvtav1', '-map_metadata', '1'], audioTracks: [1], subtitleTracks: [] });
    expect(args.filter(a => a === '-i')).toHaveLength(1);
    expect(args).toContain('0:a:1?'); expect(args).not.toContain('0:s?');
    expect(args[args.indexOf('-map_metadata') + 1]).toBe('0');
    expect(args).not.toContain('pipe:0');
  });
});
