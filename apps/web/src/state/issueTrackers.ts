import {
  createIssueTrackerEnvironmentAtoms,
  issueTrackerBindings,
} from "@t3tools/client-runtime/state/issue-trackers";
import { issueKeyPattern } from "@t3tools/client-runtime/state/thread-work-items";
import { issueTrackerBindingScopes } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentPresentations } from "./presentation";

export const issueTrackerEnvironment = createIssueTrackerEnvironmentAtoms(connectionAtomRuntime);

const samePatterns = (left: ReadonlyMap<string, RegExp>, right: ReadonlyMap<string, RegExp>) =>
  left.size === right.size &&
  [...right].every(([projectKey, pattern]) => left.get(projectKey)?.source === pattern.source);

/**
 * The issue key each project's tracker binding names, keyed `environmentId:projectId`. Reading
 * bindings probes the trackers, so only the sidebar's work-item grouping mounts this.
 */
export const projectIssueKeyPatternsAtom = Atom.make((get) => {
  const next = new Map<string, RegExp>();
  for (const [environmentId, config] of get(environmentPresentations.serverConfigsAtom)) {
    if (config.environment.capabilities.issues !== true) continue;
    const connections = AsyncResult.getOrElse(
      get(issueTrackerEnvironment.connections({ environmentId, input: {} })),
      () => null,
    );
    for (const [projectId, binding] of Object.entries(issueTrackerBindings(connections))) {
      const pattern = issueKeyPattern(issueTrackerBindingScopes(binding));
      if (pattern !== null) next.set(`${environmentId}:${projectId}`, pattern);
    }
  }
  const previous = Option.getOrNull(get.self<ReadonlyMap<string, RegExp>>());
  return previous !== null && samePatterns(previous, next) ? previous : next;
}).pipe(Atom.withLabel("sidebar-project-issue-key-patterns"));
