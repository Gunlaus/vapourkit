import sys
from pathlib import Path
import tempfile
import unittest
import numpy as np
import onnx
from onnx import helper as h, TensorProto as T
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'include'))
import vk_fused_models as fused


def fixture(file, bias, channels=3):
    graph = h.make_graph([h.make_node('Add', ['input', 'bias'], ['output'])], 'fixture',
        [h.make_tensor_value_info('input', T.FLOAT, [1, channels, 'H', 'W'])],
        [h.make_tensor_value_info('output', T.FLOAT, [1, channels, 'H', 'W'])],
        [onnx.numpy_helper.from_array(np.array(bias, np.float32), 'bias')])
    model = h.make_model(graph, opset_imports=[h.make_opsetid('', 17)]); model.ir_version = 9
    onnx.save(model, file)


class FusionTests(unittest.TestCase):
    def test_composition_preserves_clamp_and_is_content_addressed(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d)/'a.onnx', Path(d)/'b.onnx'
            fixture(a, .7); fixture(b, -.2)
            out = fused.compose([str(a), str(b)], d)
            self.assertTrue(out.with_suffix('.parity.json').is_file())
            import onnxruntime as ort
            session = ort.InferenceSession(str(out), providers=['CPUExecutionProvider'])
            value = session.run(None, {session.get_inputs()[0].name: np.ones((1,3,128,128), np.float32)})[0]
            np.testing.assert_allclose(value, .8, atol=1e-6)
            self.assertEqual(fused.compose([str(a), str(b)], d), out)
            fixture(b, -.3)
            self.assertNotEqual(fused.compose([str(a), str(b)], d), out)

    def test_bundled_hdr_composes_after_an_image_graph(self):
        with tempfile.TemporaryDirectory() as d:
            image = Path(d)/'image.onnx'
            fixture(image, .02)
            hdr = Path(__file__).resolve().parents[2] / 'include/hdrtvnet/AGCM_LE.onnx'
            out = fused.compose([str(image), str(hdr)], d)
            report = __import__('json').loads(out.with_suffix('.parity.json').read_text())
            self.assertLess(max(report['maxErrors']), 2e-4)

    def test_rejects_temporal_channels(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d)/'a.onnx', Path(d)/'b.onnx'
            fixture(a, .1, 9); fixture(b, .1)
            with self.assertRaises((ValueError, RuntimeError)): fused.compose([str(a), str(b)], d)

if __name__ == '__main__': unittest.main()
