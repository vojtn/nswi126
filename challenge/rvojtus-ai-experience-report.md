# Using AI in the NSWI126 UI Fuzzer Project

By rvojtus

## Overview

I used AI throughout this project, from organizing the work to reviewing and implementing the UI-fuzzer prototype. It was most useful as a collaborator for breaking a broad assignment into manageable decisions and tasks. Its suggestions still needed checking against the assignment, the repository, and actual test results.

## Where AI helped

At the start, I used AI to prepare shared repository instructions so different coding agents could follow the same project context and collaboration rules. I refined those rules to require feature branches and leave pushes to developers. AI also compared Selenium, Cypress, and Playwright for a short, generator-driven browser-testing project. I used the analysis to recommend Playwright with TypeScript as the most direct fit for a seeded action loop, while documenting that Selenium and Cypress were still viable. AI helped turn the assignment into a bounded MVP plan: use a local fixture, generate realistic actions, check the page after each action, and preserve a seed and trace so a problem can be reproduced.

AI helped make the work easier to share. The plan was divided into GitHub issues for the runner, action loop and oracles, and reproducible reports. Later, suggested follow-up issues captured responsive testing, keyboard navigation, and trace minimization. I also used AI to write a reusable pull-request review workflow.

During implementation, AI generated code and tests for the Playwright runner and CLI, and helped me review the related pull request. The review caught an important authorization edge case: `0.0.0.0` had been treated as loopback, which could bypass the explicit opt-in for remote targets. AI helped implement the correction and add a regression test. The targeted CLI tests and TypeScript typecheck passed, and the fix was merged. The full test run had limits: fixture tests could not launch because Chromium was not installed in that environment.

AI also supported the documentation work: the tooling comparison, development plan, agent guidance, and this report. Pull-request feedback led to clarifications about what the MVP's serialized action trace does, which implementation document is authoritative, and what remains deferred.

## What I learned

AI accelerated drafting, decomposition, and repetitive implementation, but it did not remove the need for review. In one review, an initial claim that Playwright was the only suitable option needed correction because Selenium can also drive a custom action loop. In another, a concrete CLI safety bug was found and fixed through review and regression testing. These experiences showed me to treat AI output as a proposal: check claims against the brief, inspect diffs, and run the relevant checks rather than relying on confident explanations.

Overall, AI was most valuable when I supplied clear constraints and used it iteratively—first to plan, then to implement, and finally to review and verify. Human judgment remained important for deciding scope, authorizing changes, and understanding validation gaps.