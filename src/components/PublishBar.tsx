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
  const published = publishedFor(data, month);
  const diff = published ? diffPublished(data, roster, month) : [];
  const blocking = roster.stats.blocker_count > 0;

  const publish = () => {
    const message = blocking
      ? `${roster.stats.blocker_count} blocking gap${
          roster.stats.blocker_count === 1 ? '' : 's'
        } still open. Publish anyway? The flags stay on the record.`
      : 'Publish this month? Later edits will show as post-publish changes.';
    if (!window.confirm(message)) return;
    update((current) => publishRoster(current, roster));
  };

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
        {published ? (
          <>
            <button
              type="button"
              className={cx('btn btn--sm', diff.length > 0 && 'btn--primary')}
              onClick={() => onNavigate('changes')}
            >
              {diff.length ? `Review ${diff.length} change${diff.length === 1 ? '' : 's'}` : 'Change log'}
            </button>
            {diff.length > 0 && (
              <span className="publish-bar__delta">{diffSummary(diff)}</span>
            )}
            <button type="button" className="btn btn--sm btn--ghost" onClick={publish}>
              Republish
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => {
                if (window.confirm('Unpublish this month and return it to draft?')) {
                  update((current) => unpublishRoster(current, month));
                }
              }}
            >
              Unpublish
            </button>
          </>
        ) : (
          <>
            <span className="publish-bar__delta">
              {blocking
                ? `${roster.stats.blocker_count} blocking gap${
                    roster.stats.blocker_count === 1 ? '' : 's'
                  } before sign-off`
                : 'No blocking gaps · ready to publish'}
            </span>
            <button type="button" className="btn btn--sm btn--primary" onClick={publish}>
              Publish roster
            </button>
          </>
        )}
        {published && !diff.length && (
          <span className="publish-bar__delta muted">
            {shortWindow(diff) || 'Matches the published plan'}
          </span>
        )}
      </div>
    </section>
  );
}
