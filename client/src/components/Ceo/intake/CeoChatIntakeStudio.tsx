import { useAtomValue } from 'jotai';
import { SampleStudio, sampleFlowAtom } from '../plan2';
import { useLocalize } from '~/hooks';
import { useAopGraph } from '../aop';
import Questions from './Questions';
import Returning from './Returning';
import Studio from './Studio';
import Start from './Start';
import './intake.css';
import '../research/research.css';
import '../claude-chatgpt-ds.css';

/** Picks the chat-intake screen for the current stage; every screen reads the same evaluated company. */
export default function CeoChatIntakeStudio() {
  const localize = useLocalize();
  const { intakeV2, aiSeedNotice } = useAopGraph();
  const sampleFlow = useAtomValue(sampleFlowAtom);
  if (sampleFlow) {
    return <SampleStudio />;
  }
  const nonStudioNotice =
    intakeV2.stage !== 'studio' && aiSeedNotice ? (
      <p className="ci-seed-notice" role="status" aria-live="polite">
        {localize(aiSeedNotice)}
      </p>
    ) : null;
  switch (intakeV2.stage) {
    case 'start':
      return (
        <>
          {nonStudioNotice}
          <Start />
        </>
      );
    case 'intake':
      return (
        <>
          {nonStudioNotice}
          <Questions />
        </>
      );
    case 'returning':
      return (
        <>
          {nonStudioNotice}
          <Returning />
        </>
      );
    default:
      return <Studio />;
  }
}
