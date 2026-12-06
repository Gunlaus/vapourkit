import sys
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

    def test_one_stream_limit_is_respected(self):
        calls = []
        result = tuning.select([Node()], 'unused', 1, lambda count: calls.append(count) or Node())
        self.assertEqual(calls, [1]); self.assertFalse(tuning._BUSY)

if __name__ == '__main__': unittest.main()
