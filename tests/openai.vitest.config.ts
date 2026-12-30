// kilocode_change - new file
import path from "path"
import extensionConfig from "../src/vitest.config"
import webviewConfig from "../webview-ui/vitest.config"
import typesConfig from "../packages/types/vitest.config"

export default {
	test: {
		projects: [
			{
				...typesConfig,
				test: {
					...typesConfig.test,
					name: "openai-catalog",
					root: path.resolve(__dirname, "../packages/types"),
					include: ["../../tests/openai-models.spec.ts", "src/providers/provider-models.spec.ts"],
				},
			},
			{
				...extensionConfig,
				test: {
					...extensionConfig.test,
					name: "openai-extension",
					root: path.resolve(__dirname, "../src"),
					// These tests need no autocomplete fixtures or destructive global setup.
					globalSetup: [],
					include: [
						"../tests/openai-provider-models.spec.ts",
						"api/providers/__tests__/openai-native*.spec.ts",
						"api/providers/__tests__/openai-codex.spec.ts",
						"utils/__tests__/cost.spec.ts",
					],
				},
			},
			{
				...webviewConfig,
				resolve: {
					...webviewConfig.resolve,
					alias: {
						...webviewConfig.resolve?.alias,
						"@roo-code/types": path.resolve(__dirname, "../packages/types/src/index.ts"),
						react: path.resolve(__dirname, "../webview-ui/node_modules/react"),
						"@testing-library/react": path.resolve(
							__dirname,
							"../webview-ui/node_modules/@testing-library/react",
						),
					},
				},
				test: {
					...webviewConfig.test,
					name: "openai-hook",
					root: path.resolve(__dirname, "../webview-ui"),
					include: ["../tests/openai-hook.spec.ts"],
				},
			},
		],
	},
}
