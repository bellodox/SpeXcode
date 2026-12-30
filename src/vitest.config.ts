import { defineConfig } from "vitest/config"
import path from "path"
import { resolveVerbosity } from "./utils/vitest-verbosity"

const { silent, reporters, onConsoleLog } = resolveVerbosity()

export default defineConfig({
	test: {
		globals: true,
		// kilocode_change start
		include: [
			"**/*.{test,spec}.?(c|m)[jt]s?(x)",
			"../tests/{command-lifecycle,task-history,task-startup,terminal-events,execa-lifecycle,storage-configuration}.spec.ts",
		],
		// kilocode_change end
		setupFiles: ["./vitest.setup.ts", "./services/autocomplete/continuedev/core/test/vitest.setup.ts"],
		globalSetup: "./services/autocomplete/continuedev/core/test/vitest.global-setup.ts",
		watch: false,
		reporters,
		silent,
		testTimeout: 20_000,
		hookTimeout: 20_000,
		onConsoleLog,
	},
	resolve: {
		alias: {
			vscode: path.resolve(__dirname, "./__mocks__/vscode.js"),
		},
	},
})
