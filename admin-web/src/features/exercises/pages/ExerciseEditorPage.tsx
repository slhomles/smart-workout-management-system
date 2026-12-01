/** Trang tạo (/exercises/new) và chỉnh sửa (/exercises/:exerciseId/edit) bài tập với 7 tab. */
import { Button, Card, Flex, Form, message, Tabs, theme } from 'antd';
import type { TabsProps } from 'antd';
import { useCallback, useMemo } from 'react';
import { useParams } from 'react-router';
import { AlternativesTab } from '../components/AlternativesTab';
import {
  EditorErrorAlert,
  EditorHeader,
  ExerciseDetailErrorState,
  ExerciseLoadingState,
  ExerciseNotFoundState,
} from '../components/EditorStates';
import { EquipmentTab } from '../components/EquipmentTab';
import { GeneralInfoTab } from '../components/GeneralInfoTab';
import { InstructionsTab } from '../components/InstructionsTab';
import { MediaTab } from '../components/MediaTab';
import { MistakesTab } from '../components/MistakesTab';
import { MusclesTab } from '../components/MusclesTab';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { EXERCISE_EDITOR_TAB_LABELS, EXERCISE_EDITOR_TABS } from '../constants';
import { useAllEquipment, useExerciseDetail, useMuscleGroups } from '../hooks';
import type {
  EquipmentResponse,
  ExerciseAdminResponse,
  ExerciseEditorTabKey,
  ExerciseFormValues,
  MuscleGroupResponse,
} from '../types';
import {
  DEFAULT_CREATE_FORM_VALUES,
  toExerciseFormValues,
  useExerciseEditor,
} from '../use-exercise-editor';

const POSITIVE_INT_PATTERN = /^\d+$/;

function parseRouteExerciseId(rawParam: string | undefined) {
  if (rawParam === undefined) {
    return { isCreateMode: true, exerciseId: null as number | null, isInvalidId: false };
  }
  if (!POSITIVE_INT_PATTERN.test(rawParam)) {
    return { isCreateMode: false, exerciseId: null as number | null, isInvalidId: true };
  }
  const parsed = Number(rawParam);
  const isValid = Number.isSafeInteger(parsed) && parsed > 0;
  return { isCreateMode: false, exerciseId: isValid ? parsed : null, isInvalidId: !isValid };
}

interface BuildTabItemsParams {
  isCreateMode: boolean;
  exercise?: ExerciseAdminResponse;
  muscleGroups: MuscleGroupResponse[];
  equipment: EquipmentResponse[];
  loadingRefs: boolean;
  onNameChange: (name: string) => void;
  onSlugManualEdit: () => void;
  onSuccessMessage: (messageText: string) => void;
}

function buildEditorTabItems(params: BuildTabItemsParams): TabsProps['items'] {
  const { isCreateMode, exercise, muscleGroups, equipment, loadingRefs } = params;
  return [
    {
      key: EXERCISE_EDITOR_TABS.GENERAL,
      label: EXERCISE_EDITOR_TAB_LABELS.general,
      forceRender: true,
      children: (
        <GeneralInfoTab
          isCreateMode={isCreateMode}
          extraDifficulty={exercise?.difficulty}
          onNameChange={params.onNameChange}
          onSlugManualEdit={params.onSlugManualEdit}
        />
      ),
    },
    {
      key: EXERCISE_EDITOR_TABS.MUSCLES,
      label: EXERCISE_EDITOR_TAB_LABELS.muscles,
      forceRender: true,
      children: <MusclesTab muscleGroups={muscleGroups} loading={loadingRefs} />,
    },
    {
      key: EXERCISE_EDITOR_TABS.EQUIPMENT,
      label: EXERCISE_EDITOR_TAB_LABELS.equipment,
      forceRender: true,
      children: <EquipmentTab equipment={equipment} loading={loadingRefs} />,
    },
    {
      key: EXERCISE_EDITOR_TABS.INSTRUCTIONS,
      label: EXERCISE_EDITOR_TAB_LABELS.instructions,
      forceRender: true,
      children: <InstructionsTab />,
    },
    {
      key: EXERCISE_EDITOR_TABS.MISTAKES,
      label: EXERCISE_EDITOR_TAB_LABELS.mistakes,
      forceRender: true,
      children: <MistakesTab />,
    },
    {
      key: EXERCISE_EDITOR_TABS.ALTERNATIVES,
      label: EXERCISE_EDITOR_TAB_LABELS.alternatives,
      forceRender: true,
      children: <AlternativesTab currentExerciseId={exercise?.id} />,
    },
    {
      key: EXERCISE_EDITOR_TABS.MEDIA,
      label: EXERCISE_EDITOR_TAB_LABELS.media,
      forceRender: true,
      children: (
        <MediaTab
          isCreateMode={isCreateMode}
          exerciseId={exercise?.id}
          exerciseName={exercise?.name}
          media={exercise?.media ?? []}
          onSuccessMessage={params.onSuccessMessage}
        />
      ),
    },
  ];
}

interface ExerciseEditorFormProps {
  isCreateMode: boolean;
  exercise?: ExerciseAdminResponse;
  muscleGroups: MuscleGroupResponse[];
  equipment: EquipmentResponse[];
  loadingRefs: boolean;
  onSuccessMessage: (messageText: string) => void;
}

function ExerciseEditorForm({
  isCreateMode,
  exercise,
  muscleGroups,
  equipment,
  loadingRefs,
  onSuccessMessage,
}: ExerciseEditorFormProps) {
  const { token } = theme.useToken();
  const editor = useExerciseEditor({ isCreateMode, exercise, onSuccessMessage });
  const initialValues = useMemo(
    () => (exercise ? toExerciseFormValues(exercise) : DEFAULT_CREATE_FORM_VALUES),
    [exercise],
  );
  const tabItems = buildEditorTabItems({
    isCreateMode,
    exercise,
    muscleGroups,
    equipment,
    loadingRefs,
    onNameChange: editor.handleNameChange,
    onSlugManualEdit: editor.handleSlugManualEdit,
    onSuccessMessage,
  });

  return (
    <div>
      <EditorHeader
        isCreateMode={isCreateMode}
        exercise={exercise}
        onActionSuccess={onSuccessMessage}
        onDeleteSuccess={editor.handleDeleteSuccess}
        onActionError={editor.setFormError}
      />
      <EditorErrorAlert errorText={editor.formError} onClose={() => editor.setFormError(null)} />
      <Card>
        <Form<ExerciseFormValues>
          form={editor.form}
          layout="vertical"
          validateTrigger="onBlur"
          initialValues={initialValues}
          onValuesChange={() => editor.markDirty(true)}
          onFinish={(values) => {
            void editor.handleFinish(values);
          }}
          onFinishFailed={({ errorFields }) => editor.handleFinishFailed(errorFields)}
        >
          <Tabs
            activeKey={editor.activeTab}
            onChange={(key) => editor.setActiveTab(key as ExerciseEditorTabKey)}
            destroyOnHidden={false}
            items={tabItems}
          />
          <Flex justify="flex-end" gap={token.marginSM} style={{ marginTop: token.marginLG }}>
            <Button
              type="primary"
              htmlType="submit"
              loading={editor.isSubmitting}
              disabled={editor.isSubmitting}
              aria-busy={editor.isSubmitting}
            >
              {isCreateMode ? 'Tạo bài tập' : 'Lưu thay đổi'}
            </Button>
          </Flex>
        </Form>
      </Card>
      <UnsavedChangesModal
        isOpen={editor.blocker.state === 'blocked'}
        onStay={() => editor.blocker.reset?.()}
        onLeave={() => editor.blocker.proceed?.()}
      />
    </div>
  );
}

interface EditModeContentProps {
  exerciseId: number;
  muscleGroups: MuscleGroupResponse[];
  equipment: EquipmentResponse[];
  loadingRefs: boolean;
  onSuccessMessage: (messageText: string) => void;
}

function EditModeContent({
  exerciseId,
  muscleGroups,
  equipment,
  loadingRefs,
  onSuccessMessage,
}: EditModeContentProps) {
  const detailQuery = useExerciseDetail(exerciseId);

  if (detailQuery.isPending) return <ExerciseLoadingState />;
  if (detailQuery.isError) {
    return (
      <ExerciseDetailErrorState
        error={detailQuery.error}
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }
  if (!detailQuery.data) return <ExerciseNotFoundState />;

  return (
    <ExerciseEditorForm
      key={`edit-${detailQuery.data.id}`}
      isCreateMode={false}
      exercise={detailQuery.data}
      muscleGroups={muscleGroups}
      equipment={equipment}
      loadingRefs={loadingRefs}
      onSuccessMessage={onSuccessMessage}
    />
  );
}

export function ExerciseEditorPage() {
  const { exerciseId: exerciseIdParam } = useParams<{ exerciseId?: string }>();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { isCreateMode, exerciseId, isInvalidId } = parseRouteExerciseId(exerciseIdParam);

  const muscleGroupsQuery = useMuscleGroups();
  const equipmentQuery = useAllEquipment();
  const muscleGroups = muscleGroupsQuery.data ?? [];
  const equipment = equipmentQuery.data ?? [];
  const loadingRefs = muscleGroupsQuery.isPending || equipmentQuery.isPending;

  const handleSuccessMessage = useCallback(
    (messageText: string) => {
      void messageApi.success(messageText);
    },
    [messageApi],
  );

  if (isInvalidId) return <ExerciseNotFoundState />;

  return (
    <>
      {messageContextHolder}
      {isCreateMode ? (
        <ExerciseEditorForm
          key="create"
          isCreateMode
          muscleGroups={muscleGroups}
          equipment={equipment}
          loadingRefs={loadingRefs}
          onSuccessMessage={handleSuccessMessage}
        />
      ) : (
        <EditModeContent
          exerciseId={exerciseId as number}
          muscleGroups={muscleGroups}
          equipment={equipment}
          loadingRefs={loadingRefs}
          onSuccessMessage={handleSuccessMessage}
        />
      )}
    </>
  );
}
