import { X } from 'lucide-react';
import type { CeoFileKind } from 'librechat-data-provider';
import { useCeoFileQuery } from '~/data-provider';
import { formatBytes } from '../format';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

export const EXT_CLASS: Record<CeoFileKind, string> = {
  sheet: 'cos-file-ext',
  pdf: 'cos-file-ext cos-file-ext-pdf',
  image: 'cos-file-ext cos-file-ext-img',
};

export function fileKindOf(name: string, mime: string): CeoFileKind {
  if (mime.startsWith('image/')) {
    return 'image';
  }
  if (mime === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) {
    return 'pdf';
  }
  return 'sheet';
}

export function extLabel(name: string): string {
  const ext = name.split('.').pop() ?? '';
  return ext.slice(0, 4).toUpperCase();
}

export function FilePillView({
  name,
  kind,
  size,
  status,
  onRemove,
}: {
  name: string;
  kind: CeoFileKind;
  size?: number;
  status?: 'uploading' | 'error';
  onRemove?: () => void;
}) {
  const localize = useLocalize();
  return (
    <span className="cos-file-pill" data-status={status}>
      {status === 'uploading' ? (
        <span className="cos-spinner" aria-hidden="true" />
      ) : (
        <span className={EXT_CLASS[kind]} aria-hidden="true">
          {extLabel(name)}
        </span>
      )}
      <b title={name}>{name}</b>
      {status === 'error' && (
        <small className="cos-file-err">{localize('com_cos_upload_failed')}</small>
      )}
      {status === 'uploading' && <small>{localize('com_cos_uploading')}</small>}
      {status !== 'error' && status !== 'uploading' && size != null && (
        <small>{formatBytes(size)}</small>
      )}
      {status === 'uploading' && (
        <span
          className="cos-file-progress"
          role="progressbar"
          aria-label={localize('com_cos_uploading_name', { name })}
        >
          <i />
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          className="cos-icon-btn cos-file-x"
          onClick={onRemove}
          aria-label={localize(
            status === 'uploading' ? 'com_cos_upload_cancel' : 'com_cos_remove_file',
            { name },
          )}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

/** A file already stored on the server, shown inside a sent message. */
export default function FilePill({ fileId }: { fileId: string }) {
  const { company } = useCeo();
  const { data } = useCeoFileQuery(company.id, fileId);
  if (!data) {
    return (
      <span
        className="cos-file-pill cos-skeleton"
        style={{ width: 160, height: 30 }}
        aria-hidden="true"
      />
    );
  }
  return <FilePillView name={data.name} kind={data.kind} size={data.size} />;
}
