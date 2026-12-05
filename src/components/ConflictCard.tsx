import type { AppData, Conflict } from '../types';
import { CONFLICT_LABEL } from '../types';
import { longDate } from '../engine/calendar';
import { useStore } from '../store/store';
import { assignCover } from '../store/actions';
import { Tag } from './ui';

export function ConflictCard({ conflict, data }: { conflict: Conflict; data: AppData }) {
  const { update } = useStore();
  const brand = data.brands.find((b) => b.id === conflict.brand_id);
  const process = data.processes.find((p) => p.id === conflict.process_id);
  const employeeById = new Map(data.employees.map((e) => [e.id, e]));
  const podById = new Map(data.pods.map((p) => [p.id, p]));

  const canAssign = Boolean(conflict.date && conflict.brand_id);

  return (
    <article className={`conflict conflict--${conflict.severity}`}>
      <div className="conflict__head">
        <div className="conflict__tags">
          <Tag tone={conflict.severity}>{conflict.severity}</Tag>
          <span className="conflict__code">{CONFLICT_LABEL[conflict.code]}</span>
        </div>
        <span className="conflict__when">
          {conflict.date ? longDate(conflict.date) : 'All month'}
        </span>
      </div>

      <h3 className="conflict__title">{conflict.title}</h3>

      <div className="conflict__explain">
        <p className="conflict__cause">
          <span className="conflict__label">Root cause</span>
          {conflict.root_cause}
        </p>
        {conflict.impact && (
          <p className="conflict__impact">
            <span className="conflict__label">Impact</span>
            {conflict.impact}
          </p>
        )}
      </div>

      <p className="conflict__detail">{conflict.detail}</p>

      <div className="conflict__meta">
        {brand && <span>{brand.name}</span>}
        {process && <span>{process.name}</span>}
        {conflict.scope.pod_id && (
          <span>{podById.get(conflict.scope.pod_id)?.name ?? 'Pod'}</span>
        )}
        {conflict.impact_chain.map((link) => (
          <span key={`${link.kind}-${link.id}`} className="conflict__link">
            {link.label}
          </span>
        ))}
      </div>

      {conflict.suggestions.length > 0 && (
        <div className="conflict__suggestions">
          <p className="conflict__label">
            {canAssign ? 'Suggested cover — one click to pin' : 'People to check'}
          </p>
          <ul>
            {conflict.suggestions.map((suggestion) => {
              const person = employeeById.get(suggestion.employee_id);
              const pod = person ? podById.get(person.pod_id) : undefined;
              return (
                <li key={suggestion.employee_id}>
                  <div>
                    <strong>{person?.name ?? suggestion.employee_id}</strong>
                    {suggestion.score !== undefined && (
                      <span className="suggest-row__score mono">{suggestion.score}</span>
                    )}
                    <span className="muted">
                      {pod ? ` · ${pod.name}` : ''} — {suggestion.reason}
                    </span>
                    {suggestion.score_parts && (
                      <span className="suggest-row__parts muted small block">
                        {suggestion.score_parts.join(' · ')}
                      </span>
                    )}
                  </div>
                  {canAssign && conflict.brand_id && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() =>
                        conflict.date &&
                        conflict.brand_id &&
                        update((current) =>
                          assignCover(current, {
                            date: conflict.date as string,
                            employee_id: suggestion.employee_id,
                            brand_id: conflict.brand_id as string,
                            process_id: conflict.process_id ?? undefined,
                          }),
                        )
                      }
                    >
                      Pin cover
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}
