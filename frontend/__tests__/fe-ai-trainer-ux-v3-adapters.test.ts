/**
 * Unit test cho các adapter native (expo-speech, expo-keep-awake) và hook lưu trạng thái tắt tiếng
 * (spec fe-ai-trainer-ux-v3 §2.2, chuẩn bị cho AIUX-04, AIUX-05).
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import type { KeepAwakeAdapter } from '@/screens/ai-trainer/feedback/keep-awake';
import type { SpeechAdapter } from '@/screens/ai-trainer/feedback/speech';
import { AI_TRAINER_MUTED_KEY, useMutePreference } from '@/screens/ai-trainer/feedback/useMutePreference';

type SpeechModuleExports = {
  SPEECH_LANGUAGE: string;
  createSpeechAdapter: () => SpeechAdapter;
};

type KeepAwakeModuleExports = {
  TRAINER_KEEP_AWAKE_TAG: string;
  createKeepAwakeAdapter: () => KeepAwakeAdapter;
};

function createSpeechWithMock(factory: () => unknown): {
  SPEECH_LANGUAGE: string;
  adapter: SpeechAdapter;
} {
  let result!: { SPEECH_LANGUAGE: string; adapter: SpeechAdapter };
  jest.isolateModules(() => {
    jest.doMock('expo-speech', factory);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lại module trong jest.isolateModules để test nhánh require native.
    const mod = require('@/screens/ai-trainer/feedback/speech') as SpeechModuleExports;
    result = { SPEECH_LANGUAGE: mod.SPEECH_LANGUAGE, adapter: mod.createSpeechAdapter() };
  });
  return result;
}

function createKeepAwakeWithMock(factory: () => unknown): {
  TRAINER_KEEP_AWAKE_TAG: string;
  adapter: KeepAwakeAdapter;
} {
  let result!: { TRAINER_KEEP_AWAKE_TAG: string; adapter: KeepAwakeAdapter };
  jest.isolateModules(() => {
    jest.doMock('expo-keep-awake', factory);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lại module trong jest.isolateModules để test nhánh require native.
    const mod = require('@/screens/ai-trainer/feedback/keep-awake') as KeepAwakeModuleExports;
    result = { TRAINER_KEEP_AWAKE_TAG: mod.TRAINER_KEEP_AWAKE_TAG, adapter: mod.createKeepAwakeAdapter() };
  });
  return result;
}

describe('createSpeechAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('gọi speak với language vi-VN cả khi không có và có callback', () => {
    const speak = jest.fn();
    const stop = jest.fn(() => Promise.resolve());
    const { SPEECH_LANGUAGE, adapter } = createSpeechWithMock(() => ({ speak, stop }));

    expect(SPEECH_LANGUAGE).toBe('vi-VN');
    expect(adapter.isAvailable).toBe(true);

    adapter.speak('Giữ lưng thẳng');
    expect(speak).toHaveBeenNthCalledWith(1, 'Giữ lưng thẳng', { language: 'vi-VN' });

    const onDone = jest.fn();
    const onStopped = jest.fn();
    const onError = jest.fn();
    adapter.speak('Hạ thấp hơn', { onDone, onStopped, onError });
    expect(speak).toHaveBeenNthCalledWith(2, 'Hạ thấp hơn', {
      language: 'vi-VN',
      onDone,
      onStopped,
      onError,
    });
  });

  it('speak và stop nuốt lỗi đồng bộ lẫn Promise reject mà không throw', async () => {
    const speak = jest.fn(() => {
      throw new Error('speak failed');
    });
    const stop = jest.fn(() => Promise.reject(new Error('stop rejected')));
    const { adapter } = createSpeechWithMock(() => ({ speak, stop }));

    expect(() => adapter.speak('Bắt đầu')).not.toThrow();
    expect(() => adapter.stop()).not.toThrow();
    await Promise.resolve();
    expect(stop).toHaveBeenCalledTimes(1);

    const syncThrowStop = jest.fn(() => {
      throw new Error('stop sync error');
    });
    const { adapter: syncAdapter } = createSpeechWithMock(() => ({
      speak: jest.fn(),
      stop: syncThrowStop,
    }));
    expect(() => syncAdapter.stop()).not.toThrow();
    expect(syncThrowStop).toHaveBeenCalledTimes(1);
  });

  it('hasVietnameseVoice kiểm tra đúng vi-VN, vi_VN, en-US, mảng rỗng, không phải mảng và lỗi reject', async () => {
    const getAvailableVoicesAsync = jest.fn<Promise<unknown>, []>();
    const { adapter } = createSpeechWithMock(() => ({
      speak: jest.fn(),
      stop: jest.fn(),
      getAvailableVoicesAsync,
    }));

    getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'en-US' }, { language: 'vi-VN' }]);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(true);

    getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'vi_VN' }]);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(true);

    getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'vi' }]);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(true);

    getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'en-US' }, { language: 'vietnamese-fake' }]);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(false);

    getAvailableVoicesAsync.mockResolvedValueOnce([]);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(false);

    getAvailableVoicesAsync.mockResolvedValueOnce(undefined);
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(true);

    getAvailableVoicesAsync.mockRejectedValueOnce(new Error('voices failed'));
    await expect(adapter.hasVietnameseVoice()).resolves.toBe(false);

    const { adapter: minimalAdapter } = createSpeechWithMock(() => ({
      speak: jest.fn(),
      stop: jest.fn(),
    }));
    await expect(minimalAdapter.hasVietnameseVoice()).resolves.toBe(true);
  });

  it('trả bản no-op với isAvailable false khi require expo-speech ném lỗi hoặc thiếu hàm', async () => {
    const { adapter: unavailable } = createSpeechWithMock(() => {
      throw new Error('native module missing');
    });
    expect(unavailable.isAvailable).toBe(false);
    expect(() => unavailable.speak('Xin chào')).not.toThrow();
    expect(() => unavailable.stop()).not.toThrow();
    await expect(unavailable.hasVietnameseVoice()).resolves.toBe(false);

    const { adapter: incomplete } = createSpeechWithMock(() => ({
      speak: jest.fn(),
    }));
    expect(incomplete.isAvailable).toBe(false);
    await expect(incomplete.hasVietnameseVoice()).resolves.toBe(false);
  });
});

describe('createKeepAwakeAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('gọi activateKeepAwakeAsync và deactivateKeepAwake với tag mặc định ai-trainer và tag tuỳ chọn', async () => {
    const activateKeepAwakeAsync = jest.fn(() => Promise.resolve());
    const deactivateKeepAwake = jest.fn(() => Promise.resolve());
    const { TRAINER_KEEP_AWAKE_TAG, adapter } = createKeepAwakeWithMock(() => ({
      activateKeepAwakeAsync,
      deactivateKeepAwake,
    }));

    expect(TRAINER_KEEP_AWAKE_TAG).toBe('ai-trainer');
    expect(adapter.isAvailable).toBe(true);

    await adapter.activate();
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith('ai-trainer');

    await adapter.deactivate();
    expect(deactivateKeepAwake).toHaveBeenCalledWith('ai-trainer');

    await adapter.activate('custom-tag');
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith('custom-tag');

    await adapter.deactivate('custom-tag');
    expect(deactivateKeepAwake).toHaveBeenCalledWith('custom-tag');
  });

  it('fallback sang activateKeepAwake khi không có activateKeepAwakeAsync và nuốt lỗi an toàn', async () => {
    const activateKeepAwake = jest.fn(() => Promise.reject(new Error('activate fail')));
    const deactivateKeepAwake = jest.fn(() => {
      throw new Error('deactivate sync fail');
    });
    const { adapter } = createKeepAwakeWithMock(() => ({
      activateKeepAwake,
      deactivateKeepAwake,
    }));

    expect(adapter.isAvailable).toBe(true);
    await expect(adapter.activate()).resolves.toBeUndefined();
    expect(activateKeepAwake).toHaveBeenCalledWith('ai-trainer');
    await expect(adapter.deactivate()).resolves.toBeUndefined();
    expect(deactivateKeepAwake).toHaveBeenCalledWith('ai-trainer');
  });

  it('trả bản no-op với isAvailable false khi require expo-keep-awake ném lỗi hoặc thiếu hàm', async () => {
    const { adapter: unavailable } = createKeepAwakeWithMock(() => {
      throw new Error('missing keep-awake');
    });
    expect(unavailable.isAvailable).toBe(false);
    await expect(unavailable.activate()).resolves.toBeUndefined();
    await expect(unavailable.deactivate()).resolves.toBeUndefined();

    const { adapter: incomplete } = createKeepAwakeWithMock(() => ({
      activateKeepAwakeAsync: jest.fn(),
    }));
    expect(incomplete.isAvailable).toBe(false);
  });
});

describe('useMutePreference', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mặc định isMuted false, toggleMute đảo trạng thái và ghi vào key ai_trainer_muted_v1', async () => {
    expect(AI_TRAINER_MUTED_KEY).toBe('ai_trainer_muted_v1');
    const { result } = await renderHook(() => useMutePreference());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.isMuted).toBe(false);

    await act(async () => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(true);
    expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith('ai_trainer_muted_v1', 'true');

    await act(async () => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(false);
    expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith('ai_trainer_muted_v1', 'false');
  });

  it('remount khôi phục trạng thái true từ SecureStore và coi giá trị lạ là false', async () => {
    await SecureStore.setItemAsync(AI_TRAINER_MUTED_KEY, 'true');
    const first = await renderHook(() => useMutePreference());
    await waitFor(() => {
      expect(first.result.current.isLoaded).toBe(true);
    });
    expect(first.result.current.isMuted).toBe(true);
    await first.unmount();

    await SecureStore.setItemAsync(AI_TRAINER_MUTED_KEY, 'TRUE');
    const second = await renderHook(() => useMutePreference());
    await waitFor(() => {
      expect(second.result.current.isLoaded).toBe(true);
    });
    expect(second.result.current.isMuted).toBe(false);
  });

  it('SecureStore ném lỗi khi đọc và ghi vẫn không crash', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('read fail'));
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('write fail'));

    const { result } = await renderHook(() => useMutePreference());
    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.isMuted).toBe(false);

    await act(async () => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(true);
  });

  it('toggle trước khi getItemAsync resolve không bị giá trị cũ ghi đè và an toàn khi unmount sớm', async () => {
    let resolveLoad!: (value: string | null) => void;
    jest.mocked(SecureStore.getItemAsync).mockImplementationOnce(
      () =>
        new Promise<string | null>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const { result } = await renderHook(() => useMutePreference());
    expect(result.current.isLoaded).toBe(false);
    expect(result.current.isMuted).toBe(false);

    await act(async () => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(true);

    await act(async () => {
      resolveLoad('false');
      await Promise.resolve();
    });
    expect(result.current.isLoaded).toBe(true);
    expect(result.current.isMuted).toBe(true);

    let resolveLate!: (value: string | null) => void;
    jest.mocked(SecureStore.getItemAsync).mockImplementationOnce(
      () =>
        new Promise<string | null>((resolve) => {
          resolveLate = resolve;
        }),
    );
    const lateMount = await renderHook(() => useMutePreference());
    await lateMount.unmount();
    await act(async () => {
      resolveLate('true');
      await Promise.resolve();
    });
  });
});
