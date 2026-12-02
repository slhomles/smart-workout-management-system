/** Định nghĩa feature Danh mục tham chiếu (catalog-refs) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { ApartmentOutlined, ScheduleOutlined, ToolOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { EquipmentListPage } from './pages/EquipmentListPage';
import { MuscleGroupListPage } from './pages/MuscleGroupListPage';
import { PlanTemplateEditorPage } from './pages/PlanTemplateEditorPage';
import { PlanTemplateListPage } from './pages/PlanTemplateListPage';

const CATALOG_GROUP = 'Danh mục';
const EQUIPMENT_MANAGE_PERMISSION = 'equipment:manage';
const MUSCLE_GROUP_MANAGE_PERMISSION = 'muscle_group:manage';
const PLAN_TEMPLATE_MANAGE_PERMISSION = 'plan_template:manage';

export const catalogRefsFeature: FeatureDef = {
  key: 'catalog-refs',
  menu: [
    {
      key: 'equipment',
      label: 'Thiết bị',
      path: '/equipment',
      icon: createElement(ToolOutlined, { 'aria-hidden': true }),
      group: CATALOG_GROUP,
      permission: EQUIPMENT_MANAGE_PERMISSION,
    },
    {
      key: 'muscle-groups',
      label: 'Nhóm cơ',
      path: '/muscle-groups',
      icon: createElement(ApartmentOutlined, { 'aria-hidden': true }),
      group: CATALOG_GROUP,
      permission: MUSCLE_GROUP_MANAGE_PERMISSION,
    },
    {
      key: 'plan-templates',
      label: 'Giáo án mẫu',
      path: '/plan-templates',
      icon: createElement(ScheduleOutlined, { 'aria-hidden': true }),
      group: CATALOG_GROUP,
      permission: PLAN_TEMPLATE_MANAGE_PERMISSION,
    },
  ],
  routes: [
    {
      path: '/equipment',
      element: createElement(EquipmentListPage),
      permission: EQUIPMENT_MANAGE_PERMISSION,
    },
    {
      path: '/muscle-groups',
      element: createElement(MuscleGroupListPage),
      permission: MUSCLE_GROUP_MANAGE_PERMISSION,
    },
    {
      path: '/plan-templates',
      element: createElement(PlanTemplateListPage),
      permission: PLAN_TEMPLATE_MANAGE_PERMISSION,
    },
    {
      path: '/plan-templates/new',
      element: createElement(PlanTemplateEditorPage),
      permission: PLAN_TEMPLATE_MANAGE_PERMISSION,
    },
    {
      path: '/plan-templates/:templateId/edit',
      element: createElement(PlanTemplateEditorPage),
      permission: PLAN_TEMPLATE_MANAGE_PERMISSION,
    },
  ],
};
