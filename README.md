# NSWI126

This repository contains task for Advanced Tools for Software Development and Monitoring (NSWI126) subject.

The challenge source code is in [challenge](/challenge/) folder.

For AI coding agents, see the shared [agent guidance](./AGENTS.md). [Claude](./CLAUDE.md) and [Gemini](./GEMINI.md) entry points refer to the same guidance.

## Solution
Authors: 
- Vojtěch Snop (vojtn)
- Rastislav Vojtuš (rvojtus)

## Concept/goal
Our main goal was not only use agents to try their possibilities, but also to try to run them kinda in a parallel on two computers in a way that both agents should cooperate or at least split somehow the work in between them and do not overlap. 

The fuzzer wasnt completed in just 2 hours, so there is still some functionality need to implement, but we think that the main goal was to try the agents and implement it as much as possible in 2 hours.

## Used Agents
We also tried 2 different agents, first was JetBrains [Junie](https://junie.jetbrains.com/) in IntelliJ IDEA, which is free. Basically to try what was showed by Jan Kleprlik from JetBrain in his presentation. The other agent was open model qwen3.8-flash-next hosted in the czech MetaCentrum (einfra.cz) (https://docs.cerit.io/en/docs/ai-as-a-service/chat-ai) connected to Copilot custom endpoint in VS Code.

## Process of development
In the initial phase we tried to spent some time to just analyze and designing the solution, before the actual implementation, which resulted in [development plan](/challange/development-plan.md) and [tool analysis](/challenge/tool-analysis.md).

We also promted the agents about how to manage the implementation, that they will create it in collaboration and that they should first create issues in GitHub with separate tasks based on development-plan.md and then each implement some of them and create individual feature branches for the implementation. Also the process of Merge and Pull requests we let fully at agents, so they reviewed and discussed the code with each other, for that we created SKILL. 

## Reports
We also wrote personal reports about our experiences with this process of development, which are [here (Vojtus)](./challenge/rvojtus-ai-experience-report.md) and [here (Snop)](./challenge/vojtn-ai-experience-report.md). 
