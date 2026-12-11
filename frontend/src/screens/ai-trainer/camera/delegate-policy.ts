/**
 * Chính sách thuần chọn delegate GPU/CPU kèm tự lùi CPU (spec fe-pose-engine-v3 §2.5).
 * Không phụ thuộc React hay SecureStore để dễ kiểm thử đơn vị và giữ chuyển trạng thái tất định.
 */
import type { EngineProfile } from '../engine-profile';

import type { PoseDelegateKind } from './pose-camera-config';

/** Key lưu trong SecureStore cho lựa chọn delegate (spec §2.5). */
export const POSE_DELEGATE_STORE_KEY = 'pose_delegate_v1';

/**
 * Thời gian chờ kết quả đầu tiên trên GPU trước khi tự lùi về CPU (ms).
 * Nhỏ hơn `NO_FRAME_TIMEOUT_MS` (5000 ms) để kịp remount sang CPU trước khi màn báo mất khung.
 */
export const GPU_PROBE_TIMEOUT_MS = 4000;

export type StoredDelegate = 'gpu' | 'cpu' | 'gpu_pending';

export type DelegateState = {
  delegate: PoseDelegateKind;
  isProbing: boolean;
  canPersist: boolean;
  remounts: number;
  cameraKey: number;
};

export type BootDelegateEvent = {
  type: 'boot';
  stored: unknown;
  profile: EngineProfile;
  override: PoseDelegateKind | null;
};

export type DelegateEvent =
  | BootDelegateEvent
  | { type: 'first_result' }
  | { type: 'error' }
  | { type: 'probe_timeout' };

export type DelegateDecision = {
  state: DelegateState;
  write: StoredDelegate | null;
  remount: boolean;
  escalate: boolean;
};

const FALLBACK_STATE: DelegateState = {
  delegate: 'cpu',
  isProbing: false,
  canPersist: false,
  remounts: 0,
  cameraKey: 0,
};

/** Chỉ chấp nhận đúng 3 chuỗi hợp lệ trong SecureStore; giá trị lạ coi như chưa lưu (`null`). */
export function parseStoredDelegate(raw: unknown): StoredDelegate | null {
  if (raw === 'gpu' || raw === 'cpu' || raw === 'gpu_pending') return raw;
  return null;
}

function decisionOf(
  state: DelegateState,
  write: StoredDelegate | null = null,
  remount = false,
  escalate = false,
): DelegateDecision {
  return { state, write, remount, escalate };
}

function bootDecision(event: BootDelegateEvent): DelegateDecision {
  if (event.profile === 'legacy') {
    return decisionOf({ delegate: 'cpu', isProbing: false, canPersist: false, remounts: 0, cameraKey: 0 });
  }
  if (event.override !== null) {
    return decisionOf({
      delegate: event.override,
      isProbing: event.override === 'gpu',
      canPersist: false,
      remounts: 0,
      cameraKey: 0,
    });
  }
  const parsed = parseStoredDelegate(event.stored);
  if (parsed === null) {
    return decisionOf({ delegate: 'gpu', isProbing: true, canPersist: true, remounts: 0, cameraKey: 0 }, 'gpu_pending');
  }
  if (parsed === 'gpu_pending') {
    return decisionOf({ delegate: 'cpu', isProbing: false, canPersist: true, remounts: 0, cameraKey: 0 }, 'cpu');
  }
  if (parsed === 'cpu') {
    return decisionOf({ delegate: 'cpu', isProbing: false, canPersist: true, remounts: 0, cameraKey: 0 });
  }
  return decisionOf({ delegate: 'gpu', isProbing: true, canPersist: true, remounts: 0, cameraKey: 0 });
}

function fallbackToCpu(state: DelegateState): DelegateDecision {
  const next: DelegateState = {
    ...state,
    delegate: 'cpu',
    isProbing: false,
    remounts: state.remounts + 1,
    cameraKey: state.cameraKey + 1,
  };
  return decisionOf(next, state.canPersist ? 'cpu' : null, true, false);
}

function firstResultDecision(state: DelegateState): DelegateDecision {
  if (!state.isProbing) return decisionOf(state);
  return decisionOf({ ...state, isProbing: false }, state.canPersist ? 'gpu' : null);
}

function timeoutDecision(state: DelegateState): DelegateDecision {
  if (!state.isProbing) return decisionOf(state);
  if (state.delegate === 'gpu' && state.remounts < 1) return fallbackToCpu(state);
  return decisionOf({ ...state, isProbing: false });
}

function errorDecision(state: DelegateState): DelegateDecision {
  if (state.delegate === 'gpu' && state.remounts < 1) return fallbackToCpu(state);
  return decisionOf(state, null, false, true);
}

/** Reducer thuần quyết định delegate, thao tác ghi SecureStore, remount camera hay báo lỗi. */
export function nextDelegateDecision(state: DelegateState | null, event: DelegateEvent): DelegateDecision {
  if (event.type === 'boot') return bootDecision(event);
  if (state === null) return decisionOf(FALLBACK_STATE, null, false, event.type === 'error');
  if (event.type === 'first_result') return firstResultDecision(state);
  if (event.type === 'probe_timeout') return timeoutDecision(state);
  return errorDecision(state);
}
