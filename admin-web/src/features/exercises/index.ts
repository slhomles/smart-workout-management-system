/** Định nghĩa feature Bài tập (exercises) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { ReadOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { ExerciseEditorPage } from './pages/ExerciseEditorPage';
import { ExerciseListPage } from './pages/ExerciseListPage';

const EXERCISE_UPDATE_PERMISSION = 'exercise:update';
const EXERCISE_CREATE_PERMISSION = 'exercise:create';

export const exercisesFeature: FeatureDef = {
  key: 'exercises',
  permission: EXERCISE_UPDATE_PERMISSION,
  menu: {
    key: 'exercises',
    label: 'Bài tập',
    path: '/exercises',
    icon: createElement(ReadOutlined, { 'aria-hidden': true }),
    group: 'Danh mục',
    permission: EXERCISE_UPDATE_PERMISSION,
  },
  routes: [
    {
      path: '/exercises',
      element: createElement(ExerciseListPage),
      permission: EXERCISE_UPDATE_PERMISSION,
    },
    {
      path: '/exercises/new',
      element: createElement(ExerciseEditorPage),
      permission: EXERCISE_CREATE_PERMISSION,
    },
    {
      path: '/exercises/:exerciseId/edit',
      element: createElement(ExerciseEditorPage),
      permission: EXERCISE_UPDATE_PERMISSION,
    },
  ],
};
