import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import { formatShortDay } from './format';
import { useLocalize } from '~/hooks';
import { Btn } from './ui';

const errorKeys = {
  LINK_UNAVAILABLE: 'com_strategy_public_unavailable',
  ALREADY_SUBMITTED: 'com_strategy_public_submitted',
  RATE_LIMITED: 'com_strategy_public_rate',
} as const;

export default function PublicCheckin() {
  const location = useLocation();
  return <CheckinForm key={location.key} />;
}

function CheckinForm() {
  const localize = useLocalize();
  const { token = '' } = useParams();
  const location = useLocation();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const query = useQuery({
    // Route keys distinguish visits without putting the bearer credential into diagnostic caches.
    queryKey: [QueryKeys.strategyPublicCheckin, location.key],
    queryFn: () => dataService.getStrategyPublicCheckin(token),
    retry: false,
    cacheTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const submit = useMutation({
    mutationKey: [MutationKeys.strategyPublicSubmit],
    cacheTime: 0,
    retry: false,
    mutationFn: () =>
      dataService.submitStrategyPublicCheckin(token, {
        roundId: query.data!.roundId,
        answers: query.data!.questions.map((question) => ({
          questionId: question.id,
          text: answers[question.id]?.trim() ?? '',
        })),
      }),
    onSuccess: () => setAnswers({}),
  });
  const error = submit.error ?? query.error;
  const errorCode = error instanceof Error ? error.message : '';
  const unavailable = errorCode === 'LINK_UNAVAILABLE';
  const data = query.data;
  const answered = data ? data.questions.filter((q) => answers[q.id]?.trim()).length : 0;
  return (
    <main className="ceo ceo-public">
      <div className="ceo-pub">
        <h1>{localize('com_strategy_public_title')}</h1>
        {query.isLoading && (
          <p role="status" className="mut">
            {localize('com_strategy_public_loading')}
          </p>
        )}
        {data && (
          <header className="ceo-pubh">
            <span className="lg" aria-hidden="true">
              {data.companyName.trim().charAt(0).toUpperCase()}
            </span>
            <div className="who">
              <p className="co">{data.companyName}</p>
              <p className="mut sm2">
                <span>{data.headName}</span>
                {' · '}
                {localize('com_ceo_public_week', { 0: formatShortDay(data.weekOf) })}
              </p>
            </div>
          </header>
        )}
        {submit.isSuccess && (
          <p role="status" className="ceo-callout blue">
            {localize('com_strategy_public_success')}
          </p>
        )}
        {error != null && (
          <div role="alert" className="ceo-callout red">
            <div className="ceo-col">
              <p>
                {localize(
                  errorKeys[errorCode as keyof typeof errorKeys] ?? 'com_strategy_public_error',
                )}
              </p>
              {query.isError && !unavailable && (
                <Btn onClick={() => query.refetch()}>{localize('com_strategy_retry')}</Btn>
              )}
            </div>
          </div>
        )}
        {data && !unavailable && !submit.isSuccess && errorCode !== 'ALREADY_SUBMITTED' && (
          <form
            className="ceo-pubf"
            onSubmit={(event) => {
              event.preventDefault();
              submit.mutate();
            }}
          >
            {data.questions.map((question, index) => (
              <div key={question.id} className="ceo-col">
                <label htmlFor={question.id} className="q">
                  <span className="n" aria-hidden="true">
                    {index + 1}/{data.questions.length}
                  </span>
                  {question.text}
                </label>
                <textarea
                  id={question.id}
                  required
                  maxLength={4000}
                  rows={4}
                  className="ceo-in"
                  disabled={submit.isLoading}
                  value={answers[question.id] ?? ''}
                  onChange={(event) =>
                    setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                  }
                />
              </div>
            ))}
            <Btn
              primary
              type="submit"
              className="wide"
              disabled={submit.isLoading || answered < data.questions.length}
            >
              {localize(
                submit.isLoading ? 'com_strategy_public_sending' : 'com_strategy_public_submit',
              )}
            </Btn>
            <p className="mut sm2">{localize('com_ceo_public_note')}</p>
          </form>
        )}
      </div>
    </main>
  );
}
