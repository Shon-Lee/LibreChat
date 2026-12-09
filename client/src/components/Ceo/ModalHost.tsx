import { DataIntakeModal } from './aop';

/**
 * Lends the intake dialog the `.cos-aop-shell` colour tokens without a box of its own. It sits
 * in the row-flex `.cos`, where a laid-out shell grows like a column and halves the studio.
 */
export default function IntakeModalHost() {
  return (
    <div className="cos-aop-shell cos-modal-host">
      <DataIntakeModal />
    </div>
  );
}
