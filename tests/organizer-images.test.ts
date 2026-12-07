import { isRootLevelVaultPath, isVaultPathInFolder } from "../src/organizer-images";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

assertEqual(isRootLevelVaultPath("cover.png"), true, "A root image should be eligible for organization");
assertEqual(isRootLevelVaultPath("Assets/cover.png"), false, "An image in a folder should be skipped");
assertEqual(isRootLevelVaultPath("☁️ Infras/Assets/Mindset/cover.png"), false, "Nested asset images should be skipped");
assertEqual(isVaultPathInFolder("💻 Devs/Methodologies/SDD.md", "💻 Devs"), true, "Emoji-named source folders should match their notes");
assertEqual(isVaultPathInFolder("💻 Devs/Methodologies/SDD.md", "Devs"), false, "The previous folder name should not match emoji-named notes");

console.log("Organizer image tests passed.");
