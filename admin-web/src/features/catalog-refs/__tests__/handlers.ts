/** Factory MSW handler và bộ ghi request dùng chung cho các bộ test của catalog-refs. */
import { http, HttpResponse, type HttpHandler, type HttpResponseResolver } from 'msw';
import { saveSessionTokens } from '@/services/api/session';
import { EDITOR_ME, apiError, apiUrl, server } from '@/test';
import type { MeResponse } from '@/types/auth';
import {
  BACK_MUSCLE_ADMIN,
  CABLE_CROSSOVER_EQUIPMENT,
  CHEST_MUSCLE_ADMIN,
  EQUIPMENT_FIXTURES,
  EXERCISE_OPTIONS_FIXTURE,
  GOAL_TYPES_FIXTURE,
  LATS_MUSCLE_ADMIN,
  MUSCLE_GROUP_TREE_FIXTURE,
  PLAN_ACTIVE_DETAIL,
  PLAN_ACTIVE_SUMMARY,
  PLAN_DRAFT_DETAIL,
  PLAN_DRAFT_SUMMARY,
  UPPER_BACK_MUSCLE_ADMIN,
  page,
} from './fixtures';

export const EQUIPMENT_ENDPOINT = '/equipment';
export const EQUIPMENT_ITEM_ENDPOINT = '/equipment/:id';
export const MUSCLE_GROUPS_ENDPOINT = '/muscle-groups';
export const MUSCLE_GROUP_ITEM_ENDPOINT = '/muscle-groups/:id';
export const PLAN_TEMPLATES_ENDPOINT = '/plan-templates';
export const PLAN_TEMPLATE_ITEM_ENDPOINT = '/plan-templates/:id';
export const GOAL_TYPES_ENDPOINT = '/body/goal-types';
export const EXERCISES_ENDPOINT = '/exercises';

export interface RecordedRequest {
  method: string;
  url: string;
  pathname: string;
  searchParams: URLSearchParams;
  body: unknown;
}

export interface RequestRecorder {
  requests: RecordedRequest[];
  count: (method?: string, pathnameIncludes?: string) => number;
  last: (method?: string, pathnameIncludes?: string) => RecordedRequest | undefined;
  clear: () => void;
  record: (request: Request) => Promise<RecordedRequest>;
}

export interface CrudHandlerOverrides {
  list?: HttpResponseResolver;
  detail?: HttpResponseResolver;
  create?: HttpResponseResolver;
  update?: HttpResponseResolver;
  remove?: HttpResponseResolver;
}

export interface LookupHandlerOverrides {
  goalTypes?: HttpResponseResolver;
  exercises?: HttpResponseResolver;
}

export interface CatalogRefsHandlerOptions {
  recorder?: RequestRecorder;
  equipment?: CrudHandlerOverrides;
  muscleGroups?: CrudHandlerOverrides;
  planTemplates?: CrudHandlerOverrides;
  lookups?: LookupHandlerOverrides;
}

const MUSCLE_ADMIN_BY_ID = new Map([
  [BACK_MUSCLE_ADMIN.id, BACK_MUSCLE_ADMIN],
  [LATS_MUSCLE_ADMIN.id, LATS_MUSCLE_ADMIN],
  [UPPER_BACK_MUSCLE_ADMIN.id, UPPER_BACK_MUSCLE_ADMIN],
  [CHEST_MUSCLE_ADMIN.id, CHEST_MUSCLE_ADMIN],
]);

const PLAN_DETAIL_BY_ID = new Map([
  [PLAN_ACTIVE_DETAIL.id, PLAN_ACTIVE_DETAIL],
  [PLAN_DRAFT_DETAIL.id, PLAN_DRAFT_DETAIL],
]);

export function createRequestRecorder(): RequestRecorder {
  const requests: RecordedRequest[] = [];
  const filter = (method?: string, pathnameIncludes?: string): RecordedRequest[] =>
    requests.filter(
      (req) =>
        (!method || req.method === method.toUpperCase()) &&
        (!pathnameIncludes || req.pathname.includes(pathnameIncludes)),
    );

  return {
    requests,
    count: (method, pathnameIncludes) => filter(method, pathnameIncludes).length,
    last: (method, pathnameIncludes) => filter(method, pathnameIncludes).at(-1),
    clear: () => {
      requests.length = 0;
    },
    record: async (request: Request) => {
      const parsedUrl = new URL(request.url);
      let body: unknown = undefined;
      if (request.method !== 'GET' && request.method !== 'DELETE') {
        body = await request.clone().json().catch(() => undefined);
      }
      const entry: RecordedRequest = {
        method: request.method.toUpperCase(),
        url: request.url,
        pathname: parsedUrl.pathname,
        searchParams: parsedUrl.searchParams,
        body,
      };
      requests.push(entry);
      return entry;
    },
  };
}

function withRecorder(
  recorder: RequestRecorder,
  resolver: HttpResponseResolver,
): HttpResponseResolver {
  return async (info) => {
    await recorder.record(info.request);
    return resolver(info);
  };
}

export function equipmentHandlers(
  overrides: CrudHandlerOverrides = {},
  recorder: RequestRecorder = createRequestRecorder(),
): { handlers: HttpHandler[]; recorder: RequestRecorder } {
  const listResolver: HttpResponseResolver =
    overrides.list ??
    (({ request }) => {
      const catId = new URL(request.url).searchParams.get('category_id');
      const items = catId
        ? EQUIPMENT_FIXTURES.filter((item) => item.category.id === Number(catId))
        : EQUIPMENT_FIXTURES;
      return HttpResponse.json(page(items));
    });

  const detailResolver: HttpResponseResolver =
    overrides.detail ??
    (({ params }) => {
      const found = EQUIPMENT_FIXTURES.find((item) => item.id === Number(params.id));
      if (!found) {
        return HttpResponse.json(apiError('not_found', 'Không tìm thấy thiết bị'), { status: 404 });
      }
      return HttpResponse.json(found);
    });

  const createResolver: HttpResponseResolver =
    overrides.create ??
    (() =>
      HttpResponse.json(
        { ...CABLE_CROSSOVER_EQUIPMENT, id: 99 },
        { status: 201, headers: { Location: '/api/v1/equipment/99' } },
      ));

  const updateResolver: HttpResponseResolver =
    overrides.update ?? (() => HttpResponse.json(CABLE_CROSSOVER_EQUIPMENT));

  const removeResolver: HttpResponseResolver =
    overrides.remove ?? (() => new HttpResponse(null, { status: 204 }));

  return {
    recorder,
    handlers: [
      http.get(apiUrl(EQUIPMENT_ENDPOINT), withRecorder(recorder, listResolver)),
      http.get(apiUrl(EQUIPMENT_ITEM_ENDPOINT), withRecorder(recorder, detailResolver)),
      http.post(apiUrl(EQUIPMENT_ENDPOINT), withRecorder(recorder, createResolver)),
      http.patch(apiUrl(EQUIPMENT_ITEM_ENDPOINT), withRecorder(recorder, updateResolver)),
      http.delete(apiUrl(EQUIPMENT_ITEM_ENDPOINT), withRecorder(recorder, removeResolver)),
    ],
  };
}

export function muscleGroupHandlers(
  overrides: CrudHandlerOverrides = {},
  recorder: RequestRecorder = createRequestRecorder(),
): { handlers: HttpHandler[]; recorder: RequestRecorder } {
  const listResolver: HttpResponseResolver =
    overrides.list ?? (() => HttpResponse.json(page(MUSCLE_GROUP_TREE_FIXTURE)));

  const detailResolver: HttpResponseResolver =
    overrides.detail ??
    (({ params }) => {
      const found = MUSCLE_ADMIN_BY_ID.get(Number(params.id));
      if (!found) {
        return HttpResponse.json(apiError('not_found', 'Không tìm thấy nhóm cơ'), { status: 404 });
      }
      return HttpResponse.json(found);
    });

  const createResolver: HttpResponseResolver =
    overrides.create ??
    (() =>
      HttpResponse.json(
        { ...BACK_MUSCLE_ADMIN, id: 99 },
        { status: 201, headers: { Location: '/api/v1/muscle-groups/99' } },
      ));

  const updateResolver: HttpResponseResolver =
    overrides.update ?? (() => HttpResponse.json(BACK_MUSCLE_ADMIN));

  const removeResolver: HttpResponseResolver =
    overrides.remove ?? (() => new HttpResponse(null, { status: 204 }));

  return {
    recorder,
    handlers: [
      http.get(apiUrl(MUSCLE_GROUPS_ENDPOINT), withRecorder(recorder, listResolver)),
      http.get(apiUrl(MUSCLE_GROUP_ITEM_ENDPOINT), withRecorder(recorder, detailResolver)),
      http.post(apiUrl(MUSCLE_GROUPS_ENDPOINT), withRecorder(recorder, createResolver)),
      http.patch(apiUrl(MUSCLE_GROUP_ITEM_ENDPOINT), withRecorder(recorder, updateResolver)),
      http.delete(apiUrl(MUSCLE_GROUP_ITEM_ENDPOINT), withRecorder(recorder, removeResolver)),
    ],
  };
}

export function planTemplateHandlers(
  overrides: CrudHandlerOverrides = {},
  recorder: RequestRecorder = createRequestRecorder(),
): { handlers: HttpHandler[]; recorder: RequestRecorder } {
  const listResolver: HttpResponseResolver =
    overrides.list ??
    (({ request }) => {
      const status = new URL(request.url).searchParams.get('status') ?? 'active';
      const all = [PLAN_ACTIVE_SUMMARY, PLAN_DRAFT_SUMMARY];
      return HttpResponse.json(page(all.filter((item) => item.status === status)));
    });

  const detailResolver: HttpResponseResolver =
    overrides.detail ??
    (({ params }) => {
      const found = PLAN_DETAIL_BY_ID.get(String(params.id));
      if (!found) {
        return HttpResponse.json(apiError('not_found', 'Không tìm thấy giáo án mẫu'), { status: 404 });
      }
      return HttpResponse.json(found);
    });

  const createResolver: HttpResponseResolver =
    overrides.create ??
    (() => {
      const id = '5eed1000-0000-4000-8000-000000000099';
      return HttpResponse.json(
        { ...PLAN_DRAFT_DETAIL, id },
        { status: 201, headers: { Location: `/api/v1/plan-templates/${id}` } },
      );
    });

  const updateResolver: HttpResponseResolver =
    overrides.update ?? (() => HttpResponse.json(PLAN_DRAFT_DETAIL));

  const removeResolver: HttpResponseResolver =
    overrides.remove ?? (() => new HttpResponse(null, { status: 204 }));

  return {
    recorder,
    handlers: [
      http.get(apiUrl(PLAN_TEMPLATES_ENDPOINT), withRecorder(recorder, listResolver)),
      http.get(apiUrl(PLAN_TEMPLATE_ITEM_ENDPOINT), withRecorder(recorder, detailResolver)),
      http.post(apiUrl(PLAN_TEMPLATES_ENDPOINT), withRecorder(recorder, createResolver)),
      http.patch(apiUrl(PLAN_TEMPLATE_ITEM_ENDPOINT), withRecorder(recorder, updateResolver)),
      http.delete(apiUrl(PLAN_TEMPLATE_ITEM_ENDPOINT), withRecorder(recorder, removeResolver)),
    ],
  };
}

export function lookupHandlers(
  overrides: LookupHandlerOverrides = {},
  recorder: RequestRecorder = createRequestRecorder(),
): { handlers: HttpHandler[]; recorder: RequestRecorder } {
  const goalTypesResolver: HttpResponseResolver =
    overrides.goalTypes ?? (() => HttpResponse.json(page(GOAL_TYPES_FIXTURE)));

  const exercisesResolver: HttpResponseResolver =
    overrides.exercises ??
    (({ request }) => {
      const q = (new URL(request.url).searchParams.get('q') ?? '').trim().toLowerCase();
      const items = q
        ? EXERCISE_OPTIONS_FIXTURE.filter(
            (item) => item.name.toLowerCase().includes(q) || item.slug.includes(q),
          )
        : EXERCISE_OPTIONS_FIXTURE;
      return HttpResponse.json(page(items));
    });

  return {
    recorder,
    handlers: [
      http.get(apiUrl(GOAL_TYPES_ENDPOINT), withRecorder(recorder, goalTypesResolver)),
      http.get(apiUrl(EXERCISES_ENDPOINT), withRecorder(recorder, exercisesResolver)),
    ],
  };
}

export function createCatalogRefsHandlers(
  options: CatalogRefsHandlerOptions = {},
): { handlers: HttpHandler[]; recorder: RequestRecorder } {
  const recorder = options.recorder ?? createRequestRecorder();
  const eq = equipmentHandlers(options.equipment, recorder);
  const mg = muscleGroupHandlers(options.muscleGroups, recorder);
  const pt = planTemplateHandlers(options.planTemplates, recorder);
  const lk = lookupHandlers(options.lookups, recorder);
  return {
    recorder,
    handlers: [...eq.handlers, ...mg.handlers, ...pt.handlers, ...lk.handlers],
  };
}

export function setupCatalogRefsSession(persona: MeResponse = EDITOR_ME): void {
  saveSessionTokens({
    access_token: `acc-${persona.id}`,
    refresh_token: `ref-${persona.id}`,
    device_id: `dev-${persona.id}`,
  });
  server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json(persona)));
}
