// kilocode_change - new file
import * as vscode from "vscode"
import fs from "fs/promises"
import { ClineProvider } from "../src/core/webview/ClineProvider"
import { getTaskDirectoryPath } from "../src/utils/storage"
import { readApiMessages } from "../src/core/task-persistence/apiMessages"

vi.mock("../src/core/task/Task", () => ({ Task: vi.fn() }))
vi.mock("../src/utils/storage", () => ({
	getTaskDirectoryPath: vi.fn().mockResolvedValue("C:/storage/tasks/task"),
	getSettingsDirectoryPath: vi.fn().mockResolvedValue("C:/storage/settings"),
}))
vi.mock("../src/utils/fs", () => ({ fileExistsAtPath: vi.fn() }))
vi.mock("fs/promises", () => {
	const methods = { readFile: vi.fn(), unlink: vi.fn() }
	return { default: methods, ...methods }
})
import { fileExistsAtPath } from "../src/utils/fs"

// Exercise real provider methods without starting an extension/provider instance.
describe("task history reads", () => {
	let provider: any
	const history = [
		{ id: "parent", ts: 1, task: "real task", totalCost: 2, childIds: ["child", "missing"] },
		{ id: "child", ts: 2, task: "real child", totalCost: 3, status: "active" },
	]
	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(getTaskDirectoryPath).mockResolvedValue("C:/storage/tasks/task")
		provider = Object.create(ClineProvider.prototype)
		provider.getGlobalState = vi.fn(() => history)
		provider.contextProxy = { globalStorageUri: { fsPath: "C:/storage" } }
		provider.getCurrentTask = vi.fn()
		provider.createTaskWithHistoryItem = vi.fn()
		provider.postMessageToWebview = vi.fn()
		vi.mocked(fileExistsAtPath).mockResolvedValue(false)
		vi.mocked(fs.readFile).mockResolvedValue(JSON.stringify([{ role: "user", content: "real saved task" }]))
		vi.spyOn(vscode.window, "showErrorMessage").mockImplementation(vi.fn())
	})
	afterEach(() => vi.restoreAllMocks())

	it("aggregates metadata without requiring conversation files or notifying for absent descendants", async () => {
		const result = await provider.getTaskWithAggregatedCosts("parent")
		expect(result.aggregatedCosts.totalCost).toBe(5)
		expect(fileExistsAtPath).not.toHaveBeenCalled()
		expect(vscode.window.showErrorMessage).not.toHaveBeenCalled()
		expect(history).toHaveLength(2)
	})

	it("persists delegation metadata without loading the parent's transcript", async () => {
		provider.getCurrentTask.mockReturnValue({ taskId: "parent", flushPendingToolResultsToHistory: vi.fn() })
		provider.removeClineFromStack = vi.fn()
		provider.handleModeSwitch = vi.fn()
		provider.createTask = vi.fn().mockResolvedValue({ taskId: "child" })
		provider.updateTaskHistory = vi.fn()
		provider.emit = vi.fn()
		await provider.delegateParentAndOpenChild({
			parentTaskId: "parent",
			message: "child task",
			initialTodos: [],
			mode: "code",
		})
		expect(provider.updateTaskHistory).toHaveBeenCalledWith(
			expect.objectContaining({ id: "parent", status: "delegated", awaitingChildId: "child" }),
		)
		expect(fileExistsAtPath).not.toHaveBeenCalled()
		expect(vscode.window.showErrorMessage).not.toHaveBeenCalled()
	})

	it("switches to a real saved conversation", async () => {
		vi.mocked(fileExistsAtPath).mockResolvedValue(true)
		await provider.showTaskWithId("parent")
		expect(provider.createTaskWithHistoryItem).toHaveBeenCalledWith(history[0])
	})

	it("does not reopen or overwrite a parent with missing API history", async () => {
		await expect(
			provider.reopenParentFromDelegation({
				parentTaskId: "parent",
				childTaskId: "child",
				completionResultSummary: "done",
			}),
		).rejects.toThrow()
		expect(provider.createTaskWithHistoryItem).not.toHaveBeenCalled()
	})

	it("keeps genuinely missing saved transcripts strict and does not switch away", async () => {
		await expect(provider.showTaskWithId("parent")).rejects.toThrow()
		expect(provider.createTaskWithHistoryItem).not.toHaveBeenCalled()
		expect(history).toHaveLength(2)
	})

	it("does not load disk history when showing the current startup task", async () => {
		provider.getCurrentTask.mockReturnValue({ taskId: "parent" })
		await provider.showTaskWithId("parent")
		expect(fileExistsAtPath).not.toHaveBeenCalled()
	})

	it("opens a real legacy transcript without deleting it", async () => {
		vi.mocked(fileExistsAtPath).mockImplementation(async (file) => String(file).endsWith("claude_messages.json"))
		const result = await provider.getTaskWithId("parent")
		expect(result.apiConversationHistory).toEqual([{ role: "user", content: "real saved task" }])
		expect(fs.unlink).not.toHaveBeenCalled()
	})

	it("does not delete the only legacy transcript during a normal persistence read", async () => {
		vi.mocked(fileExistsAtPath).mockImplementation(async (file) => String(file).endsWith("claude_messages.json"))
		await readApiMessages({ taskId: "parent", globalStoragePath: "C:/storage" })
		expect(fs.unlink).not.toHaveBeenCalled()
	})

	it("rejects malformed saved history instead of inventing a conversation", async () => {
		vi.mocked(fileExistsAtPath).mockResolvedValue(true)
		vi.mocked(fs.readFile).mockResolvedValue("{}")
		await expect(provider.getTaskWithId("parent")).rejects.toThrow()
	})
})
