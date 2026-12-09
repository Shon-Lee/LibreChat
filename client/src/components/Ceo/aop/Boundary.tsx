import { Component, Fragment, createContext, useContext, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { request } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useAopGraph } from './GraphProvider';

type Checkpoint = (raw: string | null) => void;

const CheckpointContext = createContext<Checkpoint>(() => undefined);

/** The key the plan provider persists its bundle under (`cos-aop-v1:<companyId>`). */
const planKey = (companyId: string): string => `cos-aop-v1:${companyId}`;

function readPlan(companyId: string): string | null {
  try {
    return localStorage.getItem(planKey(companyId));
  } catch {
    return null;
  }
}

/**
 * Rendered inside the plan provider: after every commit that evaluated without throwing,
 * it hands the stored plan to the boundary as the version to rewind to.
 */
export function PlanCheckpoint({ companyId }: { companyId: string }) {
  const graph = useAopGraph();
  const record = useContext(CheckpointContext);
  useEffect(() => {
    record(readPlan(companyId));
  }, [graph, companyId, record]);
  return null;
}

type Props = { companyId: string; theme: string; children: ReactNode };
type State = { failed: boolean; restoring: boolean; generation: number };

/**
 * Catches plan calculation errors (thrown while the provider evaluates the graph) so a bad
 * import shows a plain message and a way back instead of blanking the whole app.
 */
export default class PlanBoundary extends Component<Props, State> {
  state: State = { failed: false, restoring: false, generation: 0 };

  private lastGood: string | null = null;

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  private record: Checkpoint = (raw) => {
    if (raw) {
      this.lastGood = raw;
    }
  };

  private restore = async () => {
    const { companyId } = this.props;
    const current = readPlan(companyId);
    const previous = this.lastGood && this.lastGood !== current ? this.lastGood : null;
    this.setState({ restoring: true });
    try {
      if (previous) {
        localStorage.setItem(planKey(companyId), previous);
      } else {
        localStorage.removeItem(planKey(companyId));
      }
    } catch {
      /* storage unavailable: the remount below still drops the failed render */
    }
    if (previous && typeof fetch === 'function') {
      try {
        await request.authenticatedFetch(
          `/api/ceo/companies/${encodeURIComponent(companyId)}/aop`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: previous,
          },
        );
      } catch {
        /* offline keeps the restored local copy authoritative */
      }
    }
    this.setState((s) => ({ failed: false, restoring: false, generation: s.generation + 1 }));
  };

  render() {
    const { failed, restoring, generation } = this.state;
    if (failed) {
      return (
        <div className="cos" data-cos-theme={this.props.theme}>
          <main className="cos-failed">
            <div className="cos-banner cos-banner-error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <div>
                <strong>Không tính được kế hoạch với thay đổi vừa rồi</strong>
                <p>
                  Số liệu vừa nạp hoặc vừa sửa làm bảng tính bị lỗi. Bản trước đó vẫn còn, bấm nút
                  dưới đây để quay về và làm tiếp.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="cos-btn cos-btn-pri"
              disabled={restoring}
              onClick={() => void this.restore()}
            >
              {restoring ? 'Đang quay lại...' : 'Quay lại bản trước'}
            </button>
          </main>
        </div>
      );
    }
    return (
      <CheckpointContext.Provider value={this.record}>
        <Fragment key={generation}>{this.props.children}</Fragment>
      </CheckpointContext.Provider>
    );
  }
}
