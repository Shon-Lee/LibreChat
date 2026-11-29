import { useEffect } from 'react';
import { atom, useAtom } from 'jotai';
import { atomFamily } from 'jotai/utils';
import type { UseFormReturn } from 'react-hook-form';
import type { ChatFormValues } from '~/common';

export const advisorRecoveryByIndex = atomFamily((_index: number) =>
  atom<{ conversationId: string; text: string } | null>(null),
);

/** Re-stage a failed first turn even when draft saving is switched off. */
export function useAdvisorRecovery({
  index,
  conversationId,
  pending,
  methods,
  settleText,
}: {
  index: number;
  conversationId: string;
  pending: boolean;
  methods: Pick<UseFormReturn<ChatFormValues>, 'getValues' | 'setValue'>;
  settleText: (text: string, conversationId: string) => void;
}) {
  const [recovery, setRecovery] = useAtom(advisorRecoveryByIndex(index));
  useEffect(() => {
    if (!recovery || pending) return;
    setRecovery(null);
    if (recovery.conversationId !== conversationId || methods.getValues('text')?.trim()) return;
    methods.setValue('text', recovery.text, { shouldValidate: true });
    settleText(recovery.text, conversationId);
  }, [recovery, pending, conversationId, methods, setRecovery, settleText]);
}
