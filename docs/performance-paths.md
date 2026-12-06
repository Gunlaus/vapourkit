# Performance paths and comparison plan

This iteration adds selective execution planning to the existing pipeline. No
model files or existing engines are overwritten. GPU performance and exported
appearance must be compared on the target system; CPU CI is not an FPS claim.

## Ordinary paths

- **RGB boundaries** (Processing settings; on by default): adjacent image-model
  stages, or an image model immediately before HDRTVNet++, keep floating-point
  RGB. Conversion back to YUV remains at custom/VS/shader/temporal boundaries,
  named stage references, side chains, and dedicated-preview output boundaries.
  Nonstandard templates use their established path. Skipping intermediate YUV16
  quantization can change low-order output values; use the checkbox for A/B.
  This is not a promise of device-to-device tensor sharing between plugins.
- **Direct encoding** (on by default): no selected model, enabled filters, HDR,
  segments, benchmark, preview, metadata overrides, custom template or Advanced
  encoding. The source must be explicitly progressive, limited-range BT.709,
  have no rotation, and match the requested 4:2:0 8/10-bit processing format.
  FFmpeg reads one source directly and maps selected audio/subtitle ordinals
  from that same timeline. Unknown eligibility uses the existing VapourSynth
  path. This initial route uses FFmpeg's normal decoder, not a claimed CUDA
  zero-copy decoder. Stream-copy export is not added to the encoding UI.
- **Batch preparation**: successful NVENC capability checks have a five-minute,
  bounded session cache keyed by executable timestamp, encoder, format and
  selected CUDA environment. Failures are not cached. Source metadata for the
  next pending item is prefetched while the current job runs; no parallel GPU
  inference, indexing or engine construction is started by prefetch.
- **Settings writes**: pending changes to the same config field are coalesced;
  writes already in flight finish in order. Queue-start/explicit flush still
  waits for the newest values. Local workflow recovery storage is retained.

## Experimental GPU options (off by default)

### Combined models

TensorRT-RTX only; a main chain of two or three graphs, counting optional final
HDRTVNet++. All upscalers must be FP32 image models. The composer admits only
single-input/output, dynamic spatial, batch-one RGB NCHW graphs with matching
opsets and no declared spatial alignment requirement. It prefixes graph names,
keeps inter-model clamps, and compares composed execution to sequential ONNX
Runtime CPU execution at even and odd small shapes before atomic publication.
The HDR graph's existing nonlinear RGB709 -> RGB2020 PQ contract is retained;
Vapourkit applies the HDR finishing curve exactly once afterward.

Each composed model and TensorRT engine has a separate content/runtime cache.
Composition or engine-initialization rejection logs a reason and constructs the
ordinary chain. Errors during actual later frame processing remain errors.
Parity covers sampled raw model composition, not equivalence to the old YUV16
round trips, GPU tactic quality on every image, or temporal mastering stability.
Original models remain available for dedicated preview and comparison.

### Stream microbenchmark

Tests one and two streams only, within the supplied limit, after a warm frame.
Six subsequent frames are requested two at a time. Candidates with sampled
pixel disagreement are rejected. A ten-percent timing margin is required to
choose two streams. Results are cached per engine, runtime, dimensions and
stream ceiling. Precision is not changed. This is a short inference benchmark,
not automatic optimization of the whole encoder, CPU thread count or request
queue; verify full render time. It is skipped for clips shorter than eight
frames and one-stream limits. Failed candidates retain the ordinary path.

### HDR compute

Reference FP32/no-TF32 remains the default. TF32-allowed FP32 and mixed FP16
are explicit alternatives with distinct engine caches and existing build-time
validation. They can change output numerically. Compare dark gradients,
clipped highlights, skin, saturated animation and cuts before adopting them.
HDR streams remain one by default; the ceiling can be set from one to four.

## Tests to run on NVIDIA

1. Same long image-model chain with RGB boundaries off/on; compare warm total
   time, summary FPS and output appearance. Then repeat image model -> HDR.
2. No filters/HDR, preview disabled, tagged SDR with matching format: confirm
   `[direct]` in console, track selection, audio/subtitle sync and cancellation.
3. Enable combined models on a supported FP32 chain with TensorRT-RTX. First
   use builds a separate engine. Repeat for warm FPS; inspect `[vk-fusion]`
   messages to distinguish successful fusion from compatibility fallback.
4. Separately enable stream selection, then compare two warm full renders.
5. Separately compare HDR reference/TF32/FP16 at the same white, peak, look,
   source and encoder. Do not change several settings in one comparison.

## Follow-on work

The persistent encode worker with retained GPU contexts, CUDA-resident direct
encoding, arbitrary mixed/temporal graph fusion, automatic CPU/request tuning,
and a stream-copy export workflow are not implemented by this first stage.
They need their own lifecycle and compatibility work; none is implied by the
new startup caches or stream benchmark.
