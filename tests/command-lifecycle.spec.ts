// kilocode_change - new file
import * as vscode from "vscode"
import { executeCommandInTerminal, executeCommandTool } from "../src/core/tools/ExecuteCommandTool"
import { TerminalRegistry } from "../src/integrations/terminal/TerminalRegistry"
import { Task } from "../src/core/task/Task"

vi.mock("../src/core/task/Task")
vi.mock("../src/integrations/terminal/TerminalRegistry")
vi.mock("fs/promises", () => ({ default: { access: vi.fn().mockResolvedValue(undefined) } }))
vi.mock("../packages/telemetry/src/index.ts", () => ({
	TelemetryService: { instance: { captureShellIntegrationError: vi.fn() } },
}))

// A command can remain pending indefinitely when a descendant retains its pipes.
describe("command workflow lifecycle", () => {
	let task: any
	let terminal: any
	let process: any
	let callbacks: any
	let resolveProcess: () => void

	beforeEach(() => {
		vi.useFakeTimers()
		vi.clearAllMocks()
		vi.spyOn(vscode.workspace, "getConfiguration").mockReturnValue({
			get: (_key: string, fallback: unknown) => fallback,
		} as any)
		process = Object.assign(
			new Promise<void>((resolve) => {
				resolveProcess = resolve
			}),
			{
				continue: vi.fn(() => resolveProcess()),
				abort: vi.fn(),
			},
		)
		terminal = {
			runCommand: vi.fn((_command, handlers) => {
				callbacks = handlers
				return process
			}),
			getCurrentWorkingDirectory: () => "C:/workspace",
		}
		vi.mocked(TerminalRegistry.getOrCreateTerminal).mockResolvedValue(terminal)
		task = {
			cwd: "C:/workspace",
			taskId: "task",
			say: vi.fn().mockResolvedValue(undefined),
			ask: vi.fn(() => new Promise(() => {})),
			supersedePendingAsk: vi.fn(),
			providerRef: {
				deref: () => ({
					getState: async () => ({ terminalShellIntegrationDisabled: false }),
					postMessageToWebview: vi.fn(),
				}),
			},
		}
	})

	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
	})

	it.each([true, false])(
		"automatically detaches an indefinite wait without killing or reporting success (execa=%s)",
		async (execa) => {
			const resultPromise = executeCommandInTerminal(task, {
				executionId: "execution",
				command: "external.exe",
				terminalShellIntegrationDisabled: execa,
			})
			await vi.advanceTimersByTimeAsync(1)
			callbacks.onLine("available output\n", process)
			await vi.advanceTimersByTimeAsync(120_100)
			expect(process.continue).toHaveBeenCalledOnce()
			expect(process.abort).not.toHaveBeenCalled()
			const result = await resultPromise
			expect(result[1]).toContain("available output")
			expect(result[1]).toContain("Do not re-run")
			expect(result[1]).not.toContain("Exit code: 0")
			expect(task.terminalProcess).toBe(process)
			expect(task.supersedePendingAsk).toHaveBeenCalledOnce()
			expect(vi.getTimerCount()).toBe(0)
		},
	)

	it("preserves a positive configured timeout beyond the automatic continue interval", async () => {
		const resultPromise = executeCommandInTerminal(task, {
			executionId: "execution",
			command: "slow",
			commandExecutionTimeout: 180_000,
		})
		await vi.advanceTimersByTimeAsync(120_001)
		expect(process.continue).not.toHaveBeenCalled()
		expect(process.abort).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(60_000)
		const result = await resultPromise
		expect(process.abort).toHaveBeenCalledOnce()
		expect(result[1]).toContain("termination was requested")
		expect(result[1]).not.toContain("was terminated")
		expect(vi.getTimerCount()).toBe(0)
	})

	it("disposes the wait timer and command-output ask on manual Continue", async () => {
		const resultPromise = executeCommandInTerminal(task, { executionId: "execution", command: "slow" })
		await vi.advanceTimersByTimeAsync(1)
		callbacks.onLine("output\n", process)
		process.continue()
		await vi.advanceTimersByTimeAsync(100)
		await resultPromise
		expect(task.terminalProcess).toBe(process)
		expect(task.supersedePendingAsk).toHaveBeenCalledOnce()
		expect(vi.getTimerCount()).toBe(0)
	})

	it("does not re-run a command whose shell integration fails after submission", async () => {
		terminal.runCommand.mockImplementation((_command: string, handlers: any) => {
			handlers.onNoShellIntegration("stream never arrived")
			return Promise.resolve()
		})
		const pushToolResult = vi.fn()
		const execution = executeCommandTool.execute({ command: "external.exe" }, task as Task, {
			askApproval: vi.fn().mockResolvedValue(true),
			pushToolResult,
			handleError: vi.fn(),
			removeClosingTag: vi.fn(),
			toolProtocol: "xml",
		})
		await vi.advanceTimersByTimeAsync(100)
		await execution
		expect(terminal.runCommand).toHaveBeenCalledOnce()
		expect(pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Do not re-run"))
	})

	it("reads the compatibility configuration namespace rather than the package identity", async () => {
		const config = vi.spyOn(vscode.workspace, "getConfiguration")
		terminal.runCommand.mockReturnValue(Promise.resolve())
		const execution = executeCommandTool.execute({ command: "echo done" }, task as Task, {
			askApproval: vi.fn().mockResolvedValue(true),
			pushToolResult: vi.fn(),
			handleError: vi.fn(),
			removeClosingTag: vi.fn(),
			toolProtocol: "xml",
		})
		await vi.advanceTimersByTimeAsync(100)
		await execution
		expect(config).toHaveBeenCalledWith("kilo-code")
	})
})
