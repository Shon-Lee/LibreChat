import { useEffect } from 'react';
import type { AopSheetIndex, UnifiedPlanSpace } from './GraphProvider';
import { useAopGraph } from './GraphProvider';
import ScenarioBar from './ScenarioBar';
import WhatChangedBar from './WhatChangedBar';
import DecisionView from './DecisionView';
import SheetView from './SheetView';
import ChallengeBox from './ChallengeBox';
import NodeInspectorDrawer from './NodeInspectorDrawer';
import DataIntakeModal from './DataIntakeModal';
import './aop.css';

const DEFAULT_SHEET_FOR_SPACE: Record<UnifiedPlanSpace, AopSheetIndex> = {
  today: 6,
  growth: 2,
  leaks: 1,
  aop: 1,
};

export default function AopWorkspaceShell({ space }: { space: UnifiedPlanSpace }) {
  const { lens, setActiveSheet } = useAopGraph();

  useEffect(() => {
    if (space !== 'aop') {
      setActiveSheet(DEFAULT_SHEET_FOR_SPACE[space]);
    }
  }, [space, setActiveSheet]);

  return (
    <div className="cos-aop-shell" data-aop-space={space}>
      <ScenarioBar />
      <WhatChangedBar />
      {lens === 'sheet' ? <SheetView /> : <DecisionView space={space} />}
      <ChallengeBox />
      <NodeInspectorDrawer />
      <DataIntakeModal />
    </div>
  );
}
