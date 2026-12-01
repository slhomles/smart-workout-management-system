/** Hàm thuần dựng menu sidebar theo quyền và nhãn vai trò tiếng Việt (admin-web-standards.md §4.1). File core. */
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import type { FeatureDef, FeatureMenuItem } from '@/app/features';
import { hasPermission } from '@/features/auth/permissions';

type MenuItemType = NonNullable<MenuProps['items']>[number];
type SubMenuBucket = {
  key: string;
  label: string;
  icon?: ReactNode;
  children: MenuItemType[];
};

const ROLE_LABELS: Readonly<Record<string, string>> = {
  admin: 'Quản trị viên',
  content_editor: 'Biên tập nội dung',
  user: 'Người dùng',
};

export function getRoleLabel(roles: readonly string[]): string {
  for (const role of roles) {
    const label = ROLE_LABELS[role];
    if (label) {
      return label;
    }
  }
  return roles[0] ?? '';
}

export function normalizeFeatureMenus(featureList: readonly FeatureDef[]): FeatureMenuItem[] {
  const items: FeatureMenuItem[] = [];
  for (const feature of featureList) {
    if (Array.isArray(feature.menu)) {
      items.push(...feature.menu);
    } else {
      items.push(feature.menu);
    }
  }
  return items;
}

export function getAllowedMenuItems(
  featureList: readonly FeatureDef[],
  permissions: readonly string[],
): FeatureMenuItem[] {
  return normalizeFeatureMenus(featureList).filter((item) =>
    hasPermission(permissions, item.permission),
  );
}

export function getFirstAllowedPath(
  featureList: readonly FeatureDef[],
  permissions: readonly string[],
): string | null {
  return getAllowedMenuItems(featureList, permissions)[0]?.path ?? null;
}

export function getGroupKey(groupName: string): string {
  return `group:${groupName}`;
}

export function getMenuGroupKeys(allowedItems: readonly FeatureMenuItem[]): string[] {
  const keys = new Set<string>();
  for (const item of allowedItems) {
    if (item.group) {
      keys.add(getGroupKey(item.group));
    }
  }
  return Array.from(keys);
}

export function buildSidebarMenuItems(
  allowedItems: readonly FeatureMenuItem[],
  groupIcon?: ReactNode,
): MenuItemType[] {
  const result: MenuItemType[] = [];
  const groups = new Map<string, SubMenuBucket>();

  for (const item of allowedItems) {
    const leaf: MenuItemType = {
      key: item.path,
      icon: item.icon,
      label: item.label,
    };

    if (!item.group) {
      result.push(leaf);
      continue;
    }

    let bucket = groups.get(item.group);
    if (!bucket) {
      bucket = {
        key: getGroupKey(item.group),
        label: item.group,
        icon: groupIcon,
        children: [],
      };
      groups.set(item.group, bucket);
      result.push(bucket);
    }
    bucket.children.push(leaf);
  }

  return result;
}

export function findSelectedMenuKey(
  allowedItems: readonly FeatureMenuItem[],
  pathname: string,
): string | null {
  let bestMatch: string | null = null;
  for (const item of allowedItems) {
    const isExact = pathname === item.path;
    const isPrefix = pathname.startsWith(`${item.path}/`);
    if (isExact || isPrefix) {
      if (!bestMatch || item.path.length > bestMatch.length) {
        bestMatch = item.path;
      }
    }
  }
  return bestMatch;
}
