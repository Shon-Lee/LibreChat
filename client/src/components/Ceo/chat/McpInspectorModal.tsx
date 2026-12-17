import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { apiBaseUrl, aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { Check, Copy, Cpu, KeyRound, Plug, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useCeoMcpManifestQuery } from '~/data-provider';
import { CEO_PRODUCT_NAME } from '../paths';
import { useLocalize } from '~/hooks';

interface McpKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  companyId: string | null;
  scope: 'read' | 'full';
  maskPii: boolean;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface McpKeysResponse {
  mcpUrl: string;
  readOnlyUrl: string;
  keys: McpKeySummary[];
}

type ClientTabId = 'claude-code' | 'claude-desktop' | 'cursor' | 'gemini-cli' | 'vscode';

const CLIENT_TABS: Array<{ id: ClientTabId; label: string; file?: string; note: string }> = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    note: 'Chạy lệnh này trong terminal để nối trực tiếp Claude Code vào Sổ Điều Hành:',
  },
  {
    id: 'claude-desktop',
    label: 'Claude Desktop',
    file: 'claude_desktop_config.json',
    note: 'Cần máy có sẵn Node.js. Dán vào tệp cấu hình rồi mở lại Claude Desktop:',
  },
  {
    id: 'cursor',
    label: 'Cursor',
    file: '~/.cursor/mcp.json',
    note: 'Thêm vào tệp cấu hình MCP của Cursor:',
  },
  {
    id: 'gemini-cli',
    label: 'Gemini CLI',
    file: '~/.gemini/settings.json',
    note: 'Thêm vào mục mcpServers trong cài đặt Gemini CLI:',
  },
  {
    id: 'vscode',
    label: 'VS Code',
    file: '.vscode/mcp.json',
    note: 'Thêm vào tệp MCP của workspace trong VS Code:',
  },
];

function buildClientSnippet(client: ClientTabId, url: string, token: string): string {
  switch (client) {
    case 'claude-code':
      return `claude mcp add --transport http ceo-os "${url}" \\\n  --header "Authorization: Bearer ${token}"`;
    case 'claude-desktop':
      return JSON.stringify(
        {
          mcpServers: {
            'ceo-os': {
              command: 'npx',
              args: ['-y', 'mcp-remote', url, '--header', `Authorization: Bearer ${token}`],
            },
          },
        },
        null,
        2,
      );
    case 'cursor':
      return JSON.stringify(
        {
          mcpServers: {
            'ceo-os': {
              url,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      );
    case 'gemini-cli':
      return JSON.stringify(
        {
          mcpServers: {
            'ceo-os': {
              httpUrl: url,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      );
    case 'vscode':
      return JSON.stringify(
        {
          servers: {
            'ceo-os': {
              type: 'http',
              url,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      );
  }
}

function fmtShortDate(iso: string | null): string {
  if (!iso) {
    return 'Chưa dùng';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export default function McpInspectorModal({
  open,
  onClose,
  companies = [],
  activeCompanyId,
}: {
  open: boolean;
  onClose: () => void;
  companies?: CeoCompany[];
  activeCompanyId?: string;
}) {
  const localize = useLocalize();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { data } = useCeoMcpManifestQuery(open);

  const [tab, setTab] = useState<'connect' | 'tools'>('connect');
  const [clientTab, setClientTab] = useState<ClientTabId>('claude-code');
  const [readOnlyUrlMode, setReadOnlyUrlMode] = useState(true);

  const [mcpUrl, setMcpUrl] = useState(() =>
    typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp',
  );
  const [keys, setKeys] = useState<McpKeySummary[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [keysError, setKeysError] = useState<string | null>(null);

  const [newName, setNewName] = useState('AI đọc Sổ Điều Hành');
  const [newScope, setNewScope] = useState<'read' | 'full'>('read');
  const [newCompanyId, setNewCompanyId] = useState<string>('');
  const [newMaskPii, setNewMaskPii] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const realCompanies = useMemo(
    () => companies.filter((c) => !aop.isZeroCompanyDraftId(c.id)),
    [companies],
  );

  const loadKeys = useCallback(async () => {
    setKeysLoading(true);
    setKeysError(null);
    try {
      const res = await axios.get<McpKeysResponse>(`${apiBaseUrl()}/api/ceo/mcp/keys`);
      if (res.data?.mcpUrl) {
        setMcpUrl(res.data.mcpUrl);
      }
      setKeys(Array.isArray(res.data?.keys) ? res.data.keys : []);
    } catch {
      setKeysError('Chưa tải được danh sách khóa MCP từ máy chủ.');
    } finally {
      setKeysLoading(false);
    }
  }, []);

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

  useEffect(() => {
    if (open) {
      void loadKeys();
    } else {
      setCreatedKey(null);
    }
  }, [open, loadKeys]);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    });
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setKeysError(null);
    try {
      const res = await axios.post<{ key: string; item: McpKeySummary }>(
        `${apiBaseUrl()}/api/ceo/mcp/keys`,
        {
          name: newName.trim() || 'AI đọc Sổ Điều Hành',
          scope: newScope,
          companyId: newCompanyId || null,
          maskPii: newMaskPii,
        },
      );
      setCreatedKey(res.data.key);
      setReadOnlyUrlMode(res.data.item.scope !== 'full');
      setKeys((prev) => [res.data.item, ...prev]);
      setNewName('');
    } catch {
      setKeysError('Không tạo được khóa mới. Anh/chị thử lại sau vài giây.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    setKeysError(null);
    try {
      await axios.delete(`${apiBaseUrl()}/api/ceo/mcp/keys/${keyId}`);
      setKeys((prev) =>
        prev.map((k) => (k.id === keyId ? { ...k, revokedAt: new Date().toISOString() } : k)),
      );
    } catch {
      setKeysError('Chưa thu hồi được khóa này. Anh/chị thử lại giúp em.');
    }
  };

  if (!open) {
    return null;
  }

  const activeEndpoint = readOnlyUrlMode ? `${mcpUrl}?toolset=read` : mcpUrl;
  const snippetToken = createdKey ?? '<KHOA_API_MCP>';
  const activeClientMeta = CLIENT_TABS.find((t) => t.id === clientTab) ?? CLIENT_TABS[0];
  const snippetCode = buildClientSnippet(clientTab, activeEndpoint, snippetToken);
  const activeKeys = keys.filter((k) => !k.revokedAt);

  return (
    <dialog
      ref={dialogRef}
      className="cos-dialog cos-mcp-dialog"
      onClose={onClose}
      aria-labelledby="cos-mcp-dialog-title"
    >
      <div className="cos-dialog-head">
        <div className="cos-mcp-head-title">
          <Plug size={18} aria-hidden="true" />
          <h2 id="cos-mcp-dialog-title">Cổng MCP · Nối AI ngoài vào {CEO_PRODUCT_NAME}</h2>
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

      <div className="cos-dialog-body cos-mcp-body-wrap">
        <p className="cos-mcp-lead">
          Cho phép Claude, Cursor, Gemini CLI hoặc VS Code đọc số liệu kế hoạch năm, dòng tiền 12
          tháng và chạy thử giả định trực tiếp từ Sổ Điều Hành qua chuẩn Streamable HTTP MCP.
        </p>

        <div className="cos-mcp-tabs" role="tablist" aria-label="Mục cấu hình MCP">
          <button
            type="button"
            role="tab"
            className="cos-mcp-tab"
            aria-selected={tab === 'connect'}
            onClick={() => setTab('connect')}
          >
            <KeyRound size={14} aria-hidden="true" />
            <span>Kết nối & Khóa API</span>
          </button>
          <button
            type="button"
            role="tab"
            className="cos-mcp-tab"
            aria-selected={tab === 'tools'}
            onClick={() => setTab('tools')}
          >
            <Cpu size={14} aria-hidden="true" />
            <span>Công cụ & Nguyên tắc</span>
          </button>
        </div>

        {tab === 'connect' ? (
          <div className="cos-mcp-body">
            {/* 1. Endpoint URL + ?toolset=read switch */}
            <section className="cos-mcp-sec">
              <div className="cos-mcp-sec-head">
                <h3>1. Địa chỉ cổng MCP</h3>
                <label className="cos-mcp-toggle">
                  <input
                    type="checkbox"
                    checked={readOnlyUrlMode}
                    onChange={(e) => setReadOnlyUrlMode(e.target.checked)}
                  />
                  <span>Chỉ đọc gọn (?toolset=read)</span>
                </label>
              </div>
              <div className="cos-mcp-code-row">
                <code className="cos-mcp-url">{activeEndpoint}</code>
                <button
                  type="button"
                  className="cos-btn cos-mcp-copy-btn"
                  onClick={() => copyText('url', activeEndpoint)}
                >
                  {copiedId === 'url' ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      <span>Chép</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* 2. Create & Manage API Keys (An Thái one-time key reveal + instant revoke) */}
            <section className="cos-mcp-sec">
              <h3>2. Tạo khóa API kết nối (hiện 1 lần duy nhất)</h3>
              <form className="cos-mcp-key-form" onSubmit={handleCreateKey}>
                <input
                  type="text"
                  className="cos-input"
                  aria-label="Tên khóa MCP"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="Ví dụ: Claude Code đọc sổ công ty"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <select
                  className="cos-select"
                  aria-label="Quyền của khóa MCP"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value === 'full' ? 'full' : 'read')}
                >
                  <option value="read">Chỉ đọc (khuyên dùng)</option>
                  <option value="full">Đọc & cập nhật giả định</option>
                </select>
                {realCompanies.length > 0 && (
                  <select
                    className="cos-select"
                    aria-label="Phạm vi công ty"
                    value={newCompanyId}
                    onChange={(e) => setNewCompanyId(e.target.value)}
                  >
                    <option value="">Tất cả công ty ({realCompanies.length})</option>
                    {realCompanies.map((c) => (
                      <option key={c.id} value={c.id}>
                        Chỉ {c.name}
                        {c.id === activeCompanyId ? ' (đang mở)' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <label className="cos-mcp-toggle">
                  <input
                    type="checkbox"
                    checked={newMaskPii}
                    onChange={(e) => setNewMaskPii(e.target.checked)}
                  />
                  <span>Tự che tên riêng, SĐT, email, STK trước khi gửi ra AI ngoài</span>
                </label>
                <div className="cos-mcp-key-submit">
                  <button type="submit" className="cos-btn cos-btn-pri" disabled={creating}>
                    <Plus size={14} aria-hidden="true" />
                    <span>{creating ? 'Đang tạo…' : 'Tạo khóa mới'}</span>
                  </button>
                </div>
              </form>

              {keysError && (
                <p className="cos-mcp-err" role="alert">
                  {keysError}
                </p>
              )}

              {createdKey && (
                <div className="cos-mcp-secret-box" role="status">
                  <div className="cos-mcp-secret-hd">
                    <strong>Khóa vừa tạo: hãy chép ngay, đóng hộp thoại sẽ không hiện lại</strong>
                    <button
                      type="button"
                      className="cos-btn cos-mcp-copy-btn"
                      onClick={() => copyText('secret', createdKey)}
                    >
                      {copiedId === 'secret' ? (
                        <>
                          <Check size={13} aria-hidden="true" />
                          <span>Đã chép khóa</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} aria-hidden="true" />
                          <span>Chép khóa</span>
                        </>
                      )}
                    </button>
                  </div>
                  <code className="cos-mcp-secret-val">{createdKey}</code>
                  <p className="cos-mcp-secret-hint">
                    Khóa này đã được điền sẵn vào khung lệnh cài đặt bên dưới để anh/chị chép chạy
                    ngay.
                  </p>
                </div>
              )}

              {keysLoading ? (
                <p className="cos-muted cos-small">Đang tải danh sách khóa…</p>
              ) : activeKeys.length > 0 ? (
                <ul className="cos-mcp-key-list" aria-label="Khóa MCP đang hoạt động">
                  {activeKeys.map((k) => {
                    const comp = k.companyId
                      ? (realCompanies.find((c) => c.id === k.companyId)?.name ?? '1 công ty')
                      : 'Tất cả công ty';
                    return (
                      <li key={k.id} className="cos-mcp-key-item">
                        <div className="cos-mcp-key-info">
                          <strong>{k.name}</strong>
                          <span className="cos-mcp-key-meta">
                            <code>{k.keyPrefix}</code> ·{' '}
                            {k.scope === 'full' ? 'Đọc & ghi' : 'Chỉ đọc'} · {comp} ·{' '}
                            {k.maskPii ? 'Có che PII' : 'Không che PII'} · Dùng gần nhất:{' '}
                            {fmtShortDate(k.lastUsedAt)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="cos-btn cos-mcp-revoke-btn"
                          onClick={() => handleRevoke(k.id)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Thu hồi</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="cos-muted cos-small">
                  Chưa có khóa nào đang hoạt động. Bấm “Tạo khóa mới” ở trên để bắt đầu nối AI.
                </p>
              )}
            </section>

            {/* 3. Client Connection Guides (ported from An Thái clients.ts) */}
            <section className="cos-mcp-sec">
              <h3>3. Dán vào ứng dụng AI anh/chị đang dùng</h3>
              <div className="cos-mcp-client-tabs" role="tablist" aria-label="Chọn ứng dụng AI">
                {CLIENT_TABS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    className="cos-mcp-client-tab"
                    aria-selected={clientTab === c.id}
                    onClick={() => setClientTab(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <p className="cos-mcp-client-note">
                {activeClientMeta.file && (
                  <>
                    Tệp <code>{activeClientMeta.file}</code>:{' '}
                  </>
                )}
                {activeClientMeta.note}
              </p>
              <div className="cos-mcp-snippet-wrap">
                <pre className="cos-mcp-pre">
                  <code>{snippetCode}</code>
                </pre>
                <button
                  type="button"
                  className="cos-btn cos-mcp-copy-btn cos-mcp-snippet-copy"
                  onClick={() => copyText('snippet', snippetCode)}
                >
                  {copiedId === 'snippet' ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      <span>Chép lệnh</span>
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>
        ) : (
          <div className="cos-mcp-body">
            <section className="cos-mcp-sec">
              <h3>8 công cụ AI ngoài có thể gọi qua cổng MCP</h3>
              <ul className="cos-mcp-tool-list">
                <li>
                  <strong>list_companies</strong> <span>(Chỉ đọc)</span>
                  <p>Liệt kê danh sách công ty mà khóa API được phép truy cập.</p>
                </li>
                <li>
                  <strong>get_company_overview</strong> <span>(Chỉ đọc)</span>
                  <p>Đọc tổng quan lãi lỗ, tiền mặt, 5 ngưỡng an toàn và so sánh 3 kịch bản.</p>
                </li>
                <li>
                  <strong>get_annual_plan_sheet</strong> <span>(Chỉ đọc)</span>
                  <p>Đọc chi tiết từng bảng trong 7 bảng Kế hoạch năm (1 đến 7).</p>
                </li>
                <li>
                  <strong>simulate_scenario</strong> <span>(Chỉ đọc)</span>
                  <p>Chạy thử giả định “nếu-thì” không sửa dữ liệu gốc và trả chênh lệch ngay.</p>
                </li>
                <li>
                  <strong>list_company_files</strong> &amp;{' '}
                  <strong>list_tasks_and_decisions</strong> <span>(Chỉ đọc)</span>
                  <p>
                    Đọc số liệu trích từ tệp Excel/MISA đã nạp, đầu việc bộ phận và nhật ký quyết
                    định.
                  </p>
                </li>
                <li>
                  <strong>update_assumption</strong> &amp; <strong>add_decision_note</strong>{' '}
                  <span>(Chỉ khóa Đọc &amp; ghi)</span>
                  <p>Lưu giả định mới hoặc ghi thêm quyết định CEO vào sổ công ty.</p>
                </li>
              </ul>
            </section>

            {data && (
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
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
