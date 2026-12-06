"""Opt-in composition of full-frame FP32 image models, with CPU parity gate."""
import hashlib
import json
from pathlib import Path
import sys
import numpy as np
import onnx
import onnxruntime as ort
import vk_model_runtime as common

ABI = 1


def compose(sources, cache):
    if not 2 <= len(sources) <= 3:
        raise ValueError('Fusion supports two or three compatible image graphs.')
    contracts = [common.graph_contract(source) for source in sources]
    for c in contracts:
        if len(c['inputs']) != 1 or len(c['outputs']) != 1 or c['spatialMultiple'] != 1:
            raise ValueError('A dedicated multi-input/spatial adapter is required.')
        for b in (c['inputs'][0], c['outputs'][0]):
            shape = b['shape']
            if b['dtype'] != 1 or len(shape) != 4 or shape[:2] != [1, 3] or any(isinstance(n, int) and n > 0 for n in shape[2:]):
                raise ValueError('Fusion currently requires dynamic FP32 NCHW RGB image graphs.')
    key = hashlib.sha256(json.dumps(dict(abi=ABI, contracts=contracts), sort_keys=True).encode()).hexdigest()
    target = Path(cache) / key / 'model.onnx'
    report = target.with_suffix('.parity.json')
    target.parent.mkdir(parents=True, exist_ok=True)
    with common.engine_build_lock(str(target) + '.compose'):
        if target.is_file() and report.is_file():
            info = json.loads(report.read_text())
            if info.get('sha256') == common.cached_digest(target): return target
        target.parent.mkdir(parents=True, exist_ok=True)
        print('[vk-fusion] Checking composed graph against the separate ONNX models.', file=sys.stderr, flush=True)
        models = [onnx.load(source) for source in sources]
        ir_version = max(model.ir_version for model in models)
        for model in models: model.ir_version = ir_version
        versions = [{op.domain: op.version for op in m.opset_import} for m in models]
        if any(v != versions[0] for v in versions): raise ValueError('Model opsets differ; use the separate model path.')
        merged = onnx.compose.add_prefix(models[0], 'm0/')
        for index, model in enumerate(models[1:], 1):
            model = onnx.compose.add_prefix(model, f'm{index}/')
            name = merged.graph.output[0].name
            # Match the ordinary adapter's clamp between SDR AI stages.
            lower, upper, clipped = f'clamp{index}/lo', f'clamp{index}/hi', f'clamp{index}/out'
            merged.graph.initializer.extend([onnx.numpy_helper.from_array(np.array(0, np.float32), lower), onnx.numpy_helper.from_array(np.array(1, np.float32), upper)])
            merged.graph.node.append(onnx.helper.make_node('Clip', [name, lower, upper], [clipped]))
            merged.graph.output[0].name = clipped
            merged = onnx.compose.merge_models(merged, model, [(clipped, model.graph.input[0].name)])
        onnx.checker.check_model(merged)
        options = ort.SessionOptions(); options.intra_op_num_threads = 2; options.inter_op_num_threads = 1
        options.enable_cpu_mem_arena = False
        sessions = [ort.InferenceSession(m.SerializeToString(), sess_options=options, providers=['CPUExecutionProvider']) for m in models]
        combined = ort.InferenceSession(merged.SerializeToString(), sess_options=options, providers=['CPUExecutionProvider'])
        errors = []
        for height, width in ((128, 128), (129, 137)):
            data = np.random.default_rng(7).random((1, 3, height, width), dtype=np.float32)
            expected = data
            for index, session in enumerate(sessions):
                if expected.nbytes > 32 * 1024 * 1024: raise ValueError('Fused reference exceeds the bounded input budget.')
                if index: expected = np.clip(expected, 0, 1)
                expected = session.run(None, {session.get_inputs()[0].name: expected})[0]
            actual = combined.run(None, {combined.get_inputs()[0].name: data})[0]
            if not np.isfinite(actual).all() or not np.allclose(actual, expected, rtol=2e-4, atol=2e-4):
                raise RuntimeError('Composed graph failed separate-model numerical comparison.')
            errors.append(float(np.max(np.abs(actual - expected))))
        common.atomic_write_bytes(target, merged.SerializeToString())
        common.atomic_write_bytes(report, json.dumps(dict(abi=ABI, sha256=common.digest(target), maxErrors=errors, shapes=[[128,128],[129,137]], scope='synthetic CPU graph parity; GPU output requires testing')).encode())
        return target


def load_chain(clip, sources, cache, builder, python, with_hdr=False, streams=1, cuda_graph=True, compute='reference'):
    graph = compose(sources, cache)
    if with_hdr:
        import vk_hdr_ai
        result = vk_hdr_ai.load_model(clip, graph, str(graph.parent / 'engines'), 'tensorrt-rtx', builder, streams, cuda_graph, compute)
    else:
        import vk_rtx_runtime
        result = vk_rtx_runtime.load_model(clip, str(graph), streams, 'fp32', builder, python, str(graph.parent / 'engines'), cuda_graph)

    print(f'[vk-fusion] Selected {len(sources)}-stage composed graph, streams={streams}, HDR={with_hdr}.', file=sys.stderr, flush=True)
    return result
