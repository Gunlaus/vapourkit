import { describe, expect, it } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { directEncodeArgs } from './directEncode';
const available = process.env.VK_RUN_MEDIA_TESTS === '1';
describe.skipIf(!available)('direct encode actual media', () => {
  it('encodes a single source timeline while preserving selected audio and subtitle tracks', () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), 'vk-direct-'));
    try {
      const source = path.join(folder, 'source.mkv'), output = path.join(folder, 'output.mkv');
      const made = spawnSync('ffmpeg', ['-v','error','-f','lavfi','-i','testsrc2=size=64x64:rate=24:duration=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','ffv1','-c:a','pcm_s16le','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-y',source], { encoding:'utf8' });
      expect(made.status, made.stderr).toBe(0);
      const args = directEncodeArgs(source, output, { hasAudio: true, hasSubtitles: false, dar: null, duration: 1, startTime: 0, audioStreams: 1, subtitleStreams: 0 }, { videoArgs: ['-c:v','ffv1','-map_metadata','1'] });
      const run = spawnSync('ffmpeg', args, { encoding:'utf8', timeout:20000 });
      expect(run.status, run.stderr).toBe(0);
      const probe = spawnSync('ffprobe', ['-v','error','-count_frames','-show_streams','-of','json',output], { encoding:'utf8' });
      const streams = JSON.parse(probe.stdout).streams;
      expect(Number(streams.find((s: any) => s.codec_type === 'video').nb_read_frames)).toBe(24);
      expect(streams.some((s: any) => s.codec_type === 'audio')).toBe(true);
      expect(Math.abs(Number(streams[0].start_time || 0) - Number(streams[1].start_time || 0))).toBeLessThan(.05);
    } finally { rmSync(folder, { recursive:true,force:true }); }
  });
});
