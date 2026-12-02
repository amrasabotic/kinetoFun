'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useI18n } from '@/features/i18n/I18nProvider';
import type { LeaderboardEntry } from '@/types';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  TableCell,
} from '@/components/ui/animated-table-rows';

const RANK_STYLES: Record<number, string> = {
  1: 'text-amber-400',
  2: 'text-zinc-300',
  3: 'text-orange-400',
};

const RANK_LABELS: Record<number, string> = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
};

export function LeaderboardTable({
  entries,
  highlightUserId,
}: {
  entries: LeaderboardEntry[];
  highlightUserId?: string;
}) {
  const { t, fmt } = useI18n();
  const lb = t.leaderboard.table;
  if (entries.length === 0) {
    return (
      <p className="rounded-2xl border border-border/40 bg-transparent p-8 text-center text-muted-foreground">
        {lb.empty}
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-border/40 overflow-hidden backdrop-blur-sm bg-card/10">
      <Table>
        <TableHeader>
          <TableRow className="border-border/40 hover:bg-transparent">
            <TableHead className="w-16 text-center">{lb.rank}</TableHead>
            <TableHead>{lb.player}</TableHead>
            <TableHead className="text-right">{lb.score}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <AnimatePresence>
            {entries.map((entry, index) => {
              const isMe = entry.user.id === highlightUserId;
              return (
                <motion.tr
                  key={`${entry.gameId}-${entry.user.id}-${entry.rank}`}
                  layout
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -80 }}
                  transition={{ duration: 0.35, delay: index * 0.06 }}
                  className={cn(
                    'border-b border-border/40 transition-colors hover:bg-muted/20',
                    isMe && 'bg-primary/10 hover:bg-primary/15',
                  )}
                >
                  {/* Rank */}
                  <TableCell className="w-16 text-center">
                    {RANK_LABELS[entry.rank] ? (
                      <span className="text-xl">{RANK_LABELS[entry.rank]}</span>
                    ) : (
                      <span
                        className={cn(
                          'text-base font-black tabular-nums',
                          RANK_STYLES[entry.rank] ?? 'text-muted-foreground',
                        )}
                      >
                        {entry.rank}
                      </span>
                    )}
                  </TableCell>

                  {/* Player */}
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar user={entry.user} size="sm" />
                      <span className="font-semibold text-foreground truncate">
                        {entry.user.displayName}
                        {isMe && (
                          <span className="ml-2 text-xs font-normal text-primary">
                            {lb.you}
                          </span>
                        )}
                      </span>
                    </div>
                  </TableCell>

                  {/* Score */}
                  <TableCell className="text-right">
                    <span className="font-mono text-lg font-bold tabular-nums text-foreground">
                      {fmt.number(entry.score)}
                    </span>
                  </TableCell>
                </motion.tr>
              );
            })}
          </AnimatePresence>
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Name widths vary so the placeholder rows read as a list of players, not a grid:
 * a share of the free space, capped so a bar is no wider than a real name.
 */
const SKELETON_NAME_WIDTHS = [
  'w-3/4 max-w-36', 'w-3/5 max-w-28', 'w-full max-w-44', 'w-1/2 max-w-24',
  'w-2/3 max-w-32', 'w-5/6 max-w-40', 'w-3/5 max-w-28', 'w-3/4 max-w-36',
];

/** Stands in for a LeaderboardTable while scores load, with the same header and row height. */
export function LeaderboardTableSkeleton() {
  const { t } = useI18n();
  const lb = t.leaderboard.table;
  return (
    <div
      role="status"
      aria-label={t.common.actions.loading}
      className="rounded-2xl border border-border/40 overflow-hidden backdrop-blur-sm bg-card/10"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/40 hover:bg-transparent">
            <TableHead className="w-16 text-center">{lb.rank}</TableHead>
            <TableHead>{lb.player}</TableHead>
            <TableHead className="text-right">{lb.score}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody aria-hidden>
          {SKELETON_NAME_WIDTHS.map((width, i) => (
            <TableRow key={i} className="hover:bg-transparent">
              <TableCell className="w-16">
                <Skeleton className="mx-auto h-6 w-6 rounded-full" />
              </TableCell>
              {/* Takes the free width, so the name bars have a width to take their share of. */}
              <TableCell className="w-full">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className={cn('h-4 rounded-full', width)} />
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Skeleton className="ml-auto h-5 w-16 rounded-full" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
