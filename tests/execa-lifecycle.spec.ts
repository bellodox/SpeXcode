// kilocode_change - new file
import { ExecaTerminalProcess } from "../src/integrations/terminal/ExecaTerminalProcess"

const mocks = vi.hoisted(() => ({ subprocess: undefined as any }))
vi.mock("../src/node_modules/execa/index.js", () => ({
	execa: vi.fn(() => () => mocks.subprocess),
	ExecaError: class ExecaError extends Error {},
}))
vi.mock("../src/node_modules/ps-list/index.js", () => ({ default: vi.fn(() => new Promise(() => {})) }))
import { ExecaError } from "../src/node_modules/execa/index.js"

describe("Execa lifecycle", () => {
	beforeEach(() => vi.useFakeTimers())
	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
	})

	it("releases cancellation even when stream and PID discovery never settle", async () => {
		mocks.subprocess = {
			pid: 12345,
			kill: vi.fn(),
			iterable: () => ({ [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }) }),
		}
		const terminal: any = { getCurrentWorkingDirectory: () => "C:/workspace", setActiveStream: vi.fn() }
		const process = new ExecaTerminalProcess(terminal)
		const continued = vi.fn()
		const exited = vi.fn()
		process.on("continue", continued)
		process.on("shell_execution_complete", exited)
		process.run("external.exe")
		await vi.advanceTimersByTimeAsync(100)
		vi.spyOn(global.process, "kill").mockReturnValue(true)
		process.abort()
		expect(mocks.subprocess.kill).toHaveBeenCalledWith("SIGKILL")
		expect(continued).toHaveBeenCalledOnce()
		expect(exited).not.toHaveBeenCalled()
	})

	it("does not report success for a signalled process without an exit code", async () => {
		const error = Object.assign(new ExecaError("killed"), { signal: "SIGTERM", exitCode: undefined })
		mocks.subprocess = {
			iterable: () =>
				(async function* () {
					throw error
				})(),
		}
		const terminal: any = { getCurrentWorkingDirectory: () => "C:/workspace", setActiveStream: vi.fn() }
		const process = new ExecaTerminalProcess(terminal)
		const exited = vi.fn()
		process.on("shell_execution_complete", exited)
		await process.run("external.exe")
		expect(exited).toHaveBeenCalledWith({ exitCode: undefined, signalName: "SIGTERM" })
		expect(vi.getTimerCount()).toBe(0)
	})
})
