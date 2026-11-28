import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { EncodingSettings, VideoInfo } from '../electron.d';
import { Section, SectionButton } from './Section';
import { MediaTracksDialog } from './MediaTracksDialog';

export function MediaTracksPanel({ video, encoding, onChange, disabled, outputFormat }: {
  video: VideoInfo | null; encoding: EncodingSettings; onChange: (encoding: EncodingSettings) => void;
  disabled: boolean; outputFormat: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [video?.path, disabled]);
  if (!video) return null;
  const summary = video.tracks === undefined ? 'Unavailable' : (['audio', 'subtitle'] as const).map(type => {
    const tracks = video.tracks!.filter(track => track.type === type);
    const selected = encoding[type === 'audio' ? 'audioTracks' : 'subtitleTracks'];
    const removed = type === 'audio' && encoding.mode === 'simple' && encoding.simple.audioCodec === 'none';
    const kept = removed ? 0 : tracks.filter(track => selected === undefined || selected.includes(track.ordinal)).length;
    return `${type === 'audio' ? 'Audio' : 'Subs'} ${kept}/${tracks.length}`;
  }).join(' · ');
  return <>
    <Section title="Audio & subtitles" meta={summary} actions={
      <SectionButton title="Select audio and subtitle tracks" disabled={disabled} onClick={() => setOpen(true)}>Select</SectionButton>
    } />
    {open && !disabled && createPortal(<MediaTracksDialog video={video} encoding={encoding} onChange={onChange}
      disabled={disabled} outputFormat={outputFormat} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
