import { useMemo, useState } from 'react';
import { MessageSquare, Printer } from 'lucide-react';
import type { CeoOverview, CeoPlanDoc } from 'librechat-data-provider';
import type { DossierChapterKey, DossierMode } from './DossierChapters';
import EaArchitectureDecisionView from '../archify/EaArchitectureDecisionView';
import DossierReader, { DossierModeToggle } from './DossierChapters';
import { ensureClientDossier } from './synthesizeClientDossier';
import ShareDossierButton from './ShareDossierButton';
import { useCeoFilesQuery } from '~/data-provider';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import './dossier.css';

/** The in-workspace strategy dossier: 6 chapters + appendices, share link, print, challenge. */
export default function StrategyDossierView({
  doc,
  overview,
}: {
  doc: CeoPlanDoc;
  overview?: CeoOverview;
}) {
  const localize = useLocalize();
  const { company: hostCompany, askAdvisor } = useCeo();
  const company = overview?.company ?? hostCompany;
  const filesQuery = useCeoFilesQuery(company.id);
  const files = useMemo(() => filesQuery.data?.items ?? [], [filesQuery.data]);
  const dossier = useMemo(() => ensureClientDossier(company, doc, files), [company, doc, files]);
  const [mode, setMode] = useState<DossierMode>('chapter');
  const [active, setActive] = useState<DossierChapterKey>('c1');
  const locked = doc.status === 'locked';
  const audit = dossier.auditSummary;

  const print = () => {
    setMode('full');
    window.setTimeout(() => window.print(), 60);
  };

  const challenge = () =>
    askAdvisor(
      localize('com_cos_dsr_challenge_prompt', {
        title: dossier.title,
        verdict: dossier.ch1Exec.actionTitle,
      }),
      'grill-me',
    );

  return (
    <div className="dsr-shell" data-testid="strategy-dossier">
      <div className="dsr-top">
        <div className="dsr-top-main">
          <p className="dsr-eyebrow">
            {`${localize('com_cos_dsr_eyebrow')} · ${dossier.code} · v${doc.version}`}
          </p>
          <h2 className="dsr-title">{dossier.title}</h2>
          <p className="dsr-subtitle">{dossier.subtitle}</p>
          <div className="dsr-badges">
            <span className="dsr-badge" data-tone={locked ? 'good' : undefined}>
              {localize(locked ? 'com_cos_dsr_status_locked' : 'com_cos_dsr_status_draft')}
            </span>
            <span className="dsr-badge">
              {localize('com_cos_dsr_audit_files')}{' '}
              <strong>{Math.max(audit.filesCount, files.length, doc.sourceFileIds.length)}</strong>
            </span>
            <span className="dsr-badge">
              {localize('com_cos_dsr_audit_options')}{' '}
              <strong>
                {localize('com_cos_dsr_audit_options_val', {
                  total: audit.optionsEvaluated,
                  selected: audit.optionsSelected,
                })}
              </strong>
            </span>
            <span className="dsr-badge">
              {localize('com_cos_dsr_audit_scenarios')}{' '}
              <strong>
                {localize('com_cos_dsr_audit_scenarios_val', { n: audit.scenariosTested })}
              </strong>
            </span>
          </div>
        </div>
        <div className="dsr-actions dsr-noprint">
          <ShareDossierButton companyId={company.id} docId={doc.id} />
          <button type="button" className="dsr-btn" onClick={print}>
            <Printer size={14} aria-hidden="true" />
            {localize('com_cos_dsr_print')}
          </button>
          <button type="button" className="dsr-btn" onClick={challenge}>
            <MessageSquare size={14} aria-hidden="true" />
            {localize('com_cos_dsr_challenge')}
          </button>
        </div>
      </div>
      <div className="dsr-modebar dsr-noprint">
        <DossierModeToggle mode={mode} onChange={setMode} eaLabel="com_cos_dsr_mode_ea" />
      </div>
      {mode === 'ea' ? (
        <EaArchitectureDecisionView company={company} doc={doc} />
      ) : (
        <DossierReader dossier={dossier} mode={mode} active={active} onActiveChange={setActive} />
      )}
    </div>
  );
}
