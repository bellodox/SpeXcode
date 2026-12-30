// kilocode_change - new file
import * as vscode from "vscode"
import { contributes } from "../src/package.json"
import { getStorageBasePath, getStorageBasePathSync, promptForCustomStoragePath } from "../src/utils/storage"

vi.mock("vscode", async (original) => {
	const actual = await original<any>()
	return { ...actual, ConfigurationTarget: { Global: 1 }, window: { ...actual.window, showInputBox: vi.fn() } }
})

vi.mock("fs/promises", () => ({
	mkdir: vi.fn().mockResolvedValue(undefined),
	access: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("fs", () => ({
	constants: { R_OK: 4, W_OK: 2, X_OK: 1 },
	mkdirSync: vi.fn(),
	writeFileSync: vi.fn(),
	rmSync: vi.fn(),
}))

describe("storage configuration namespace", () => {
	beforeEach(() => vi.clearAllMocks())
	afterEach(() => vi.restoreAllMocks())

	it("restricts the custom storage path to machine settings, disallowing workspace overrides", () => {
		const setting = contributes.configuration.properties["kilo-code.customStoragePath"]
		expect(setting).toHaveProperty("scope", "machine")
	})

	it("reads the existing custom path for async and sync consumers", async () => {
		const config = vi.spyOn(vscode.workspace, "getConfiguration").mockImplementation(
			(section) =>
				({
					get: (_key: string, fallback: string) => (section === "kilo-code" ? "C:/custom-storage" : fallback),
				}) as any,
		)
		expect(await getStorageBasePath("C:/default")).toBe("C:/custom-storage")
		expect(getStorageBasePathSync("C:/default")).toBe("C:/custom-storage")
		expect(config).toHaveBeenCalledWith("kilo-code")
	})

	it("updates the same declared setting used by readers", async () => {
		const update = vi.fn()
		const config = vi.spyOn(vscode.workspace, "getConfiguration").mockReturnValue({ get: () => "", update } as any)
		vi.spyOn(vscode.window, "showInputBox").mockResolvedValue("")
		await promptForCustomStoragePath()
		expect(config).toHaveBeenCalledWith("kilo-code")
		expect(update).toHaveBeenCalledWith("customStoragePath", "", vscode.ConfigurationTarget.Global)
	})
})
