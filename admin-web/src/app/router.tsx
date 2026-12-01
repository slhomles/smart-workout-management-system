/** Dựng cây route động từ registry features và bọc RequirePermission (admin-web-standards.md §2, §4). File core. */
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RequirePermission } from '@/components/common/RequirePermission';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { NotFoundPage } from '@/features/auth/pages/NotFoundPage';
import { AdminLayout } from '@/layout/AdminLayout';
import { features, type FeatureDef, type FeatureRoute } from './features';
import { HomeRedirect } from './HomeRedirect';
import { GuestOnlyRoute, RequireAuth } from './RequireAuth';

function normalizeRoutePath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return path.startsWith('/') ? path : `/${path}`;
}

function buildMenuPermissionMap(feature: FeatureDef): Map<string, string> {
  const map = new Map<string, string>();
  const menus = Array.isArray(feature.menu) ? feature.menu : [feature.menu];
  for (const item of menus) {
    map.set(normalizeRoutePath(item.path) ?? item.path, item.permission);
  }
  return map;
}

function wrapFeatureRoute(
  route: FeatureRoute,
  fallbackPermission: string | undefined,
  menuPermissionMap: ReadonlyMap<string, string>,
): RouteObject {
  const { permission: routePermission, anyOf, children, element, ...rest } = route;
  const normalizedPath = normalizeRoutePath(rest.path);
  const effectivePermission =
    routePermission ??
    (normalizedPath ? menuPermissionMap.get(normalizedPath) : undefined) ??
    fallbackPermission;

  const hasGuard = Boolean(effectivePermission) || Boolean(anyOf && anyOf.length > 0);
  const guardedElement =
    element !== undefined && hasGuard ? (
      <RequirePermission permission={effectivePermission} anyOf={anyOf}>
        {element}
      </RequirePermission>
    ) : (
      element
    );

  const wrappedChildren = children?.map((child) =>
    wrapFeatureRoute(child as FeatureRoute, effectivePermission, menuPermissionMap),
  );

  return {
    ...rest,
    element: guardedElement,
    children: wrappedChildren,
  } as RouteObject;
}

function buildFeatureRoutes(featureList: readonly FeatureDef[]): RouteObject[] {
  const routes: RouteObject[] = [];
  for (const feature of featureList) {
    const menuPermissionMap = buildMenuPermissionMap(feature);
    for (const route of feature.routes) {
      routes.push(wrapFeatureRoute(route, feature.permission, menuPermissionMap));
    }
  }
  return routes;
}

export function buildAppRoutes(featureList: readonly FeatureDef[] = features): RouteObject[] {
  return [
    {
      path: '/login',
      element: (
        <GuestOnlyRoute>
          <LoginPage />
        </GuestOnlyRoute>
      ),
    },
    {
      path: '/',
      element: (
        <RequireAuth>
          <AdminLayout featureList={featureList} />
        </RequireAuth>
      ),
      children: [
        { index: true, element: <HomeRedirect featureList={featureList} /> },
        { path: '403', element: <ForbiddenPage /> },
        ...buildFeatureRoutes(featureList),
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ];
}

export function createAppRouter(featureList: readonly FeatureDef[] = features) {
  return createBrowserRouter(buildAppRoutes(featureList));
}
