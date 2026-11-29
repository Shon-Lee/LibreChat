export const STRATEGY_AGENT_ID: string = 'agent_ceo_os_quan_su';
const toolNames = [
  'get_company_context',
  'update_company_profile',
  'add_notebook_entries',
  'update_notebook_entry',
  'add_source',
  'upsert_claim',
  'set_market',
  'set_goals',
  'set_strategy_page',
  'propose_options',
  'add_if_then',
  'update_if_then',
  'create_checkin_round',
  'get_checkin_answers',
  'save_checkin_summary',
  'set_today',
] as const;
export const STRATEGY_TOOL_NAMES: typeof toolNames = toolNames;
export type StrategyToolName = (typeof STRATEGY_TOOL_NAMES)[number];
