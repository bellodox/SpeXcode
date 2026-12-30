// kilocode_change - new file
import * as vscode from "vscode"
import { Task } from "../src/core/task/Task"
import { saveApiMessages } from "../src/core/task-persistence"

vi.mock("../src/core/task-persistence", () => ({
	saveApiMessages: vi.fn(),
	readApiMessages: vi.fn(),
	readTaskMessages: vi.fn(),
	saveTaskMessages: vi.fn(),
	taskMetadata: vi.fn(),
}))

describe("startup persistence ordering", () => {
	it("persists the actual initial text and images before publishing UI/history", async () => {
		let releaseSave!: () => void
		vi.mocked(saveApiMessages).mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					releaseSave = resolve
				}),
		)
		const task: any = Object.create(Task.prototype)
		task.taskId = "startup"
		task.globalStoragePath = "C:/storage"
		task.say = vi.fn().mockResolvedValue(undefined)
		task.initiateTaskLoop = vi.fn().mockResolvedValue(undefined)
		const postStateToWebview = vi.fn()
		task.providerRef = { deref: () => ({ postStateToWebview }) }
		const started = task.startTask("user supplied task")
		expect(task.say).not.toHaveBeenCalled()
		expect(postStateToWebview).not.toHaveBeenCalled()
		expect(saveApiMessages).toHaveBeenCalledWith(
			expect.objectContaining({
				messages: [{ role: "user", content: [{ type: "text", text: "<task>\nuser supplied task\n</task>" }] }],
			}),
		)
		releaseSave()
		await started
		expect(task.say).toHaveBeenCalledWith("text", "user supplied task", undefined)
		expect(task.initiateTaskLoop).toHaveBeenCalledOnce()
	})

	it("reports an initial persistence failure without publishing an empty task", async () => {
		vi.mocked(saveApiMessages).mockRejectedValue(new Error("disk unavailable"))
		const task: any = Object.create(Task.prototype)
		task.taskId = "startup"
		task.globalStoragePath = "C:/storage"
		task.say = vi.fn()
		task.initiateTaskLoop = vi.fn()
		const errorMessage = vi.spyOn(vscode.window, "showErrorMessage")
		await task.startTask("real task")
		expect(errorMessage).toHaveBeenCalledWith(expect.stringContaining("could not be saved"))
		expect(task.say).not.toHaveBeenCalled()
		expect(task.initiateTaskLoop).not.toHaveBeenCalled()
	})

	it("does not start an abandoned task after its initial save finishes", async () => {
		let releaseSave!: () => void
		vi.mocked(saveApiMessages).mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					releaseSave = resolve
				}),
		)
		const task: any = Object.create(Task.prototype)
		task.taskId = "startup"
		task.globalStoragePath = "C:/storage"
		task.say = vi.fn()
		task.initiateTaskLoop = vi.fn()
		const started = task.startTask("real task")
		task.abort = true
		releaseSave()
		await started
		expect(task.say).not.toHaveBeenCalled()
		expect(task.initiateTaskLoop).not.toHaveBeenCalled()
	})
})
