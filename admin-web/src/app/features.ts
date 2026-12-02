/** Registry các phân hệ quản trị (admin-web-standards.md §2). Module sau chỉ thêm 1 dòng import + 1 phần tử. */
import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { aiMonitorFeature } from '@/features/ai-monitor';
import { auditLogFeature } from '@/features/audit-log';
import { catalogRefsFeature } from '@/features/catalog-refs';
import { dashboardFeature } from '@/features/dashboard';
import { exercisesFeature } from '@/features/exercises';
import { usersFeature } from '@/features/users';

export type FeatureMenuItem = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  group?: string;
  permission: string;
};

export type FeatureRoute = RouteObject & {
  permission?: string;
  anyOf?: string[];
};

export type FeatureDef = {
  key: string;
  menu: FeatureMenuItem | FeatureMenuItem[];
  routes: FeatureRoute[];
  permission?: string;
};

export const features: FeatureDef[] = [
  dashboardFeature,
  usersFeature,
  auditLogFeature,
  exercisesFeature,
  catalogRefsFeature,
  aiMonitorFeature,
];
