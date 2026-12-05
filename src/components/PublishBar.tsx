import { useState } from 'react';
import type { AppData, Roster } from '../types';
import { diffPublished, diffSummary, publishedFor, shortWindow } from '../engine/diff';
import { publishRoster, unpublishRoster } from '../store/actions';
import { useStore } from '../store/store';
import type { ViewKey } from '../nav';
import { cx } from '../lib/utils';

function stamp(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
  })} · ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * Draft vs published. Publishing freezes the roster without touching the rules;
 * later edits are reported as a diff rather than silently changing the plan.
 */
export function PublishBar({
  data,
  roster,
  month,
  onNavigate,
}: {
  data: AppData;
  roster: Roster;
  month: string;
  onNavigate: (view: ViewKey) => void;
}) {
  const { update } = useStore();
  const [confirming, setConfirming] = useState<null | 'publish' | 'unpublish'>(null);
  const published = publishedFor(data, month);
  const diff = published ? diffPublished(data, roster, month) : [];
  const blocking = roster.stats.blocker_count;

  const doPublish = () => {
    update((current) => publishRoster(current, roster));
    setConfirming(null);
  };

  const doUnpublish = () => {
    update((current) => unpublishRoster(current, month));
    setConfirming(null);
  };

  const promptText =
    confirming === 'unpublish'
      ? 'Unpublish this month and return it to draft?'
      : blocking
        ? `${blocking} blocking gap${blocking === 1 ? '' : 's'} will stay on the record. Publish anyway?`
        : 'Publish this month? Later edits will appear as post-publish changes.';

  return (
    <section className={cx('publish-bar', published ? 'is-published' : 'is-draft')}>
      <div className="publish-bar__state">
        <span className="publish-bar__dot" aria-hidden />
        <strong>{published ? 'Published' : 'Draft'}</strong>
        <span className="muted small">
          {published
            ? `${stamp(published.published_at)} · ${published.coverage_rate.toFixed(
                1,
              )}% coverage at sign-off`
            : 'Not signed off yet · managers edit the draft'}
        </span>
      </div>

      <div className="publish-bar__actions">
        {confirming ? (
          <div className="publish-confirm" role="group" aria-label="Confirm roster change">
            <span>{promptText}</span>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={confirming === 'publish' ? doPublish : doUnpublish}
            >
              {confirming === 'publish' ? 'Publish' : 'Unpublish'}
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => setConfirming(null)}
            >
              Cancel
            </button>
          </div>
        ) : published ? (
          <>
            <button
              type="button"
              className={cx('btn btn--sm', diff.length > 0 && 'btn--primary')}
              onClick={() => onNavigate('changes')}
            >
              {diff.length
                ? `Review ${diff.length} change${diff.length === 1 ? '' : 's'}`
                : 'Change log'}
            </button>
            {diff.length > 0 && (
              <span className="publish-bar__delta">{diffSummary(diff)}</span>
            )}
            {!diff.length && (
              <span className="publish-bar__delta muted">
                {shortWindow(diff) || 'Matches the published plan'}
              </span>
            )}
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => setConfirming('publish')}
            >
              Republish
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => setConfirming('unpublish')}
            >
              Unpublish
            </button>
          </>
        ) : (
          <>
            <span className="publish-bar__delta">
              {blocking
                ? `${blocking} blocking gap${blocking === 1 ? '' : 's'} before sign-off`
                : 'No blocking gaps · ready to publish'}
            </span>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => setConfirming('publish')}
            >
              Publish roster
            </button>
          </>
        )}
      </div>
    </section>
  );
}
