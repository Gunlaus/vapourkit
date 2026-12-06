"""Opt-in, bounded stream microbenchmark. It never changes model precision."""
import gc
import hashlib
import json
from pathlib import Path
import sys
import time
import numpy as np

_BUSY = False


def select(clips, engine, requested, factory):
    global _BUSY
    import vk_model_runtime as common
    # Explicit stream limits are ceilings; keep conservative one-stream HDR as-is.
    if _BUSY: return factory(requested)
    if requested < 2 or clips[0].num_frames < 8:
        _BUSY = True
        try: return factory(requested)
        finally: _BUSY = False
    metadata = common.engine_metadata(engine)
    if not metadata:
        _BUSY = True
        try: return factory(requested)
        finally: _BUSY = False
    key = hashlib.sha256(json.dumps(dict(abi=1, engine=metadata['engineSha256'], runtime=metadata['runtime'],
        width=clips[0].width, height=clips[0].height, ceiling=requested), sort_keys=True).encode()).hexdigest()
    cache = Path(str(engine) + '.' + key[:20] + '.tuning.json')
    try:
        value = json.loads(cache.read_text())
        if value.get('key') == key and value.get('streams') in (1, 2):
            _BUSY = True
            try: return factory(value['streams'])
            finally: _BUSY = False
    except (OSError, ValueError): pass
    _BUSY = True
    scores = {}
    reference = None
    try:
        # No subprocess-wide precision or scheduling changes. Only two contexts
        # are tested, one at a time, and each is discarded before the next.
        for streams in (1, 2):
            node = None
            try:
                node = factory(streams)
                node.get_frame(0)  # exclude engine/JIT warmup from timing
                started = time.perf_counter()
                for first in (1, 3, 5):
                    pending = [node.get_frame_async(n) for n in range(first, first + 2)]
                    for future in pending:
                        frame = future.result(timeout=max(1, 60 - (time.perf_counter() - started)))
                        if first == 1 and future is pending[0]:
                            sample = np.stack([np.asarray(frame[p], dtype=np.float32) for p in range(3)])
                            if not np.isfinite(sample).all(): raise RuntimeError('Nonfinite tuning output.')
                            if reference is None: reference = sample.copy()
                            elif not np.allclose(sample, reference, rtol=2e-4, atol=2e-4): raise RuntimeError('Stream output parity failed.')
                scores[streams] = 6 / max(1e-6, time.perf_counter() - started)
            except Exception as error:
                print(f'[vk-tune] Stream candidate {streams} unavailable: {error}', file=sys.stderr, flush=True)
            finally:
                del node
                gc.collect()
        if not scores: return factory(requested)
        # Require a material margin; a tiny first-sample timing difference is noise.
        winner = 2 if scores.get(2, 0) > scores.get(1, 0) * 1.10 else 1
        print('[vk-tune] Inference stream microbenchmark: ' + json.dumps(dict(fps=scores, selected=winner)), file=sys.stderr, flush=True)
        common.atomic_write_bytes(cache, json.dumps(dict(key=key, streams=winner, fps=scores,
            scope='six-frame inference microbenchmark; end-to-end speed requires comparison')).encode())
        return factory(winner)
    finally:
        _BUSY = False
