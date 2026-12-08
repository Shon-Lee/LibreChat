import type { CeoStrategyBlocks, CeoStrategyBlocksPatch } from 'librechat-data-provider';

export type StrategyPatchResult =
  | { ok: true; value: CeoStrategyBlocks }
  | { ok: false; error: { code: 'CEO_BLOCK_MISSING' | 'CEO_BLOCK_LOCKED' } };

const missing = { ok: false, error: { code: 'CEO_BLOCK_MISSING' } } as const;
const locked = { ok: false, error: { code: 'CEO_BLOCK_LOCKED' } } as const;

/**
 * Applies an owner edit to a plan's strategy blocks. Content edits to a locked block are
 * refused; lock toggles, the option choice and trigger flags stay allowed.
 */
export function applyStrategyBlocksPatch(
  current: CeoStrategyBlocks | undefined,
  patch: CeoStrategyBlocksPatch,
  nowIso: string,
): StrategyPatchResult {
  if (!current) {
    return missing;
  }
  const next: CeoStrategyBlocks = { ...current };
  const wasMarketLocked =
    Boolean(current.market?.locked) && !(patch.locked === false && patch.blockKey === 'market');
  const wasSwotLocked =
    Boolean(current.swot?.locked) && !(patch.locked === false && patch.blockKey === 'swot');
  const wasOptionsLocked =
    Boolean(current.options?.locked) && !(patch.locked === false && patch.blockKey === 'options');

  if (patch.sbscLocked !== undefined) {
    next.sbscLocked = patch.sbscLocked;
  }
  if (patch.executionLocked !== undefined) {
    next.executionLocked = patch.executionLocked;
  }
  if (patch.locked !== undefined && patch.blockKey) {
    if (patch.blockKey === 'sbsc') {
      next.sbscLocked = patch.locked;
    } else if (patch.blockKey === 'execution') {
      next.executionLocked = patch.locked;
    } else {
      const block = next[patch.blockKey];
      if (!block) {
        return missing;
      }
      const { lockedAt: _prevLockedAt, ...rest } = block;
      next[patch.blockKey] = (
        patch.locked ? { ...rest, locked: true, lockedAt: nowIso } : { ...rest, locked: false }
      ) as never;
    }
  }

  if (patch.market || patch.takeawayRule) {
    if (!next.market) {
      return missing;
    }
    if (wasMarketLocked) {
      return locked;
    }
    next.market = {
      ...next.market,
      ...patch.market,
      ...(patch.takeawayRule ? { takeawayRule: patch.takeawayRule } : {}),
    };
  }
  if (patch.swot) {
    if (!next.swot) {
      return missing;
    }
    if (wasSwotLocked) {
      return locked;
    }
    next.swot = { ...next.swot, ...patch.swot };
  }
  if (patch.options || patch.selectedOptionKey || patch.toggleTriggerId) {
    if (!next.options) {
      return missing;
    }
    const options = { ...next.options, ...patch.options };
    const editsContent = Boolean(patch.options || patch.selectedOptionKey);
    if (wasOptionsLocked && editsContent) {
      return locked;
    }
    if (patch.selectedOptionKey) {
      options.selectedKey = patch.selectedOptionKey;
    }
    if (patch.toggleTriggerId) {
      const id = patch.toggleTriggerId;
      if (!options.ifThenRules.some((rule) => rule.id === id)) {
        return missing;
      }
      options.ifThenRules = options.ifThenRules.map((rule) =>
        rule.id === id
          ? { ...rule, status: rule.status === 'triggered' ? 'watching' : 'triggered' }
          : rule,
      );
    }
    next.options = options;
  }
  return { ok: true, value: next };
}
