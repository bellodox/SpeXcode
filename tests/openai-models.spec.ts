// kilocode_change - new file
import { openAiNativeDefaultModelId, openAiNativeModels } from "../packages/types/src/providers/openai.js"
import { openAiCodexDefaultModelId, openAiCodexModels } from "../packages/types/src/providers/openai-codex.js"
import type { ModelInfo } from "../packages/types/src/model.js"
import { getProviderDefaultModelId } from "../packages/types/src/providers/index.js"
import { calculateApiCostOpenAI } from "../src/shared/cost"

describe("verified OpenAI catalogs (2026-12-30)", () => {
	it.each([
		["gpt-6.3-astra", 8, 0.4, 40],
		["gpt-6.2-sol", 2, 0.1, 10],
		["gpt-6.1-terra", 1, 0.05, 5],
		["gpt-6-luna", 0.1, 0.01, 0.5],
		["gpt-6.2-astra", 8, 0.4, 40],
	] as const)("keeps API limits and Standard pricing for %s", (id, inputPrice, cacheReadsPrice, outputPrice) => {
		const model: ModelInfo = openAiNativeModels[id]
		expect(model).toMatchObject({
			contextWindow: 1_050_000,
			maxTokens: 128_000,
			inputPrice,
			cacheReadsPrice,
			outputPrice,
			supportsImages: true,
			supportsPromptCache: true,
			supportsNativeTools: true,
			defaultToolProtocol: "native",
			longContextPricing: {
				thresholdTokens: 272_000,
				inputPriceMultiplier: 2,
				cacheReadsPriceMultiplier: 2,
				outputPriceMultiplier: 1.5,
				appliesToServiceTiers: ["default"],
			},
		})
		expect(model.tiers).toBeUndefined()
		expect(model.promptCacheRetention).toBeUndefined()
		expect(model.supportsVerbosity).toBeUndefined()
		expect(model.supportsReasoningEffort).not.toContain("max")
		expect(model.supportsReasoningEffort).not.toContain("minimal")
		expect(model.supportsReasoningEffort).toContain("medium")
		expect((model.supportsReasoningEffort as readonly string[]).includes("none")).toBe(
			id === "gpt-6.1-terra" || id === "gpt-6-luna",
		)
	})

	it("uses balanced Sol defaults without removing saved legacy IDs", () => {
		expect(openAiNativeDefaultModelId).toBe("gpt-6.2-sol")
		expect(openAiCodexDefaultModelId).toBe("gpt-6.2-sol")
		expect(getProviderDefaultModelId("openai-native")).toBe(openAiNativeDefaultModelId)
		expect(getProviderDefaultModelId("openai-codex")).toBe(openAiCodexDefaultModelId)
		expect(openAiNativeModels["gpt-5.1-codex-max"]).toBeDefined()
		expect(openAiNativeModels["gpt-5.5"]).not.toHaveProperty("deprecated")
	})

	it.each(["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"] as const)(
		"keeps subscription pricing distinct for %s",
		(id) => {
			const model = openAiCodexModels[id]
			expect(model).toMatchObject({ inputPrice: 0, outputPrice: 0, supportsNativeTools: true })
			expect(model.contextWindow).toBe(id === "gpt-6.1-terra" || id === "gpt-6-luna" ? 400_000 : 872_000)
			expect((model.supportsReasoningEffort as readonly string[]).includes("none")).toBe(
				id === "gpt-6.1-terra" || id === "gpt-6-luna",
			)
		},
	)

	it("exposes the earlier subscription Astra with its own default context and capabilities", () => {
		expect(openAiCodexModels["gpt-6.2-astra"]).toMatchObject({
			contextWindow: 272_000,
			maxTokens: 128_000,
			inputPrice: 0,
			outputPrice: 0,
			supportsImages: true,
			supportsPromptCache: true,
			supportsNativeTools: true,
			defaultToolProtocol: "native",
			supportsTemperature: false,
			supportsReasoningEffort: ["low", "medium", "high", "xhigh"],
		})
		expect(openAiCodexModels["gpt-6.2-astra"].description).toContain("account and rollout")
	})

	it.each([
		[272_000, 262_000, 0.0562],
		[272_001, 262_001, 0.1074002],
		[300_000, 290_000, 0.113],
	])("prices mostly cached Sol input %i at the threshold and above", (input, cached, expected) => {
		const cost = calculateApiCostOpenAI(openAiNativeModels["gpt-6.2-sol"], input, 1000, 0, cached)
		expect(cost).toMatchObject({ totalInputTokens: input, totalOutputTokens: 1000 })
		expect(cost.totalCost).toBeCloseTo(expected, 9)
	})

	it("corrects the prior Sol context and limits deprecation to announced subscription retirements", () => {
		expect(openAiCodexModels["gpt-6.1-sol"].contextWindow).toBe(500_000)
		for (const id of ["gpt-5.6-sol", "gpt-5.6-terra"] as const) {
			expect(openAiCodexModels[id]).toMatchObject({ deprecated: true })
			expect(openAiCodexModels[id].banner).toContain("2026-12-02")
			expect(openAiCodexModels[id].banner).toContain("2026-12-23")
		}
		expect(openAiCodexModels["gpt-5.6-luna"]).not.toHaveProperty("deprecated")
		expect(openAiCodexModels["gpt-5.5"].banner).toContain("retired")
	})
})
