// kilocode_change - new file
import { renderHook } from "@testing-library/react"
import { getProviderDefaultModelId, openAiNativeModels, openAiCodexModels } from "@roo-code/types"
import { useSelectedModel } from "../webview-ui/src/components/ui/hooks/useSelectedModel"

vi.mock("../webview-ui/src/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({ kilocodeDefaultModel: "unused" }),
}))
vi.mock("../webview-ui/src/components/ui/hooks/useRouterModels", () => ({
	useRouterModels: () => ({ data: undefined, isLoading: true, isError: false }),
}))
vi.mock("../webview-ui/src/components/ui/hooks/useOpenRouterModelProviders", () => ({
	useOpenRouterModelProviders: () => ({ data: undefined, isLoading: true, isError: false }),
}))
vi.mock("../webview-ui/src/components/ui/hooks/useLmStudioModels", () => ({
	useLmStudioModels: () => ({ data: undefined }),
}))
vi.mock("../webview-ui/src/components/ui/hooks/useOllamaModels", () => ({
	useOllamaModels: () => ({ data: undefined }),
}))

describe("OpenAI selected-model hook", () => {
	it.each(["openai-native", "openai-codex"] as const)(
		"defaults %s without a saved model while router data loads",
		(apiProvider) => {
			const { result } = renderHook(() => useSelectedModel({ apiProvider }))
			expect(result.current.id).toBe("gpt-6.2-sol")
			expect(result.current.id).toBe(getProviderDefaultModelId(apiProvider))
			expect(result.current.info).toEqual(
				apiProvider === "openai-native" ? openAiNativeModels["gpt-6.2-sol"] : openAiCodexModels["gpt-6.2-sol"],
			)
			expect(result.current.isLoading).toBe(false)
		},
	)

	it.each(["openai-native", "openai-codex"] as const)("preserves explicit Astra selection for %s", (apiProvider) => {
		const { result } = renderHook(() => useSelectedModel({ apiProvider, apiModelId: "gpt-6.2-astra" }))
		expect(result.current.id).toBe("gpt-6.2-astra")
		expect(result.current.info?.contextWindow).toBe(apiProvider === "openai-native" ? 1_050_000 : 272_000)
	})
})
