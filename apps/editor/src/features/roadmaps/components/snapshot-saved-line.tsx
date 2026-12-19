import { Trans } from "react-i18next"

export interface SnapshotSavedLineProps {
  /** Raw ISO 8601 save timestamp for `<time dateTime>`. */
  createdAt: string
  /** Localised save timestamp from `formatSnapshotTime`, or `undefined` if unparseable. */
  savedTime: string | undefined
  /** Localised author name from `formatSnapshotAuthor`. */
  author: string
  className?: string
}

/**
 * Shared `"Saved on <time> by <author>"` metadata line used across API-mode publication
 * and unpublish confirmation dialogs (`STY-218` D3, D5).
 */
export function SnapshotSavedLine({
  createdAt,
  savedTime,
  author,
  className,
}: SnapshotSavedLineProps) {
  return (
    <p className={className}>
      {savedTime !== undefined ? (
        <Trans
          i18nKey="roadmaps.publication.savedOnBy"
          values={{ author }}
          components={{
            time: (
              <time
                dateTime={createdAt}
                className="font-mono font-bold tabular-nums"
              >
                {savedTime}
              </time>
            ),
          }}
        />
      ) : (
        <Trans i18nKey="roadmaps.publication.savedByOnly" values={{ author }} />
      )}
    </p>
  )
}
