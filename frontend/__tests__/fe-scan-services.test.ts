import { Platform } from 'react-native';

import { addExerciseToWorkout } from '@/screens/equipment-scanner/add-to-workout';
import { api } from '@/services/api/client';
import { createEquipmentScan } from '@/services/equipment-scanner';
import { addSessionExercise, listSessions, startSession } from '@/services/workout';

import {
  apiError,
  EMPTY_PAGE,
  FILE_JPG,
  networkError,
  SCAN_OK,
  SE,
  SESSION_IP,
  SESSION_NEW,
} from '../test-utils/fe-scan-fixtures';

jest.mock('@/services/workout');

const mockListSessions = jest.mocked(listSessions);
const mockStartSession = jest.mocked(startSession);
const mockAddSessionExercise = jest.mocked(addSessionExercise);

const IN_PROGRESS_PAGE = { data: [SESSION_IP], pagination: { next_cursor: null, has_more: false } };

describe('createEquipmentScan (spec fe-equipment-scanner §2.3, §6 ý 8)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('FESCAN-03 gửi một part image dạng multipart, timeout 60 giây và trả thẳng res.data', async () => {
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const postSpy = jest.spyOn(api, 'post').mockResolvedValue({ data: SCAN_OK });

    const result = await createEquipmentScan(FILE_JPG);

    expect(appendSpy).toHaveBeenCalledTimes(1);
    expect(appendSpy).toHaveBeenCalledWith('image', FILE_JPG);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy.mock.calls[0]).toStrictEqual([
      '/ai/equipment-scans',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
    ]);
    expect(result).toEqual(SCAN_OK);
  });

  it('trên Web đọc uri thành Blob thật và không ép cứng Content-Type multipart', async () => {
    const originalOs = Platform.OS;
    const originalFetch = global.fetch;
    const fakeBlob = new Blob(['fake-jpeg'], { type: 'image/jpeg' });
    const fetchMock = jest.fn().mockResolvedValue({ blob: jest.fn().mockResolvedValue(fakeBlob) });
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    global.fetch = fetchMock as unknown as typeof fetch;
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const postSpy = jest.spyOn(api, 'post').mockResolvedValue({ data: SCAN_OK });

    try {
      const result = await createEquipmentScan(FILE_JPG);

      expect(fetchMock).toHaveBeenCalledWith(FILE_JPG.uri);
      expect(appendSpy).toHaveBeenCalledWith('image', fakeBlob, FILE_JPG.name);
      expect(postSpy).toHaveBeenCalledWith('/ai/equipment-scans', expect.any(FormData), { timeout: 60000 });
      expect(result).toEqual(SCAN_OK);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
      global.fetch = originalFetch;
    }
  });

  it('trên Web tự gán MIME theo file.type khi Blob rỗng type hoặc mang application/octet-stream', async () => {
    const originalOs = Platform.OS;
    const originalFetch = global.fetch;
    const rawBlob = new Blob(['fake-jpeg'], { type: 'application/octet-stream' });
    const fetchMock = jest.fn().mockResolvedValue({ blob: jest.fn().mockResolvedValue(rawBlob) });
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    global.fetch = fetchMock as unknown as typeof fetch;
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    jest.spyOn(api, 'post').mockResolvedValue({ data: SCAN_OK });

    try {
      await createEquipmentScan(FILE_JPG);

      const appended = appendSpy.mock.calls[0]?.[1] as Blob;
      expect(appended).toBeInstanceOf(Blob);
      expect(appended.type).toBe('image/jpeg');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
      global.fetch = originalFetch;
    }
  });
});

describe('addExerciseToWorkout (spec fe-equipment-scanner §2.3 "Điều phối thêm bài", §6 ý 11)', () => {
  beforeEach(() => jest.resetAllMocks());

  it('FESCAN-04 (a) có buổi đang dở: thêm bài vào buổi đó, không tạo buổi mới', async () => {
    mockListSessions.mockResolvedValue(IN_PROGRESS_PAGE);
    mockAddSessionExercise.mockResolvedValue(SE);

    const result = await addExerciseToWorkout(12);

    expect(mockListSessions).toHaveBeenCalledTimes(1);
    expect(mockListSessions).toHaveBeenCalledWith({ status: 'in_progress', limit: 1 });
    expect(mockStartSession).not.toHaveBeenCalled();
    expect(mockAddSessionExercise).toHaveBeenCalledTimes(1);
    expect(mockAddSessionExercise).toHaveBeenCalledWith('ws-1', { exercise_id: 12, added_via: 'equipment_scan' });
    expect(result).toEqual({ sessionId: 'ws-1', isNewSession: false });
  });

  it('FESCAN-04 (b) chưa có buổi: tạo "Buổi tập hôm nay" sau khi liệt kê, rồi thêm bài vào buổi mới', async () => {
    mockListSessions.mockResolvedValue(EMPTY_PAGE);
    mockStartSession.mockResolvedValue(SESSION_NEW);
    mockAddSessionExercise.mockResolvedValue(SE);

    const result = await addExerciseToWorkout(12);

    expect(mockStartSession).toHaveBeenCalledTimes(1);
    expect(mockStartSession).toHaveBeenCalledWith({ name: 'Buổi tập hôm nay' });
    const [listOrder] = mockListSessions.mock.invocationCallOrder;
    const [startOrder] = mockStartSession.mock.invocationCallOrder;
    const [addOrder] = mockAddSessionExercise.mock.invocationCallOrder;
    expect(startOrder).toBeGreaterThan(listOrder ?? Infinity);
    expect(addOrder).toBeGreaterThan(startOrder ?? Infinity);
    expect(mockAddSessionExercise).toHaveBeenCalledTimes(1);
    expect(mockAddSessionExercise).toHaveBeenCalledWith('ws-new', { exercise_id: 12, added_via: 'equipment_scan' });
    expect(result).toEqual({ sessionId: 'ws-new', isNewSession: true });
  });

  it('FESCAN-04 (c) addSessionExercise lỗi thì reject đúng lỗi đó', async () => {
    const error = apiError(409, 'session_not_in_progress');
    mockListSessions.mockResolvedValue(IN_PROGRESS_PAGE);
    mockAddSessionExercise.mockRejectedValue(error);

    await expect(addExerciseToWorkout(12)).rejects.toBe(error);
    expect(mockStartSession).not.toHaveBeenCalled();
  });

  it('FESCAN-04 (d) listSessions lỗi mạng thì reject, không chạy bước sau', async () => {
    const error = networkError();
    mockListSessions.mockRejectedValue(error);

    await expect(addExerciseToWorkout(12)).rejects.toBe(error);
    expect(mockStartSession).not.toHaveBeenCalled();
    expect(mockAddSessionExercise).not.toHaveBeenCalled();
  });

  it('FESCAN-04 (e) startSession lỗi session_already_in_progress thì reject, không thêm bài', async () => {
    const error = apiError(409, 'session_already_in_progress');
    mockListSessions.mockResolvedValue(EMPTY_PAGE);
    mockStartSession.mockRejectedValue(error);

    await expect(addExerciseToWorkout(12)).rejects.toBe(error);
    expect(mockAddSessionExercise).not.toHaveBeenCalled();
  });
});
