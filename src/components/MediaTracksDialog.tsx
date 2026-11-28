import { useEffect, useRef } from 'react';
import type { EncodingSettings, VideoInfo } from '../electron.d';
import { ModalShell } from './ModalShell';

export function MediaTracksDialog({ video, encoding, onChange, disabled, outputFormat, onClose }: {
  video: VideoInfo; encoding: EncodingSettings; onChange: (encoding: EncodingSettings) => void;
  disabled: boolean; outputFormat: string; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = panel.current;
    const controls = () => Array.from(root?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [href]') ?? []);
    controls()[0]?.focus();
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = controls();
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    root?.addEventListener('keydown', trapTab);
    return () => { root?.removeEventListener('keydown', trapTab); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <ModalShell ref={panel} title="Audio & subtitles" titleId="media-tracks-title" onClose={onClose}
    closeLabel="Close track selection" closeOnBackdrop className="w-full max-w-xl max-h-[80vh] flex flex-col"
    panelProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'media-tracks-title', 'aria-describedby': 'media-tracks-help' }}>
    <div className="min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
      <p id="media-tracks-help" className="text-ink-400">Checked tracks are kept.</p>
      <fieldset disabled={disabled} className="space-y-4 disabled:opacity-50">
        {video.tracks === undefined ? <p className="text-ink-400">Track information is unavailable. Reload the video after repairing FFmpeg in setup.</p> : (['audio', 'subtitle'] as const).map(type => {
          const tracks = video.tracks!.filter(track => track.type === type);
          const key = type === 'audio' ? 'audioTracks' : 'subtitleTracks';
          const selected = encoding[key];
          return <div key={type} className="space-y-2">
            <div className="flex items-center justify-between gap-3 border-b border-ink-800 pb-2">
              <h3 className="font-display font-semibold uppercase tracking-wide text-ink-300" title="Batch selections use each track's order within its type.">{type === 'audio' ? 'Audio tracks' : 'Subtitle tracks'} ({tracks.length})</h3>
              {tracks.length > 0 && <div className="flex gap-3">
                <button type="button" className="text-accent-400 hover:text-accent-300" onClick={() => onChange({ ...encoding, [key]: undefined })}>Keep all {type}</button>
                <button type="button" className="text-accent-400 hover:text-accent-300" onClick={() => onChange({ ...encoding, [key]: [] })}>Remove all {type}</button>
              </div>}
            </div>
            {type === 'audio' && encoding.mode === 'simple' && encoding.simple.audioCodec === 'none' && <p className="text-warn-400">Audio encoding is set to Remove all audio. Choose Copy or an audio codec in Encoding to keep selected audio tracks.</p>}
            {tracks.length === 0 && <p className="text-ink-500">No {type} tracks found.</p>}
            {tracks.map(track => <label key={track.index} className="flex gap-2.5 items-start rounded px-2 py-2 hover:bg-ink-850 cursor-pointer">
              <input className="accent-accent-500 mt-0.5 shrink-0" type="checkbox" checked={selected === undefined || selected.includes(track.ordinal)} onChange={e => {
                const current = selected ?? tracks.map(t => t.ordinal);
                const next = e.target.checked ? [...new Set([...current, track.ordinal])] : current.filter(n => n !== track.ordinal);
                onChange({ ...encoding, [key]: next });
              }} />
              <span className="min-w-0 break-words text-ink-200">{type === 'audio' ? 'Audio' : 'Subtitle'} {track.ordinal + 1}: {track.codec} {track.language ?? ''} {track.title ?? ''} {track.isDefault ? '(default)' : ''} {track.forced ? '(forced)' : ''}</span>
            </label>)}
          </div>;
        })}
        {outputFormat !== 'mkv' && (encoding.subtitleTracks === undefined || encoding.subtitleTracks.length > 0) && video.tracks?.some(t => t.type === 'subtitle') && <p className="text-warn-400">Some subtitle formats require MKV. Choose MKV to keep them, or remove subtitles for this output.</p>}
      </fieldset>
    </div>
    <div className="flex justify-end px-4 py-3 border-t border-ink-800">
      <button type="button" onClick={onClose} className="h-8 px-4 rounded bg-accent-500/15 border border-accent-500/40 text-accent-400 text-xs hover:bg-accent-500/25">Done</button>
    </div>
  </ModalShell>;
}
