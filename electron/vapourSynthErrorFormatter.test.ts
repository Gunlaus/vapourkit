import { describe, expect, it } from 'vitest';
import { formatVapourSynthValidationError } from './vapourSynthErrorFormatter';
import { describeCoreTooNew } from './vapoursynthCore';

describe('formatVapourSynthValidationError', () => {
  it('removes API3 plugin deprecation notices while preserving the actual error', () => {
    const output = [
      'Warning: Plugin C:\\plugins\\autocrop.dll is using API3 which is deprecated and will be removed shortly.',
      'Warning: Plugin C:\\plugins\\fgrain_cuda.dll is using API3 which is deprecated and will be removed shortly.',
      'Script evaluation failed:',
      'Python exception: ModuleNotFoundError: No module named \'vs_undistort\'',
    ].join('\r\n');

    const message = formatVapourSynthValidationError(output);
    expect(message).toContain('Plugins');
    expect(message).toContain('Partial reinstall');
    expect(message).toContain("Script evaluation failed:\nPython exception: ModuleNotFoundError: No module named 'vs_undistort'");
  });

  it('identifies missing application modules without recommending plugin reinstall', () => {
    const message = formatVapourSynthValidationError("ModuleNotFoundError: No module named 'vk_model_runtime'");
    expect(message).toContain('application-file or Python search-path problem');
    expect(message).not.toContain('Partial reinstall');
    expect(message).not.toContain('Open Plugins');
  });

  it('preserves other warnings that may help diagnose the failure', () => {
    const output = [
      'Warning: Plugin C:\\plugins\\autocrop.dll is using API3 which is deprecated and will be removed shortly.',
      'Warning: model file is missing',
      'Script evaluation failed',
    ].join('\n');

    expect(formatVapourSynthValidationError(output)).toBe(
      'Warning: model file is missing\nScript evaluation failed',
    );
  });

  it('uses a concise fallback when startup notices are the only output', () => {
    const output = 'Warning: Plugin C:\\plugins\\autocrop.dll is using API3 which is deprecated and will be removed shortly.';

    expect(formatVapourSynthValidationError(output)).toBe(
      'VapourSynth failed before producing output. Check the log for details.',
    );
  });

  it('explains a core past the pin instead of the misleading missing-namespace error', () => {
    const output = [
      'Warning: Plugin c:\\vk\\plugins\\EEDI2.dll uses API 3, which is no longer supported.',
      'Critical: Plugin c:\\vk\\plugins\\ort\\vsort.dll uses API 3, which is no longer supported.',
      'Script evaluation failed:',
      'Python exception: No attribute with the name ort exists. Did you mistype a plugin namespace or forget to install a plugin?',
    ].join('\r\n');

    expect(formatVapourSynthValidationError(output)).toBe(
      `${describeCoreTooNew()}\n\nScript evaluation failed:\n` +
      'Python exception: No attribute with the name ort exists. Did you mistype a plugin namespace or forget to install a plugin?',
    );
  });
});


it('prioritizes the script exception over an unrelated API4 plugin autoload failure', () => {
  const startup = 'Critical: Core only supports API R4.2 but the loaded plugin requires API R4.3; Name: Hysteresis filter.';
  const failure = 'Script evaluation failed:\nPython exception: The RTX builder did not publish a matching validated engine.';
  const result = formatVapourSynthValidationError(`${startup}\n[vk-build] progress 100\n${failure}`);
  expect(result.startsWith(failure)).toBe(true);
  expect(result).toContain(startup);
  expect(result).toContain('[vk-build] progress 100');
});


it.each(['vk_stream_tuning', 'vk_hdr_ai', 'vk_fused_models', 'vk_rtx_runtime'])('identifies %s as an application helper', module => {
  const message = formatVapourSynthValidationError(`ModuleNotFoundError: No module named '${module}'`);
  expect(message).toContain('application');
  expect(message).toContain('Plugin reinstall will not repair');
  expect(message).not.toContain('This filter needs the Python module');
});
