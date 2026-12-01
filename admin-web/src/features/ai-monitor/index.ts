/** Định nghĩa feature Giám sát AI (ai-monitor) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { RobotOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { AiMonitorPage } from './pages/AiMonitorPage';

const AI_JOB_READ_PERMISSION = 'ai_job:read';

export const aiMonitorFeature: FeatureDef = {
  key: 'ai-monitor',
  permission: AI_JOB_READ_PERMISSION,
  menu: {
    key: 'ai-monitor',
    label: 'Giám sát AI',
    path: '/ai-monitor',
    icon: createElement(RobotOutlined, { 'aria-hidden': true }),
    permission: AI_JOB_READ_PERMISSION,
  },
  routes: [
    {
      path: '/ai-monitor',
      element: createElement(AiMonitorPage),
      permission: AI_JOB_READ_PERMISSION,
    },
  ],
};
