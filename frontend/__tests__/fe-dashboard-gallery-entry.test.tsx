import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ReportScreen from '@/screens/dashboard/ReportScreen';
import { getMe } from '@/services/auth';
import { getBodyProfile, getDashboard, getWeightTrend, listMuscleRecovery } from '@/services/dashboard';
import { useSession } from '@/store/session';

import {
  cleanupClients,
  DASHBOARD_DEMO,
  DEMO_ME,
  PROFILE_DEMO,
  RECOVERY_DEMO,
  renderWithClient,
  SESSION_USER,
  TREND_DEMO,
} from '../test-utils/fe-dashboard-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/dashboard');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedPush = jest.mocked(router.push);

async function waitForSectionsLoaded() {
  await screen.findByLabelText('23/11: 70');
  await screen.findByText('172 cm');
  await screen.findByText('Ngực');
}

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  mockedGetMe.mockResolvedValue({ ...DEMO_ME, permissions: [...DEMO_ME.permissions, 'progress_photo:manage_own'] });
  jest.mocked(getDashboard).mockResolvedValue(DASHBOARD_DEMO);
  jest.mocked(getWeightTrend).mockResolvedValue(TREND_DEMO);
  jest.mocked(getBodyProfile).mockResolvedValue(PROFILE_DEMO);
  jest.mocked(listMuscleRecovery).mockResolvedValue(RECOVERY_DEMO);
});

afterEach(cleanupClients);

describe('ReportScreen: lối vào Nhật ký ảnh (ProgressGalleryEntry)', () => {
  it('hiện thẻ "Nhật ký ảnh" khi có quyền progress_photo:manage_own và bấm mở /progress', async () => {
    await renderWithClient(<ReportScreen />);

    const entry = await screen.findByRole('button', { name: 'Nhật ký ảnh' });
    await fireEvent.press(entry);

    expect(mockedPush).toHaveBeenCalledWith('/progress');
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
    await waitForSectionsLoaded();
  });

  it('ẩn thẻ "Nhật ký ảnh" khi thiếu quyền progress_photo:manage_own', async () => {
    mockedGetMe.mockResolvedValue({
      ...DEMO_ME,
      permissions: DEMO_ME.permissions.filter((p) => p !== 'progress_photo:manage_own'),
    });
    await renderWithClient(<ReportScreen />);

    expect(await screen.findByText('Hôm nay')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nhật ký ảnh' })).toBeNull();
    await waitForSectionsLoaded();
  });
});
