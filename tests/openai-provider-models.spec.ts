// kilocode_change - new file
import { OpenAiNativeHandler } from "../src/api/providers/openai-native"
import { OpenAiCodexHandler } from "../src/api/providers/openai-codex"
import { openAiCodexOAuthManager } from "../src/integrations/openai-codex/oauth"
import type { ApiHandlerOptions } from "../src/shared/api"
import type { ApiStreamChunk } from "../src/api/transform/stream"

afterEach(() => vi.restoreAllMocks())

describe.each([
	["API", OpenAiNativeHandler],
	["subscription", OpenAiCodexHandler],
] as const)("OpenAI %s model requests", (provider, Handler) => {
	it.each(["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"] as const)(
		"routes %s through Responses with capability-safe parameters",
		async (apiModelId) => {
			vi.spyOn(openAiCodexOAuthManager, "getAccessToken").mockResolvedValue("test-token")
			vi.spyOn(openAiCodexOAuthManager, "getAccountId").mockResolvedValue("test-account")
			const handler = new Handler({
				apiModelId,
				openAiNativeApiKey: "test-key",
				reasoningEffort: "none",
				openAiNativeServiceTier: "flex",
			})
			const create = vi.fn().mockResolvedValue({
				async *[Symbol.asyncIterator]() {
					yield { type: "response.output_text.delta", delta: "ok" }
					yield {
						type: "response.output_item.done",
						item: { type: "message", content: [{ type: "output_text", text: "ok" }] },
					}
				},
			})
			Object.assign(handler, { client: { responses: { create } } })
			const chunks = []
			for await (const chunk of handler.createMessage("system", [{ role: "user", content: "hello" }])) {
				chunks.push(chunk)
			}
			expect(handler.getModel().id).toBe(apiModelId)
			expect(chunks).toContainEqual({ type: "text", text: "ok" })
			const body = create.mock.calls[0][0]
			expect(body.model).toBe(apiModelId)
			expect(body.temperature).toBeUndefined()
			expect(body.text?.verbosity).toBeUndefined()
			expect(body.service_tier).toBeUndefined()
			expect(body.prompt_cache_retention).toBeUndefined()
			if (apiModelId === "gpt-6.1-terra" || apiModelId === "gpt-6-luna") {
				expect(body.reasoning?.effort).toBe("none")
			} else {
				expect(body.reasoning?.effort).not.toBe("none")
			}
			if (provider === "subscription") expect(body.max_output_tokens).toBeUndefined()
		},
	)

	it.each([
		["gpt-6.2-sol", "minimal", undefined],
		["gpt-6.2-sol", "none", undefined],
		["gpt-6.2-sol", "low", "low"],
		["gpt-6.2-sol", "medium", "medium"],
		["gpt-6.2-sol", "high", "high"],
		["gpt-6.2-sol", "xhigh", "xhigh"],
		["gpt-6.2-sol", "disable", undefined],
		["gpt-6.2-sol", undefined, "medium"],
		["gpt-6.1-terra", "none", "none"],
		["gpt-6-luna", "none", "none"],
		["gpt-6-luna", "disable", undefined],
		["gpt-5", "minimal", "minimal"],
	] as const)("validates %s effort %s for streaming and prompt requests", async (apiModelId, effort, expected) => {
		vi.spyOn(openAiCodexOAuthManager, "getAccessToken").mockResolvedValue("test-token")
		vi.spyOn(openAiCodexOAuthManager, "getAccountId").mockResolvedValue("test-account")
		const options: ApiHandlerOptions = {
			apiModelId,
			reasoningEffort: effort,
			openAiNativeApiKey: "test-key",
		}
		const handler = new Handler(options)
		const create = vi.fn().mockResolvedValue({ async *[Symbol.asyncIterator]() {} })
		Object.assign(handler, { client: { responses: { create } } })
		for await (const _chunk of handler.createMessage("system", [{ role: "user", content: "hello" }])) {
			// Consume the request stream.
		}
		expect(create.mock.calls[0][0].reasoning?.effort).toBe(expected)
		if (handler instanceof OpenAiNativeHandler) {
			create.mockResolvedValue({ output: [] })
			await handler.completePrompt("hello")
			expect(create.mock.calls[1][0].reasoning?.effort).toBe(expected)
		}
		expect(options.reasoningEffort).toBe(effort)
	})

	it.each([undefined, true] as const)("preserves legacy efforts without an explicit list (%s)", (supported) => {
		const handler = new Handler({ reasoningEffort: "high" })
		const model = handler.getModel()
		expect(
			(handler as any).getReasoningEffort({
				...model,
				info: { ...model.info, supportsReasoningEffort: supported },
			}),
		).toBe("high")
	})

	it("uses Sol only for missing or unknown selections, preserving explicit older IDs", () => {
		expect(new Handler({}).getModel().id).toBe("gpt-6.2-sol")
		expect(new Handler({ apiModelId: "unknown" }).getModel().id).toBe("gpt-6.2-sol")
		expect(new Handler({ apiModelId: "gpt-5.5" }).getModel().id).toBe("gpt-5.5")
	})
})

describe("OpenAI native effective service-tier accounting", () => {
	it.each([
		["gpt-6.2-sol", "flex", undefined, undefined, 0.113],
		["gpt-6.2-sol", "default", undefined, "default", 0.113],
		["gpt-6.2-sol", undefined, undefined, undefined, 0.113],
		["gpt-5.4", "flex", undefined, "flex", 0.0725],
		["gpt-5.4", "priority", undefined, "priority", 0.225],
		["gpt-5.4", "flex", "priority", "flex", 0.225],
	] as const)("accounts for %s saved %s returned %s", async (apiModelId, savedTier, returnedTier, sentTier, cost) => {
		const handler = new OpenAiNativeHandler({ apiModelId, openAiNativeServiceTier: savedTier })
		const create = vi.fn().mockImplementation(async () => ({
			async *[Symbol.asyncIterator]() {
				yield {
					type: "response.completed",
					response: {
						...(returnedTier ? { service_tier: returnedTier } : {}),
						usage: {
							input_tokens: 300_000,
							input_tokens_details: { cached_tokens: 290_000 },
							output_tokens: 1000,
						},
					},
				}
			},
		}))
		Object.assign(handler, { client: { responses: { create } } })
		// Repeated requests must preserve effective tier accounting.
		for (let request = 0; request < 2; request++) {
			const chunks: ApiStreamChunk[] = []
			for await (const chunk of handler.createMessage("system", [{ role: "user", content: "hello" }])) {
				chunks.push(chunk)
			}
			expect(create.mock.calls[request][0].service_tier).toBe(sentTier)
			const usage = chunks.find((chunk) => chunk.type === "usage")
			expect(usage?.totalCost).toBeCloseTo(cost, 9)
		}
	})
})
