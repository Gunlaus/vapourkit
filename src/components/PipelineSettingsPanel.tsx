import { RtxRuntimePanel } from './RtxRuntimePanel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PIPELINE_SETTINGS, pipelineSettingsSchema, type PipelineSettings } from '../../electron/pipelineSettings';

export function PipelineSettingsPanel() {
  const [settings, setSettings] = useState(DEFAULT_PIPELINE_SETTINGS);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const active = useRef(true), dirty = useRef(false);
  const latest = useRef(settings);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writes = useRef(Promise.resolve());
  const persist = useCallback((value: PipelineSettings) => {
    writes.current = writes.current.catch(() => {}).then(() => window.electronAPI.setPipelineSettings(value)).then(() => {
      if (JSON.stringify(latest.current) === JSON.stringify(value)) {
        dirty.current = false;
        if (active.current) setMessage('Saved. Changes apply to the next render or preview session.');
      }
    }).catch(error => { if (active.current) setMessage(String(error)); });
  }, []);
  useEffect(() => {
    active.current = true;
    window.electronAPI.getPipelineSettings().then(value => {
      if (active.current) { latest.current = value; setSettings(value); setReady(true); }
    }).catch(error => { if (active.current) setMessage(String(error)); });
    return () => {
      active.current = false;
      if (timer.current) clearTimeout(timer.current);
      const parsed = pipelineSettingsSchema.safeParse(latest.current);
      if (dirty.current && parsed.success) persist(parsed.data);
    };
  }, [persist]);
  useEffect(() => {
    if (!ready || !dirty.current) return;
    const parsed = pipelineSettingsSchema.safeParse(settings);
    if (!parsed.success) { setMessage('Enter a valid value to save this change.'); return; }
    timer.current = setTimeout(() => { timer.current = null; persist(parsed.data); }, 250);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [settings, ready, persist]);
  const update = (change: Partial<PipelineSettings>) => {
    const next = { ...latest.current, ...change };
    latest.current = next; dirty.current = true; setSettings(next); setMessage('Saving…');
  };
  return <section className="p-4 border-b border-ink-800 text-xs space-y-3" aria-label="Processing performance">
    <strong>Processing performance</strong>
    <fieldset disabled={!ready} className="space-y-3">
      <RtxRuntimePanel />
      <label className="block">Preview height <select aria-label="Encoding preview height" className="ml-2 bg-ink-900" value={settings.previewHeight} onChange={e => update({ previewHeight: Number(e.target.value) })}>{[180,360,480,720,1080].map(n => <option key={n} value={n}>{n} pixels</option>)}</select></label>
      <label className="block">Preview frames per second <input aria-label="Encoding preview frames per second" type="number" className="ml-2 w-16 bg-ink-900" min="0.1" max="5" step="0.1" value={settings.previewFps} onChange={e => update({ previewFps: Number(e.target.value) })} /></label>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.trtCudaGraphs} onChange={e => update({ trtCudaGraphs: e.target.checked })} />VapourSynth AI model CUDA Graphs</label>
      <p>Reduces GPU launch overhead without changing model precision. Falls back if graph setup fails.</p>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.optimizeRgb} onChange={e => update({ optimizeRgb: e.target.checked })} />Keep compatible image-model stages in RGB</label>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.directEncode} onChange={e => update({ directEncode: e.target.checked })} />Direct encoding when no frame processing is needed</label>
      <details>
        <summary className="cursor-pointer">Experimental GPU optimization</summary>
        <div className="space-y-3 mt-3">
          <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.fusedModels} onChange={e => update({ fusedModels: e.target.checked })} />Combine compatible FP32 image models (TensorRT-RTX)</label>
          <p>Creates a separate engine after an ONNX parity check. Unsupported chains use separate models; compare exported output before adopting it.</p>
          <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.tuneStreams} onChange={e => update({ tuneStreams: e.target.checked })} />Benchmark and cache inference stream selection</label>
          <p>First use runs a short inference benchmark within your stream limit. Compare full render speed; short samples cannot predict every workflow.</p>
          <label className="block">HDRTVNet++ compute<select aria-label="HDRTVNet compute" className="ml-2 bg-ink-900" value={settings.hdrCompute} onChange={e => update({ hdrCompute: e.target.value as PipelineSettings['hdrCompute'] })}>
            <option value="reference">Reference FP32 (no TF32)</option><option value="tf32">FP32 with TF32 allowed</option><option value="fp16">Mixed FP16 (quality comparison required)</option>
          </select></label>
          <label className="block">HDR inference streams<input aria-label="HDR inference streams" className="ml-2 w-16 bg-ink-900" type="number" min="1" max="4" value={settings.hdrStreams} onChange={e => update({ hdrStreams: Number(e.target.value) })} /></label>
        </div>
      </details>
      <details>
        <summary className="cursor-pointer">Advanced VapourSynth scheduling</summary>
        <div className="space-y-3 mt-3">
          <label className="block">Frames in flight <input aria-label="Frames in flight" type="number" className="ml-2 w-20 bg-ink-900" min="0" max="32" value={settings.frameRequests} onChange={e => update({ frameRequests: Number(e.target.value) })} /></label>
          <label className="block">CPU worker threads <input aria-label="CPU worker threads" type="number" className="ml-2 w-20 bg-ink-900" min="0" max="128" value={settings.cpuThreads} onChange={e => update({ cpuThreads: Number(e.target.value) })} /></label>
          <label className="block">Frame cache limit (MiB) <input aria-label="Frame cache limit" type="number" className="ml-2 w-20 bg-ink-900" min="0" max="65536" value={settings.cacheMiB} onChange={e => update({ cacheMiB: Number(e.target.value) })} /></label>
          <p>0 uses the runtime defaults.</p>
        </div>
      </details>
    </fieldset>
    {message && <p role="status">{message}</p>}
  </section>;
}
