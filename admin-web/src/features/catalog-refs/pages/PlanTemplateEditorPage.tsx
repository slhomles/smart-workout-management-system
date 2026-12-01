/** Trang tạo (/plan-templates/new) và chỉnh sửa (/plan-templates/:templateId/edit) giáo án mẫu. */
import { Button, Flex, Form, message, theme } from 'antd';
import { useCallback, useMemo } from 'react';
import { useParams } from 'react-router';
import { PlanDayList } from '../components/PlanDayList';
import { PlanGeneralFields } from '../components/PlanGeneralFields';
import {
  PlanTemplateDetailErrorState,
  PlanTemplateEditorHeader,
  PlanTemplateErrorAlert,
  PlanTemplateLoadingState,
  PlanTemplateNotFoundState,
} from '../components/PlanTemplateEditorStates';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { createInitialPlanFormValues } from '../components/plan-template-editor-helpers';
import { usePlanTemplateEditor } from '../components/use-plan-template-editor';
import { useGoalTypes, usePlanTemplateDetail } from '../hooks';
import { planDetailToFormValues } from '../plan-utils';
import type { GoalType, PlanTemplateDetail, PlanTemplateFormValues } from '../types';

interface PlanTemplateEditorFormProps {
  isCreateMode: boolean;
  detail?: PlanTemplateDetail;
  goalTypes: readonly GoalType[];
  isLoadingGoalTypes: boolean;
  onSuccessMessage: (text: string) => void;
  onInfoMessage: (text: string) => void;
}

function PlanTemplateEditorForm({
  isCreateMode,
  detail,
  goalTypes,
  isLoadingGoalTypes,
  onSuccessMessage,
  onInfoMessage,
}: PlanTemplateEditorFormProps) {
  const { token } = theme.useToken();
  const editor = usePlanTemplateEditor({
    isCreateMode,
    detail,
    onSuccessMessage,
    onInfoMessage,
  });
  const initialValues = useMemo(
    () => (detail ? planDetailToFormValues(detail) : createInitialPlanFormValues()),
    [detail],
  );

  return (
    <div>
      <PlanTemplateEditorHeader
        isCreateMode={isCreateMode}
        detail={detail}
        onDelete={editor.handleDelete}
      />
      <PlanTemplateErrorAlert
        errorText={editor.formError}
        onClose={() => editor.setFormError(null)}
      />
      <Form<PlanTemplateFormValues>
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
        <PlanGeneralFields
          goalTypes={goalTypes}
          isLoadingGoalTypes={isLoadingGoalTypes}
          extraDifficulty={detail?.difficulty}
        />
        <PlanDayList
          form={editor.form}
          knownLabels={editor.knownLabels}
          onRememberLabel={editor.rememberLabel}
          onStructureChange={() => editor.markDirty(true)}
        />
        <Flex justify="flex-end" gap={token.marginSM} style={{ marginTop: token.marginLG }}>
          <Button
            type="primary"
            htmlType="submit"
            loading={editor.isSubmitting}
            disabled={editor.isSubmitting}
            aria-busy={editor.isSubmitting}
          >
            {isCreateMode ? 'Tạo giáo án mẫu' : 'Lưu thay đổi'}
          </Button>
        </Flex>
      </Form>
      <UnsavedChangesModal
        isOpen={editor.blocker.state === 'blocked'}
        onStay={() => editor.blocker.reset?.()}
        onLeave={() => editor.blocker.proceed?.()}
      />
    </div>
  );
}

interface EditModeContentProps {
  templateId: string;
  goalTypes: readonly GoalType[];
  isLoadingGoalTypes: boolean;
  onSuccessMessage: (text: string) => void;
  onInfoMessage: (text: string) => void;
}

function EditModeContent({
  templateId,
  goalTypes,
  isLoadingGoalTypes,
  onSuccessMessage,
  onInfoMessage,
}: EditModeContentProps) {
  const detailQuery = usePlanTemplateDetail(templateId);

  if (detailQuery.isPending) return <PlanTemplateLoadingState />;
  if (detailQuery.isError) {
    return (
      <PlanTemplateDetailErrorState
        error={detailQuery.error}
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }
  if (!detailQuery.data) return <PlanTemplateNotFoundState />;

  return (
    <PlanTemplateEditorForm
      key={`edit-${detailQuery.data.id}`}
      isCreateMode={false}
      detail={detailQuery.data}
      goalTypes={goalTypes}
      isLoadingGoalTypes={isLoadingGoalTypes}
      onSuccessMessage={onSuccessMessage}
      onInfoMessage={onInfoMessage}
    />
  );
}

export function PlanTemplateEditorPage() {
  const params = useParams<{ templateId?: string; id?: string }>();
  const templateId = params.templateId ?? params.id;
  const isCreateMode = !templateId;
  const [messageApi, messageContextHolder] = message.useMessage();

  const goalTypesQuery = useGoalTypes();
  const goalTypes = goalTypesQuery.data?.data ?? [];

  const handleSuccessMessage = useCallback(
    (text: string) => {
      void messageApi.success(text);
    },
    [messageApi],
  );

  const handleInfoMessage = useCallback(
    (text: string) => {
      void messageApi.info(text);
    },
    [messageApi],
  );

  return (
    <>
      {messageContextHolder}
      {isCreateMode ? (
        <PlanTemplateEditorForm
          key="create"
          isCreateMode
          goalTypes={goalTypes}
          isLoadingGoalTypes={goalTypesQuery.isPending}
          onSuccessMessage={handleSuccessMessage}
          onInfoMessage={handleInfoMessage}
        />
      ) : (
        <EditModeContent
          templateId={templateId}
          goalTypes={goalTypes}
          isLoadingGoalTypes={goalTypesQuery.isPending}
          onSuccessMessage={handleSuccessMessage}
          onInfoMessage={handleInfoMessage}
        />
      )}
    </>
  );
}
