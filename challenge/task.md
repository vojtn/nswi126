Topic: Fuzzer for web site UI.

Fuzzing is an automated software testing technique, based on providing unexpected or random input data, with the goal of breaking the target system or discovering security vulnerabilities.

Your main task is to create a simple fuzzer for web site UI, focused on testing that user actions do not cause annoying issues (like some UI elements rendered outside of screen/display borders) or somehow broken functionality (hidden menu items or buttons).
There are for sure many other similar scenarios (issues) regarding web sites that you can come up based on your personal experience.
Another quite common problem is filling data into forms and clicking on links that cause a web site to continue in a wrong way (incorrect next page, and so on).

Consider web site front-ends implemented in HTML, JavaScript, and TypeScript, using also reasonably modern frameworks (React, Angular, Vue.js).

Different problems may exist for desktop (large screen, mouse) and mobile (small display, scrolling by fingers) variants of web sites.
It is fine to choose just one of these environments and focus on that.

Use tools for web testing, including Cypress, Playwright, Selenium, or anything else suitable that you find.
The fuzzing tool should generate tests that simulate user actions inducing (triggering) the problematic behavior of web sites.

The expected output is just a prototype that represents your main ideas.
Do not waste much time with edge cases here, focus on creating a "minimal viable product".

Usage of generative AI systems is certainly allowed (in fact, encouraged) for all tasks.

Resources:
  https://en.wikipedia.org/wiki/Fuzzing
  https://cacm.acm.org/research/fuzzing/
  https://www.fuzzingbook.org/
  https://www.cypress.io/
  https://playwright.dev/
  https://www.selenium.dev/
