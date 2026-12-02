import type { ThreadIssueLink, ThreadPullRequestLink } from "@t3tools/contracts";

import { scopedThreadKey, scopeThreadRef } from "../environment/scoped.ts";
import {
  resolveThreadCurrentPullRequestLink,
  threadPullRequestKeyOf,
} from "../threadPullRequests.ts";
import type { EnvironmentThreadShell } from "./models.ts";

type WorkItemThread = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "title"
  | "branch"
  | "issues"
  | "pullRequests"
  | "createdAt"
>;

/** The ticket or pull request several threads share, as the sidebar groups them. */
export interface ThreadWorkItem {
  /** Stable across sessions, so a row's open state outlives membership changes. */
  readonly id: string;
  /** The issue key (`ABC-123`, `#12`); null when only a pull request ties the threads. */
  readonly key: string | null;
  readonly title: string | null;
  readonly pullRequest: ThreadPullRequestLink | null;
}

const SCOPE_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * Matches an issue key of the tracker scopes a project is bound to: scope `ABC` matches `ABC-123`
 * and the `abc-123` a branch name writes. Null when no scope can prefix a key.
 */
export function issueKeyPattern(scopes: ReadonlyArray<string>): RegExp | null {
  const prefixes = scopes.map((scope) => scope.trim()).filter((scope) => SCOPE_PATTERN.test(scope));
  if (prefixes.length === 0) return null;
  return new RegExp(`(?<![A-Za-z0-9])(${prefixes.join("|")})-(\\d+)(?![0-9])`, "i");
}

function findIssueKey(text: string | null, pattern: RegExp | null): string | null {
  if (text === null || pattern === null) return null;
  const match = pattern.exec(text);
  return match === null ? null : `${match[1]!.toUpperCase()}-${match[2]}`;
}

/** The thread's first-linked issue, which names its work item when it links several. */
function primaryIssue(thread: WorkItemThread): ThreadIssueLink | null {
  let primary: ThreadIssueLink | null = null;
  for (const issue of thread.issues ?? []) {
    if (primary === null || issue.linkedAt < primary.linkedAt) primary = issue;
  }
  return primary;
}

function linkedIssueToken(issue: ThreadIssueLink, pattern: RegExp | null): string {
  const key = findIssueKey(issue.displayKey, pattern);
  // A bound tracker's issue reads the same as the key a branch or title names.
  if (key !== null && key.length === issue.displayKey.trim().length) return `key:${key}`;
  const host = issue.host.trim().toLowerCase();
  return `issue:${issue.tracker}/${host}/${issue.scope.trim().toLowerCase()}/${issue.key.trim()}`;
}

const PULL_REQUEST_STATE_RANK = { open: 0, merged: 1, closed: 2 } as const;

function pullRequestRank(link: ThreadPullRequestLink): number {
  return link.snapshot === null ? 3 : PULL_REQUEST_STATE_RANK[link.snapshot.state];
}

/** An open pull request outranks a merged one, which outranks a closed one; then the newest. */
function preferPullRequest(
  current: ThreadPullRequestLink | null,
  candidate: ThreadPullRequestLink,
): ThreadPullRequestLink {
  if (current === null) return candidate;
  const byState = pullRequestRank(candidate) - pullRequestRank(current);
  if (byState !== 0) return byState < 0 ? candidate : current;
  return candidate.linkedAt > current.linkedAt ? candidate : current;
}

function titleWithoutKey(title: string, key: string): string | null {
  const index = title.toUpperCase().indexOf(key);
  if (index === -1) return title;
  const rest = `${title.slice(0, index)} ${title.slice(index + key.length)}`
    .replace(/^[\s:\-–—|/[\]()]+/, "")
    .trim();
  return rest.length === 0 ? null : rest;
}

interface ThreadIdentity {
  readonly thread: WorkItemThread;
  readonly projectKey: string;
  readonly issue: ThreadIssueLink | null;
  /** The linked issue's token, or the key the branch or title names. */
  readonly issueToken: string | null;
  readonly textKey: string | null;
  readonly pullRequest: ThreadPullRequestLink | null;
  readonly pullRequestToken: string | null;
}

function identityOf(thread: WorkItemThread, pattern: RegExp | null): ThreadIdentity {
  const projectKey = `${thread.environmentId}:${thread.projectId}`;
  const issue = primaryIssue(thread);
  const textKey =
    issue === null
      ? (findIssueKey(thread.branch, pattern) ?? findIssueKey(thread.title, pattern))
      : null;
  const pullRequest = resolveThreadCurrentPullRequestLink(thread.pullRequests);
  return {
    thread,
    projectKey,
    issue,
    issueToken: issue !== null ? linkedIssueToken(issue, pattern) : textKey && `key:${textKey}`,
    textKey,
    pullRequest,
    pullRequestToken: pullRequest === null ? null : `pr:${threadPullRequestKeyOf(pullRequest)}`,
  };
}

function describeWorkItem(members: ReadonlyArray<ThreadIdentity>): ThreadWorkItem {
  let issue: ThreadIssueLink | null = null;
  let textKeyed: ThreadIdentity | null = null;
  let pullRequest: ThreadPullRequestLink | null = null;
  for (const member of members) {
    if (member.issue !== null && (issue === null || member.issue.linkedAt < issue.linkedAt)) {
      issue = member.issue;
    }
    if (
      member.textKey !== null &&
      (textKeyed === null || member.thread.createdAt < textKeyed.thread.createdAt)
    ) {
      textKeyed = member;
    }
    if (member.pullRequest !== null)
      pullRequest = preferPullRequest(pullRequest, member.pullRequest);
  }
  const projectKey = members[0]!.projectKey;
  if (issue !== null) {
    const owner = members.find((member) => member.issue === issue)!;
    return {
      id: `${projectKey}|${owner.issueToken}`,
      key: issue.displayKey,
      title: issue.title,
      pullRequest,
    };
  }
  if (textKeyed !== null) {
    const key = textKeyed.textKey!;
    return {
      id: `${projectKey}|key:${key}`,
      key,
      title: pullRequest?.snapshot?.title ?? titleWithoutKey(textKeyed.thread.title, key),
      pullRequest,
    };
  }
  // Without an issue every member names the same pull request.
  return {
    id: `${projectKey}|${members[0]!.pullRequestToken}`,
    key: null,
    title: pullRequest!.snapshot?.title ?? null,
    pullRequest,
  };
}

/**
 * The work item of each thread that shares one. A thread names at most one issue (its first
 * linked issue, else a key in its branch or title) and its current pull request, so it can join an
 * issue's threads to a pull request's, but a thread linking several issues never merges them.
 */
export function resolveThreadWorkItems(
  threads: ReadonlyArray<WorkItemThread>,
  patternForProject: (projectKey: string) => RegExp | null,
): ReadonlyMap<string, ThreadWorkItem> {
  const parent = new Map<string, string>();
  const find = (token: string): string => {
    let root = token;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(token, root);
    return root;
  };
  const identities: ThreadIdentity[] = [];
  for (const thread of threads) {
    const identity = identityOf(
      thread,
      patternForProject(`${thread.environmentId}:${thread.projectId}`),
    );
    const tokens = [identity.issueToken, identity.pullRequestToken].flatMap((token) =>
      token === null ? [] : [`${identity.projectKey}|${token}`],
    );
    if (tokens.length === 0) continue;
    for (const token of tokens) if (!parent.has(token)) parent.set(token, token);
    if (tokens.length === 2) parent.set(find(tokens[1]!), find(tokens[0]!));
    identities.push(identity);
  }
  const membersByRoot = new Map<string, ThreadIdentity[]>();
  for (const identity of identities) {
    const token = identity.issueToken ?? identity.pullRequestToken!;
    const root = find(`${identity.projectKey}|${token}`);
    const members = membersByRoot.get(root);
    if (members === undefined) membersByRoot.set(root, [identity]);
    else members.push(identity);
  }
  const workItemByThreadKey = new Map<string, ThreadWorkItem>();
  for (const members of membersByRoot.values()) {
    if (members.length < 2) continue;
    const workItem = describeWorkItem(members);
    for (const { thread } of members) {
      workItemByThreadKey.set(
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        workItem,
      );
    }
  }
  return workItemByThreadKey;
}

export type ThreadListEntry<T> =
  | { readonly kind: "thread"; readonly thread: T }
  | {
      readonly kind: "work-item";
      readonly workItem: ThreadWorkItem;
      readonly threads: readonly T[];
    };

/**
 * Folds a list's threads that share a work item into one entry, placed where its first thread
 * stood. A work item with one thread in this list stays a plain thread.
 */
export function groupThreadsByWorkItem<T>(
  threads: ReadonlyArray<T>,
  workItemOf: (thread: T) => ThreadWorkItem | undefined,
): ReadonlyArray<ThreadListEntry<T>> {
  const membersById = new Map<string, T[]>();
  for (const thread of threads) {
    const workItem = workItemOf(thread);
    if (workItem === undefined) continue;
    const members = membersById.get(workItem.id);
    if (members === undefined) membersById.set(workItem.id, [thread]);
    else members.push(thread);
  }
  const entries: ThreadListEntry<T>[] = [];
  for (const thread of threads) {
    const workItem = workItemOf(thread);
    const members = workItem === undefined ? undefined : membersById.get(workItem.id);
    if (workItem === undefined || members === undefined || members.length < 2) {
      entries.push({ kind: "thread", thread });
    } else if (members[0] === thread) {
      entries.push({ kind: "work-item", workItem, threads: members });
    }
  }
  return entries;
}
