---
name: verify
description: Verify that a Linear project is really done - run read-only checks from 2-spec.md and 3-plan.md and record evidence in 4-verification.md. Use for /flow:verify (Claude Code) or $verify (Codex), when a project has the flow:verify label, or on a runner after merge or deploy.
argument-hint: <LINEAR project or issue>
---

# verify

Read `CONVENTIONS.md` in this skill's folder first and follow it.

Input: a Linear project or issue, from the arguments (`$ARGUMENTS`) or the user's message.

Read only. Never change code, config or cloud resources in this skill.

## Steps

1. Read the project, its issues and their PRs, `2-spec.md`, `3-plan.md`, and
   `4-verification.md` if it exists.
2. Check the pilot first. One feature = one pilot: when any open PR of the feature has a
   `pilot-NN` label, every open PR must have the same one (`gh pr view <n> --json state,labels`).
   If not, stop before any check and say which repo is off, for example "automation pilot-05,
   boost not on a pilot". Write no results until it is fixed.
3. Build a check list: every requirement in `2-spec.md`, every proof-of-done item in
   `3-plan.md`, every team rule that applies (see "Team rules" in the conventions), and, if
   the spec links a TDR, that the built result matches its decision.
4. Run each check with read-only commands: tests, `grep`, `gh pr view`, `curl`, `dig`,
   cloud CLI `list` / `show` calls, Grafana queries.
5. Write `4-verification.md` from `templates/4-verification.md`: one row per check with pass or
   fail and evidence (short output, link, or PR number).
6. Update `0-status.md`: the Verify row and one log line. Post a project update in Linear with the summary and the folder link.
7. If a linked TDR is Accepted and the checks pass, suggest the engineer set it to
   Implemented. Do not change the TDR status yourself.
8. Do not set `flow:done`. A human does that after reading the evidence.
