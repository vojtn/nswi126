# Shared AI Agent Guidance

This file is the model-neutral source of project guidance. Read it before making repository changes, along with the relevant project files and the user's current request. Provider-specific files should point here rather than duplicate these instructions.

## Project context

- This repository is for the NSWI126 Advanced Tools for Software Development and Monitoring course.
- The challenge brief is in [`challenge/task.md`](./challenge/task.md); [`challenge/README.md`](./challenge/README.md) summarizes it.
- The challenge is to build a minimal prototype of a web UI fuzzer that simulates user actions and detects issues such as broken interactions or elements rendered outside the viewport.
- The brief permits browser-testing tools such as Cypress, Playwright, or Selenium. It does not mandate a tool, framework, or desktop/mobile scope.
- At the time this guidance was written, the repository contains the challenge documentation but no application source, build configuration, or test setup. Inspect the current tree before relying on this description; other contributors may have added files since.

## Working in this repository

- Treat the user's latest request as the task; the challenge brief is context, not a reason to expand the requested scope.
- Inspect existing code, configuration, and tests before choosing a stack or making changes. Preserve established conventions and avoid introducing dependencies or infrastructure without a need.
- Keep changes focused, and do not overwrite or discard work from other contributors.
- Always develop changes on a feature branch; never make changes or commits directly on `main`.
- Do not push automatically. Developers manually push feature branches; update `main` only by merging a feature branch, and the repository owner pushes `main`.
- Run relevant checks using commands defined by the project. If no checks are configured, say so rather than implying tests were run.
- Do not commit changes unless the user asks.
- Run fuzzing only against local or otherwise explicitly authorized websites, and keep the test intensity appropriate for the target.
- In the final response, summarize the changes and report the checks run and their outcomes.

## Agent skills

- The shared [pull request review and merge skill](./.agents/skills/review-and-merge-pull-requests/SKILL.md) describes the review, commenting, and merge workflow. Use it when the user asks for that work; follow its merge authorization and safety criteria.