import { api } from '@/services/api/client';
import {
  getExercise,
  getMedia,
  listAlternatives,
  listEquipment,
  listMuscleGroups,
  searchExercises,
} from '@/services/exercise-wiki';

// Media GIF của dumbbell-row theo dữ liệu giả spec fe-exercise-wiki §5.
const G = '4ff3c43a-baa6-4929-ab9d-2d3b4bfebe5d';

type ServiceCase = {
  name: string;
  call: () => Promise<unknown>;
  expectedArgs: unknown[];
};

// Thứ tự theo bảng spec fe-exercise-wiki §2.3.
const SERVICE_CASES: ServiceCase[] = [
  {
    name: 'searchExercises',
    call: () => searchExercises({ limit: 20, q: 'lưng', muscle_group_id: [2, 16] }),
    expectedArgs: [
      '/exercises',
      { params: { limit: 20, q: 'lưng', muscle_group_id: [2, 16] }, paramsSerializer: { indexes: null } },
    ],
  },
  { name: 'getExercise', call: () => getExercise('dumbbell-row'), expectedArgs: ['/exercises/dumbbell-row'] },
  {
    name: 'listAlternatives',
    call: () => listAlternatives('dumbbell-row', { limit: 10, unavailable_equipment_id: [1] }),
    expectedArgs: [
      '/exercises/dumbbell-row/alternatives',
      { params: { limit: 10, unavailable_equipment_id: [1] }, paramsSerializer: { indexes: null } },
    ],
  },
  { name: 'listMuscleGroups', call: () => listMuscleGroups(), expectedArgs: ['/muscle-groups'] },
  {
    name: 'listEquipment',
    call: () => listEquipment({ limit: 100 }),
    expectedArgs: ['/equipment', { params: { limit: 100 } }],
  },
  { name: 'getMedia', call: () => getMedia(G), expectedArgs: [`/media/${G}`] },
];

describe('services exercise-wiki (spec fe-exercise-wiki §2.3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('FEWIKI-03 bảng kiểm tra phủ đủ 6 hàm service theo đúng thứ tự', () => {
    expect(SERVICE_CASES.map((c) => c.name)).toEqual([
      'searchExercises',
      'getExercise',
      'listAlternatives',
      'listMuscleGroups',
      'listEquipment',
      'getMedia',
    ]);
  });

  it.each(SERVICE_CASES)(
    'FEWIKI-03 $name gọi api.get đúng URL, config và trả thẳng res.data',
    async ({ call, expectedArgs }) => {
      const payload = { data: ['X'], marker: 'X' };
      const spy = jest.spyOn(api, 'get').mockResolvedValue({ data: payload });

      // toBe: phải là đúng object `res.data`, không đọc tiếp `.data.data`.
      await expect(call()).resolves.toBe(payload);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith(...expectedArgs);
      // toStrictEqual: bắt cả tham số thừa (vd getExercise không được truyền config thứ 2).
      expect(spy.mock.calls[0]).toStrictEqual(expectedArgs);
    },
  );

  it('FEWIKI-03 gọi lần lượt cả 6 hàm đúng thứ tự trên cùng một spy', async () => {
    const spy = jest.spyOn(api, 'get').mockResolvedValue({ data: 'X' });

    for (const { call } of SERVICE_CASES) {
      await expect(call()).resolves.toBe('X');
    }

    expect(spy.mock.calls).toStrictEqual(SERVICE_CASES.map((c) => c.expectedArgs));
  });

  it('FEWIKI-03 slug có ký tự đặc biệt được encodeURIComponent', async () => {
    const spy = jest.spyOn(api, 'get').mockResolvedValue({ data: 'X' });

    await getExercise('a b/c');
    await listAlternatives('a b/c', { limit: 10 });

    expect(spy.mock.calls[0]).toStrictEqual(['/exercises/a%20b%2Fc']);
    expect(spy.mock.calls[1]?.[0]).toBe('/exercises/a%20b%2Fc/alternatives');
  });

  it('FEWIKI-03 paramsSerializer indexes null gửi tham số lặp dạng a=1&a=2 (không có [])', () => {
    const uri = api.getUri({
      url: '/exercises',
      params: { muscle_group_id: [2, 16], limit: 20 },
      paramsSerializer: { indexes: null },
    });

    expect(uri.endsWith('/exercises?muscle_group_id=2&muscle_group_id=16&limit=20')).toBe(true);
    expect(uri).not.toContain('[');
    expect(uri).not.toContain('%5B');
  });

  it('FEWIKI-03 lỗi từ api được ném nguyên cho tầng gọi xử lý', async () => {
    const failure = new Error('network');
    jest.spyOn(api, 'get').mockRejectedValue(failure);

    await expect(getExercise('dumbbell-row')).rejects.toBe(failure);
  });
});
