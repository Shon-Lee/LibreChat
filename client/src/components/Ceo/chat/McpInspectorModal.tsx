import { useEffect, useRef } from 'react';
import { Cpu, ShieldCheck, X } from 'lucide-react';
import { useCeoMcpManifestQuery } from '~/data-provider';
import { CEO_PRODUCT_NAME } from '../paths';
import { useLocalize } from '~/hooks';

export default function McpInspectorModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { data } = useCeoMcpManifestQuery(open);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className="cos-dialog cos-mcp-dialog"
      onClose={onClose}
      aria-labelledby="cos-mcp-dialog-title"
    >
      <div className="cos-dialog-head">
        <div className="cos-mcp-head-title">
          <Cpu size={18} aria-hidden="true" />
          <h2 id="cos-mcp-dialog-title">
            {localize('com_cos_mcp_title', { brand: CEO_PRODUCT_NAME })}
          </h2>
        </div>
        <button
          type="button"
          className="cos-icon-btn"
          onClick={onClose}
          aria-label={localize('com_cos_close')}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <p className="cos-mcp-lead">{localize('com_cos_mcp_sub')}</p>

      {data && (
        <div className="cos-mcp-body">
          <section className="cos-mcp-sec">
            <h3>{localize('com_cos_mcp_laws_heading')}</h3>
            <ul className="cos-mcp-law-list">
              {data.ironLaws.map((law) => (
                <li key={law.id}>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <div>
                    <strong>{law.title}</strong>
                    <p>{law.rule}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="cos-mcp-sec">
            <div className="cos-mcp-sec-head">
              <h3>{localize('com_cos_mcp_tools_heading')}</h3>
            </div>
            <ul className="cos-mcp-tool-list">
              {data.tools.map((tool) => (
                <li key={tool.name}>
                  <div className="cos-mcp-tool-top">
                    <strong>{tool.label}</strong>
                  </div>
                  <p>{tool.description}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </dialog>
  );
}
