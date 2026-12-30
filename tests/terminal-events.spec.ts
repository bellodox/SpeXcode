// kilocode_change - new file
import * as vscode from "vscode"
import { Terminal } from "../src/integrations/terminal/Terminal"
import { TerminalProcess } from "../src/integrations/terminal/TerminalProcess"
import { TerminalRegistry } from "../src/integrations/terminal/TerminalRegistry"
import { getEnvironmentDetails } from "../src/core/environment/getEnvironmentDetails"

vi.mock("../src/core/task/Task")
vi.mock("../src/api/providers/openrouter", () => ({ OpenRouterHandler: class {} }))
vi.mock("../src/api/providers/native-ollama", () => ({ NativeOllamaHandler: class {} }))
vi.mock("../src/shared/modes", () => ({
	defaultModeSlug: "code",
	getFullModeDetails: vi.fn().mockResolvedValue({ slug: "code", name: "Code" }),
}))

const handlers = vi.hoisted(() => ({ start: undefined as any, end: undefined as any, close: undefined as any }))
vi.mock("vscode", async (original) => {
	const actual = await original<any>()
	return {
		...actual,
		window: {
			...actual.window,
			visibleTextEditors: [],
			tabGroups: { all: [] },
			onDidStartTerminalShellExecution: vi.fn((fn) => {
				handlers.start = fn
				return { dispose() {} }
			}),
			onDidEndTerminalShellExecution: vi.fn((fn) => {
				handlers.end = fn
				return { dispose() {} }
			}),
			onDidCloseTerminal: vi.fn((fn) => {
				handlers.close = fn
				return { dispose() {} }
			}),
		},
	}
})

describe("terminal execution events", () => {
	let terminal: Terminal
	let process: TerminalProcess
	let execution: any
	beforeEach(() => {
		vi.useFakeTimers()
		const state = TerminalRegistry as any
		state.terminals = []
		state.isInitialized = false
		TerminalRegistry.initialize()
		execution = { read: vi.fn() }
		const vsceTerminal = { shellIntegration: { executeCommand: vi.fn(() => execution) }, sendText: vi.fn() } as any
		terminal = new Terminal(1, vsceTerminal, "C:/workspace")
		process = new TerminalProcess(terminal)
		terminal.process = process
		terminal.busy = true
		state.terminals.push(terminal)
	})
	afterEach(() => {
		TerminalRegistry.cleanup()
		vi.useRealTimers()
	})

	it("accepts an execution end before its start event and ignores unrelated executions", async () => {
		const onExit = vi.fn()
		process.on("shell_execution_complete", onExit)
		const running = process.run("external.exe")
		execution.read.mockReturnValue((async function* () {})())
		await handlers.end({ terminal: terminal.terminal, execution: {}, exitCode: 0 })
		expect(onExit).not.toHaveBeenCalled()
		await handlers.end({ terminal: terminal.terminal, execution, exitCode: 7 })
		await running
		expect(onExit).toHaveBeenCalledExactlyOnceWith({ exitCode: 7 })
		await handlers.start({ terminal: terminal.terminal, execution })
		expect(terminal.busy).toBe(false)
		expect(terminal.running).toBe(false)
		expect(await TerminalRegistry.getOrCreateTerminal("C:/workspace")).toBe(terminal)
		expect(vi.getTimerCount()).toBe(0)
	})

	it.each([false, true])(
		"archives detached late output once after drain for environment retrieval (reuse first=%s)",
		async (reuseFirst) => {
			let deliverChunk: (chunk: IteratorResult<string>) => void = () => {}
			const stream = {
				[Symbol.asyncIterator]() {
					return {
						next: () => new Promise<IteratorResult<string>>((resolve) => (deliverChunk = resolve)),
					}
				},
			}
			execution.read.mockReturnValue(stream)
			const onExit = vi.fn()
			process.on("shell_execution_complete", onExit)
			const running = process.run("external.exe")
			await handlers.start({ terminal: terminal.terminal, execution })
			await vi.advanceTimersByTimeAsync(1)
			process.continue()
			await handlers.end({ terminal: terminal.terminal, execution, exitCode: 0 })
			expect(terminal.busy).toBe(true)
			expect(TerminalRegistry.getTerminals(false)).not.toContain(terminal)
			expect(terminal.getProcessesWithOutput()).toEqual([])
			await handlers.start({ terminal: terminal.terminal, execution })
			expect(terminal.running).toBe(false)
			expect(terminal.busy).toBe(true)
			deliverChunk({ done: false, value: "\x1b]633;C\x07late detached output" })
			await vi.advanceTimersByTimeAsync(1_000)
			await running
			expect(terminal.getProcessesWithOutput()).toEqual([process])
			await handlers.end({ terminal: terminal.terminal, execution, exitCode: 0 })
			expect(onExit).toHaveBeenCalledOnce()
			expect(terminal.busy).toBe(false)
			expect(terminal.running).toBe(false)
			expect(terminal.getProcessesWithOutput()).toEqual([process])
			expect(terminal.process).toBeUndefined()
			if (reuseFirst) {
				expect(await TerminalRegistry.getOrCreateTerminal("C:/workspace")).toBe(terminal)
				terminal.process = new TerminalProcess(terminal)
			}
			const task = {
				cwd: "C:/workspace",
				taskId: "task",
				providerRef: { deref: () => ({ getState: async () => ({ includeCurrentCost: false }) }) },
				fileContextTracker: { getAndClearRecentlyModifiedFiles: () => [] },
				api: { getModel: () => ({ id: "test-model", info: {} }) },
				browserSession: { isSessionActive: () => false },
			} as any
			if (reuseFirst) terminal.taskId = task.taskId
			const details = await getEnvironmentDetails(task)
			expect(details).toContain("# Inactive Terminals with Completed Process Output")
			expect(details).toContain("Command: `external.exe`\nlate detached output")
			expect(terminal.getProcessesWithOutput()).toEqual([])
			expect(await getEnvironmentDetails(task)).not.toContain("late detached output")
			expect(await TerminalRegistry.getOrCreateTerminal("C:/workspace")).toBe(terminal)
			expect(vi.getTimerCount()).toBe(0)
		},
	)

	it("does not retire or release a replacement process when an older process completes", () => {
		const replacement = new TerminalProcess(terminal)
		terminal.process = replacement
		terminal.busy = true
		terminal.running = true
		process.emit("completed", "old output")
		expect(terminal.process).toBe(replacement)
		expect(terminal.busy).toBe(true)
		expect(terminal.running).toBe(true)
		expect(terminal.completedProcesses).toEqual([])
	})

	it("settles a closed terminal even though VS Code already set exitStatus", async () => {
		const onExit = vi.fn()
		const onContinue = vi.fn()
		process.on("shell_execution_complete", onExit)
		process.on("continue", onContinue)
		;(terminal.terminal as any).exitStatus = { code: 0 }
		handlers.close(terminal.terminal)
		expect(onExit).toHaveBeenCalledWith({ exitCode: undefined })
		expect(onContinue).toHaveBeenCalledOnce()
		expect(terminal.busy).toBe(false)
	})

	it("finishes after an observed exit even when the stream never closes", async () => {
		const completed = vi.fn()
		process.on("completed", completed)
		const stream = {
			[Symbol.asyncIterator]() {
				let first = true
				return {
					next: () => {
						if (first) {
							first = false
							return Promise.resolve({ done: false, value: "\x1b]633;C\x07real output\n" })
						}
						return new Promise<IteratorResult<string>>(() => {})
					},
				}
			},
		}
		const running = process.run("external.exe")
		process.emit("stream_available", stream)
		await vi.advanceTimersByTimeAsync(1)
		await handlers.end({ terminal: terminal.terminal, execution, exitCode: 0 })
		await vi.advanceTimersByTimeAsync(1_000)
		await running
		expect(completed).toHaveBeenCalledWith("real output\n")
		expect(terminal.busy).toBe(false)
		expect(vi.getTimerCount()).toBe(0)
	})

	it("settles exit-before-stream without keeping a startup or drain timer", async () => {
		const running = process.run("external.exe")
		await handlers.end({ terminal: terminal.terminal, execution, exitCode: 0 })
		await vi.advanceTimersByTimeAsync(1_001)
		await running
		expect(vi.getTimerCount()).toBe(0)
	})
})
