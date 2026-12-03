import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  ChevronDownIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  MessageCircleQuestionIcon,
} from "lucide-react";
import { msg, part, plural, useGT, useMessages } from "gt-react";
import type { CSSProperties, ReactNode, Ref } from "react";

import { hasUnseenCompletion } from "@t3tools/client-runtime/state/thread-status";
import { cn } from "~/lib/utils";
import { useUiStateStore } from "../../uiStateStore";
import {
  animateSidebarLayoutChanges,
  resolveSidebarWorkItemStatus,
  resolveThreadLastVisitedAt,
  sidebarWorkItemRowId,
  type SidebarWorkItemEntry,
} from "../Sidebar.logic";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { resolvePullRequestState } from "../pullRequest/pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SIDEBAR_SORTABLE_DRAG_DISABLED } from "./SidebarThreadRow";

const STATUS_PRESENTATION = {
  waiting: {
    Icon: MessageCircleQuestionIcon,
    className: "text-warning-foreground",
    label: msg({ context: "work item status: a thread needs the user" })`Needs you`,
  },
  running: {
    Icon: CircleDashedIcon,
    className: "text-info-foreground",
    label: msg({ context: "work item status" })`Working`,
  },
  done: {
    Icon: CircleCheckIcon,
    className: "text-muted-foreground",
    label: msg({ context: "work item status" })`Done`,
  },
} as const;

interface WorkItemGroupProps {
  entry: SidebarWorkItemEntry;
  /** The tree row this one sits under: its shelf or project folder. */
  navigationParent: string | undefined;
  /** In a boring sidebar folder, whose rows indent past the folder's icon. */
  inFolder: boolean;
  /** The project, where the list mixes projects; a folder already names it. */
  projectLabel: string | null;
  onToggle: (workItemId: string) => void;
  children: ReactNode;
}

/** A work item in a sorted list: it moves as one block with its thread rows while others drag. */
export function SortableWorkItemGroup(props: WorkItemGroupProps & { sortableId: string }) {
  const { sortableId, ...groupProps } = props;
  const { setNodeRef, transform, transition } = useSortable({
    id: sortableId,
    disabled: SIDEBAR_SORTABLE_DRAG_DISABLED,
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  return (
    <SidebarWorkItemGroup
      {...groupProps}
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        visibility: transform?.scaleY === 0 ? "hidden" : undefined,
      }}
    />
  );
}

/**
 * Threads of one ticket or pull request under one row: the key, the issue title, the most urgent
 * status among them, the pull request's state and how many threads it holds.
 */
export function SidebarWorkItemGroup(
  props: WorkItemGroupProps & {
    ref?: Ref<HTMLLIElement>;
    style?: CSSProperties;
  },
) {
  const gt = useGT();
  const m = useMessages();
  const { entry, inFolder, ref, style } = props;
  const { workItem, expanded } = entry;
  const rowId = sidebarWorkItemRowId(workItem.id);
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const threads = entry.threads.map((thread) => ({
    ...thread,
    lastVisitedAt: resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
    ),
  }));
  const statusKind = resolveSidebarWorkItemStatus(threads);
  const status = STATUS_PRESENTATION[statusKind];
  // Done reads green, as a thread row does, until every finished thread has been opened.
  const statusClassName =
    statusKind === "done" && threads.some(hasUnseenCompletion)
      ? "text-success-foreground"
      : status.className;
  const statusLabel = m(status.label);
  const snapshot = workItem.pullRequest?.snapshot ?? null;
  const pullRequestState = snapshot === null ? null : resolvePullRequestState(snapshot, m);
  const PullRequestIcon = pullRequestState?.Icon ?? PullRequestGlyph.pullRequest;
  const pullRequestLabel =
    workItem.pullRequest === null
      ? null
      : pullRequestState === null
        ? `#${workItem.pullRequest.number}`
        : gt({ context: "pull request number, then its state" })`#${{
            number: workItem.pullRequest.number,
          }}, ${{ state: pullRequestState.label }}`;
  const name = workItem.title ?? workItem.key ?? `#${workItem.pullRequest?.number}`;
  const count = entry.threads.length;
  const showsThreads = entry.shownThreads.length > 0;
  const countLabel = gt`${plural(
    { count },
    { one: part`${{ count }} thread`, other: part`${{ count }} threads` },
  )}`;
  return (
    <li
      ref={ref}
      style={style}
      data-testid="sidebar-work-item"
      data-threads-shown={showsThreads || undefined}
      className="list-none"
    >
      <button
        type="button"
        data-sidebar-row={rowId}
        data-sidebar-parent={props.navigationParent}
        aria-expanded={expanded}
        aria-label={[workItem.key, workItem.title, countLabel, statusLabel, pullRequestLabel]
          .filter(Boolean)
          .join(", ")}
        onClick={() => props.onToggle(workItem.id)}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-0.5 rounded-md py-1.5 pe-2.5 text-left outline-none select-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          inFolder ? "ps-9" : "ps-2.5",
        )}
      >
        <span className="flex w-full min-w-0 items-center gap-2.5">
          <SharedTooltipTrigger
            render={<span className="inline-flex shrink-0" />}
            label={statusLabel}
          >
            <status.Icon aria-hidden className={cn("size-4", statusClassName)} />
          </SharedTooltipTrigger>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground">
            {name}
          </span>
          <span className="shrink-0 text-xs tabular-nums text-sidebar-muted-foreground">
            {count}
          </span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
              !expanded && "-rotate-90",
            )}
          />
        </span>
        {/* Lines up under the title, past the status icon. */}
        <span className="flex h-4 w-full min-w-0 items-center gap-2 ps-6.5 text-xs text-sidebar-muted-foreground">
          {workItem.title === null || workItem.key === null ? null : (
            <span className="shrink-0 font-medium tabular-nums">{workItem.key}</span>
          )}
          {workItem.pullRequest !== null ? (
            <SharedTooltipTrigger
              render={
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-0.5 tabular-nums",
                    pullRequestState?.toneClassName,
                  )}
                />
              }
              label={
                snapshot === null ? pullRequestLabel : `${pullRequestLabel}: ${snapshot.title}`
              }
            >
              <PullRequestIcon aria-hidden className="size-3.5" />
              {`#${workItem.pullRequest.number}`}
            </SharedTooltipTrigger>
          ) : null}
          {props.projectLabel === null ? null : (
            <span className="min-w-0 truncate">{props.projectLabel}</span>
          )}
        </span>
      </button>
      {showsThreads ? (
        // The rail hangs from the header's status icon, which ends 1.5rem above this list, and draws
        // over the rows so an opaque hover or active row doesn't break it.
        <ul
          role="group"
          aria-label={name}
          className={cn(
            "relative isolate mb-1.5 flex flex-col gap-px before:pointer-events-none before:absolute before:-top-6 before:bottom-1 before:z-1 before:w-px before:bg-sidebar-foreground/20",
            inFolder ? "ps-6.5 before:start-11" : "before:start-4.5",
          )}
        >
          {props.children}
        </ul>
      ) : null}
    </li>
  );
}
