# AGENTS.md

This file provides guidance to agents when working with code in this repository.

SpeXcode is a VS Code AI coding extension with a React webview, not a multi-product application workspace.

## Commands and boundaries

- Use pnpm 10.8.1 and the declared Node 20.20.0 baseline; see [`package.json`](package.json:4).
- Root commands: [`pnpm build`](package.json:17) packages the extension; [`pnpm lint`](package.json:13) and [`pnpm check-types`](package.json:14) orchestrate workspace checks.
- Root [`pnpm test`](package.json:15) runs Turbo, not a single-file runner; use the mode-specific test guidance below.
- Active workspace membership is defined by [`pnpm-workspace.yaml`](pnpm-workspace.yaml:1); do not infer active products from historical docs.
- New configuration paths prefer the current directory constant in [`src/services/roo-config/index.ts`](src/services/roo-config/index.ts:6); preserve compatibility reads rather than blindly renaming identifiers.
- Preserve upstream-change marking and its exceptions in [`.github/copilot-instructions.md`](.github/copilot-instructions.md:1).

## Mode-specific discoveries

- [Code](.spexcode/rules-code/AGENTS.md): editing conventions and reusable utilities.
- [Debug](.spexcode/rules-debug/AGENTS.md): focused tests, logging and pretest pitfalls.
- [Ask](.spexcode/rules-ask/AGENTS.md): command discovery and documentation interpretation.
- [Architect](.spexcode/rules-architect/AGENTS.md): runtime boundaries and shared contracts.
