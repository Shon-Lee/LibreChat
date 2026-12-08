import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import type { DossierChapterKey, DossierMode } from './DossierChapters';
import DossierReader, { DossierModeToggle } from './DossierChapters';
import { INDUSTRY_SHORT, STATUS_LABEL } from '../format';
import { useCeoPublicDossierQuery } from '~/data-provider';
import { useLocalize } from '~/hooks';
import './dossier.css';

function formatDate(value?: string): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('vi-VN');
}

/** Public, login-free reader for a shared strategy dossier (`/dossier/:token`). */
export default function PublicDossierPage() {
  const localize = useLocalize();
  const { token } = useParams<{ token: string }>();
  const query = useCeoPublicDossierQuery(token);
  const [mode, setMode] = useState<DossierMode>('full');
  const [active, setActive] = useState<DossierChapterKey>('c1');
  const data = query.data;

  useEffect(() => {
    if (data) {
      document.title = `${data.dossier.title} · ${data.company.name}`;
    }
  }, [data]);

  if (query.isLoading && token) {
    return (
      <main className="dsr-public" aria-busy="true">
        <div className="dsr-public-inner">
          <div className="dsr-shell">
            <div className="dsr-skel" aria-label={localize('com_cos_dsr_public_loading')}>
              <i style={{ width: '38%' }} />
              <i style={{ width: '72%', height: 26 }} />
              <i style={{ height: 120 }} />
              <i style={{ height: 220 }} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="dsr-public">
        <div className="dsr-public-inner">
          <div className="dsr-shell dsr-empty" role="alert">
            <p className="dsr-eyebrow">{localize('com_cos_dsr_eyebrow')}</p>
            <h1 className="dsr-h">{localize('com_cos_dsr_public_missing')}</h1>
            <p className="dsr-p">{localize('com_cos_dsr_public_missing_hint')}</p>
          </div>
        </div>
      </main>
    );
  }

  const { company, doc, dossier } = data;
  const industry = company.customIndustry || localize(INDUSTRY_SHORT[company.industry]);
  const print = () => {
    setMode('full');
    window.setTimeout(() => window.print(), 60);
  };

  return (
    <main className="dsr-public">
      <div className="dsr-public-inner">
        <article className="dsr-shell" data-testid="public-dossier">
          <header className="dsr-top">
            <div className="dsr-top-main">
              <p className="dsr-eyebrow">{`${localize('com_cos_dsr_eyebrow')} · ${dossier.code}`}</p>
              <h1 className="dsr-title">{dossier.title}</h1>
              <p className="dsr-subtitle">{dossier.subtitle}</p>
              <div className="dsr-public-meta">
                <span>
                  <strong>{company.name}</strong>
                </span>
                <span>{industry}</span>
                {company.region ? <span>{company.region}</span> : null}
                {company.headcount > 0 ? (
                  <span>{localize('com_cos_people', { n: company.headcount })}</span>
                ) : null}
                <span className="dsr-mono">{`${doc.year} · v${doc.version}`}</span>
                <span>{localize(STATUS_LABEL[doc.status])}</span>
                <span className="dsr-mono">{formatDate(doc.lockedAt ?? doc.updatedAt)}</span>
              </div>
              <div className="dsr-badges">
                <span className="dsr-badge">
                  {localize('com_cos_dsr_audit_files')}{' '}
                  <strong>{dossier.auditSummary.filesCount}</strong>
                </span>
                <span className="dsr-badge">
                  {localize('com_cos_dsr_audit_options')}{' '}
                  <strong>
                    {localize('com_cos_dsr_audit_options_val', {
                      total: dossier.auditSummary.optionsEvaluated,
                      selected: dossier.auditSummary.optionsSelected,
                    })}
                  </strong>
                </span>
                <span className="dsr-badge">
                  {localize('com_cos_dsr_audit_scenarios')}{' '}
                  <strong>
                    {localize('com_cos_dsr_audit_scenarios_val', {
                      n: dossier.auditSummary.scenariosTested,
                    })}
                  </strong>
                </span>
              </div>
            </div>
            <div className="dsr-actions dsr-noprint">
              <button type="button" className="dsr-btn" onClick={print}>
                <Printer size={14} aria-hidden="true" />
                {localize('com_cos_dsr_print_public')}
              </button>
            </div>
          </header>
          <div className="dsr-modebar dsr-noprint">
            <DossierModeToggle
              mode={mode}
              onChange={setMode}
              chapterLabel="com_cos_dsr_mode_chapter_public"
              fullLabel="com_cos_dsr_mode_full_public"
            />
          </div>
          <DossierReader dossier={dossier} mode={mode} active={active} onActiveChange={setActive} />
        </article>
        <p className="dsr-public-foot">{localize('com_cos_dsr_public_foot')}</p>
      </div>
    </main>
  );
}
