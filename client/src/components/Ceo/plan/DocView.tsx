import type { CeoOverview } from 'librechat-data-provider';
import { useCeoDocQuery } from '~/data-provider';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import Board from './Board';

/**
 * Loads any saved result by id and shows it as the plan view: a weekly-task doc opens its plan on
 * the function of that week's first task, showing that week's tasks.
 */
export default function DocView({
  docId,
  overview,
  onOpenDoc,
  onClose,
  headingLevel,
}: {
  docId: string;
  overview?: CeoOverview;
  onOpenDoc?: (docId: string) => void;
  onClose?: () => void;
  headingLevel?: 2 | 3;
}) {
  const localize = useLocalize();
  const { company } = useCeo();
  const docQuery = useCeoDocQuery(company.id, docId);
  const doc = docQuery.data;
  const planId = doc?.kind === 'weekly_tasks' ? doc.content.planId : undefined;
  const planQuery = useCeoDocQuery(company.id, planId);

  if (docQuery.isError || planQuery.isError) {
    return (
      <div className="cos-board-scroll">
        <div className="cos-banner cos-banner-error" role="alert">
          <span className="cos-grow">{localize('com_cos_doc_load_error')}</span>
          <button
            type="button"
            className="cos-btn cos-btn-sm"
            onClick={() => {
              void docQuery.refetch();
              if (planId) {
                void planQuery.refetch();
              }
            }}
          >
            {localize('com_cos_retry')}
          </button>
        </div>
      </div>
    );
  }
  const plan = doc?.kind === 'annual_plan' ? doc : planQuery.data;
  if (!doc || !plan || plan.kind !== 'annual_plan') {
    return (
      <div className="cos-board-scroll" aria-busy="true">
        <div className="cos-skel-stack">
          <div className="cos-skeleton" style={{ height: 28, width: '60%' }} />
          <div className="cos-skeleton" style={{ height: 72 }} />
          <div className="cos-skeleton" style={{ height: 180 }} />
        </div>
      </div>
    );
  }
  const weekly = doc.kind === 'weekly_tasks' ? doc : undefined;
  return (
    <Board
      key={doc.id}
      doc={plan}
      overview={overview}
      weeklyOverride={weekly}
      initialFn={weekly?.content.items[0]?.function}
      onOpenDoc={onOpenDoc}
      onClose={onClose}
      headingLevel={headingLevel}
    />
  );
}
