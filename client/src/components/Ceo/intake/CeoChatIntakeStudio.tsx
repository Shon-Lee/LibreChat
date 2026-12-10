import { useAopGraph } from '../aop';
import Questions from './Questions';
import Returning from './Returning';
import Studio from './Studio';
import Start from './Start';
import './intake.css';
import '../research/research.css';

/** Picks the chat-intake screen for the current stage; every screen reads the same evaluated company. */
export default function CeoChatIntakeStudio() {
  const { intakeV2 } = useAopGraph();
  switch (intakeV2.stage) {
    case 'start':
      return <Start />;
    case 'intake':
      return <Questions />;
    case 'returning':
      return <Returning />;
    default:
      return <Studio />;
  }
}
