import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { issueKeyPattern, IssueTrackerKind, type ThreadIssueLink } from "@t3tools/contracts/issue";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import { describe, expect, it } from "vite-plus/test";

import { groupThreadsByWorkItem, resolveThreadWorkItems } from "./threadWorkItems.ts";

const environmentId = EnvironmentId.make("environment-1");
const projectId = ProjectId.make("project-1");
const projectKey = `${environmentId}:${projectId}`;

function issue(key: string, title: string, linkedAt = "2026-06-01T00:00:00.000Z"): ThreadIssueLink {
  return {
    tracker: IssueTrackerKind.make("linear"),
    host: "linear.app",
    scope: key.split("-")[0]!,
    key,
    projectId,
    url: `https://linear.app/example/issue/${key}`,
    source: "agent",
    linkedAt,
    displayKey: key,
    title,
  };
}

function pullRequest(number: number, state: "open" | "merged"): ThreadPullRequestLink {
  return {
    host: "github.com",
    repository: "example/example-repo",
    number,
    url: `https://github.com/example/example-repo/pull/${number}`,
    source: "created",
    linkedAt: "2026-06-01T00:00:00.000Z",
    snapshot: {
      state,
      title: `Pull request ${number}`,
      headBranch: "feature",
      baseBranch: "main",
      isDraft: false,
      updatedAt: null,
      syncedAt: "2026-06-01T00:00:00.000Z",
    },
    stack: null,
  };
}

function thread(
  id: string,
  fields: {
    title?: string;
    branch?: string | null;
    issues?: ThreadIssueLink[];
    pullRequests?: ThreadPullRequestLink[];
    project?: string;
  } = {},
) {
  return {
    environmentId,
    id: ThreadId.make(id),
    projectId: ProjectId.make(fields.project ?? projectId),
    title: fields.title ?? id,
    branch: fields.branch ?? null,
    issues: fields.issues ?? [],
    pullRequests: fields.pullRequests ?? [],
    createdAt: "2026-06-01T00:00:00.000Z",
  };
}

const key = (id: string) => `${environmentId}:${id}`;
const boundToAbc = (candidate: string) =>
  candidate === projectKey ? issueKeyPattern(["ABC"]) : null;

describe("resolveThreadWorkItems", () => {
  it("joins a ticket's threads through the issue, its key in branches and titles, and its pull request", () => {
    const threads = [
      thread("triage", { issues: [issue("ABC-123", "Fix login redirect")] }),
      thread("build", { branch: "feature/abc-123-login", pullRequests: [pullRequest(42, "open")] }),
      thread("review", { title: "Review", pullRequests: [pullRequest(42, "open")] }),
      thread("fixes", { title: "ABC-123: address review" }),
      thread("other-ticket", { branch: "abc-1234-unrelated" }),
      thread("other-project", { branch: "abc-123-login", project: "project-2" }),
    ];

    const workItems = resolveThreadWorkItems(threads, boundToAbc);

    const workItem = workItems.get(key("triage"));
    expect(workItem).toMatchObject({ key: "ABC-123", title: "Fix login redirect" });
    expect(workItem?.pullRequest?.number).toBe(42);
    for (const member of ["build", "review", "fixes"]) {
      expect(workItems.get(key(member))).toBe(workItem);
    }
    expect(workItems.get(key("other-ticket"))).toMatchObject({ key: "ABC-1234" });
    expect(workItems.has(key("other-project"))).toBe(false);

    const entries = groupThreadsByWorkItem(
      [threads[4]!, threads[2]!, threads[0]!, threads[5]!],
      (candidate) => workItems.get(key(candidate.id)),
    );
    expect(
      entries.map((entry) =>
        entry.kind === "work-item" ? entry.threads.map((member) => member.id) : entry.thread.id,
      ),
    ).toEqual([["other-ticket"], ["review", "triage"], "other-project"]);
  });

  it("reads keys only from a project's tracker binding", () => {
    const threads = [
      thread("a", { branch: "abc-7-first", issues: [issue("XYZ-9", "Linked")] }),
      thread("b", { issues: [issue("XYZ-9", "Linked")] }),
      thread("c", { branch: "abc-7-second" }),
      thread("d", { title: "ABC-7 follow-up" }),
    ];

    const workItems = resolveThreadWorkItems(threads, () => null);

    expect(workItems.get(key("a"))).toMatchObject({ key: "XYZ-9" });
    expect(workItems.get(key("b"))).toBe(workItems.get(key("a")));
    expect(workItems.has(key("c"))).toBe(false);
    expect(workItems.has(key("d"))).toBe(false);
  });

  it("keeps the tickets apart when one thread links several issues", () => {
    const threads = [
      thread("triage", {
        issues: [
          issue("ABC-1", "First", "2026-06-01T00:00:00.000Z"),
          issue("ABC-2", "Second", "2026-06-02T00:00:00.000Z"),
        ],
      }),
      thread("first", { branch: "abc-1-work" }),
      thread("second-build", { branch: "abc-2-work" }),
      thread("second-review", { title: "ABC-2 review" }),
    ];

    const workItems = resolveThreadWorkItems(threads, boundToAbc);

    expect(workItems.get(key("triage"))).toMatchObject({ key: "ABC-1", title: "First" });
    expect(workItems.get(key("first"))).toBe(workItems.get(key("triage")));
    expect(workItems.get(key("second-build"))).toMatchObject({ key: "ABC-2" });
    expect(workItems.get(key("second-review"))).toBe(workItems.get(key("second-build")));
  });
});
