import sys
import os
import shutil
import subprocess
from pathlib import Path
import tempfile
import types
import unittest
from concurrent.futures import Future
from unittest.mock import patch
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'include'))
import vk_stream_tuning as tuning
import vk_model_runtime as common

class Node:
    num_frames = 10
    width, height = 8, 8
    def __init__(self, value=.3): self.value = value
    def get_frame(self, n): return [np.full((8,8), self.value, np.float32)] * 3
    def get_frame_async(self, n):
        result = Future(); result.set_result(self.get_frame(n)); return result

class TuningTests(unittest.TestCase):
    def test_cache_reuse_and_parity_rejection(self):
        with tempfile.TemporaryDirectory() as d:
            counts = []
            def factory(count): counts.append(count); return Node(.3 if count == 1 else .5)
            metadata = dict(engineSha256='fixture', runtime={'gpu':'fixture'})
            with patch.object(common, 'engine_metadata', return_value=metadata):
                result = tuning.select([Node()], str(Path(d)/'model.engine'), 2, factory)
                self.assertEqual(result.value, .3)
                self.assertEqual(counts, [1,2,1])
                self.assertFalse(tuning._BUSY)
                counts.clear()
                tuning.select([Node()], str(Path(d)/'model.engine'), 2, factory)
                self.assertEqual(counts, [1])

    def test_isolated_builder_validation_does_not_import_render_tuning(self):
        with tempfile.TemporaryDirectory() as d:
            # Exactly the old broken builder layout: model runtime in data/,
            # tuning helper only available to the parent render elsewhere.
            shutil.copy(Path(common.__file__), Path(d)/'vk_model_runtime.py')
            code = """
import os, sys, types
sys.path.insert(0, sys.argv[1])
import vk_model_runtime as runtime
assert os.environ['VK_TUNE_STREAMS'] == '1'
plugin = types.SimpleNamespace(Model=lambda clips, **kwargs: 'frame-node')
sys.modules['vapoursynth'] = types.SimpleNamespace(core=types.SimpleNamespace(trt_rtx=plugin))
clip = types.SimpleNamespace(num_frames=3)
assert runtime.trt_model([clip], 'unused', 1, backend='tensorrt-rtx') == 'frame-node'
assert 'vk_stream_tuning' not in sys.modules

def validate(*args):
    assert os.environ['VK_TUNE_STREAMS'] == '0'
    # Even if future validation grows longer and requests more streams,
    # engine correctness checks cannot run render benchmarks.
    long_clip = types.SimpleNamespace(num_frames=10)
    return runtime.trt_model([long_clip], 'unused', 2, backend='tensorrt-rtx')
runtime._validate_engine = validate
assert runtime.validate_engine('unused', {}) == 'frame-node'
assert os.environ['VK_TUNE_STREAMS'] == '1'
assert 'vk_stream_tuning' not in sys.modules
"""
            env = dict(os.environ, VK_TUNE_STREAMS='1')
            result = subprocess.run([sys.executable, '-I', '-c', code, d], env=env, capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_validation_restores_tuning_on_failure_and_absence(self):
        for value in (None, '1'):
            with patch.dict(os.environ):
                if value is None: os.environ.pop('VK_TUNE_STREAMS', None)
                else: os.environ['VK_TUNE_STREAMS'] = value
                with patch.object(common, '_validate_engine', side_effect=RuntimeError('fixture failure')):
                    with self.assertRaisesRegex(RuntimeError, 'fixture failure'): common.validate_engine('unused', {})
                self.assertEqual(os.environ.get('VK_TUNE_STREAMS'), value)

    def test_one_stream_limit_is_respected(self):
        calls = []
        result = tuning.select([Node()], 'unused', 1, lambda count: calls.append(count) or Node())
        self.assertEqual(calls, [1]); self.assertFalse(tuning._BUSY)

if __name__ == '__main__': unittest.main()
