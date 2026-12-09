import { App, Notice, TFile, getFrontMatterInfo, normalizePath, parseYaml } from "obsidian";
import { extractLinkPath, resolveNote } from "../shared/note-links";
import { planRootNoteMoves } from "./organizer-notes";
import { isRootLevelVaultPath, isVaultPathInFolder } from "./organizer-images";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
const QUESTION_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Question.md";
const LEGACY_TOPIC_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Topic.md";

interface FolderMapping {
  noteFolder: string;
  targetFolder: string;
}

const EMBEDDED_IMAGE_FOLDER_MAPPINGS: readonly FolderMapping[] = [
  { noteFolder: "🍵 Mindset", targetFolder: "☁️ Infras/Assets/Mindset" },
  { noteFolder: "Clips", targetFolder: "☁️ Infras/Assets/Clips" },
  { noteFolder: "💻 Devs", targetFolder: "☁️ Infras/Assets/Devs" },
  { noteFolder: "Games", targetFolder: "☁️ Infras/Assets/Games" },
  { noteFolder: "Animes", targetFolder: "☁️ Infras/Assets/Animes" },
  { noteFolder: "Journals", targetFolder: "☁️ Infras/Assets/Journals" },
  { noteFolder: "Books", targetFolder: "☁️ Infras/Assets/Books" }
];

interface RelationMapping {
  property: string;
  targetFolder: string;
}


interface OrganizerSettings {
  coverField: string;
  folderMappings: FolderMapping[];
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

function isImageFile(file: TFile | null): file is TFile {
  return file !== null && IMAGE_EXTENSIONS.has(file.extension.toLowerCase());
}

export class Organizer {
  constructor(private app: App, private settings: OrganizerSettings) {}

  async organizeFiles(): Promise<void> {
    const markdownFiles = this.app.vault.getMarkdownFiles();
    const moves: string[] = [];
    const errors: string[] = [];
    await this.organizeRootNotes(markdownFiles, moves, errors);
    await this.organizeEmbeddedImages(markdownFiles, moves, errors);
    await this.organizeCoverImages(markdownFiles, moves, errors);

    const detail = moves.length ? `\n${moves.map((move) => `• ${move}`).join("\n")}` : "";
    new Notice(`Obsidian Manager moved ${moves.length} file(s).${detail}`, 8000);
    if (errors.length) console.error("Obsidian Manager organization errors:", errors);
  }

  private async organizeRootNotes(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    const plan = planRootNoteMoves(
      files.filter((file) => isRootLevelVaultPath(file.path)),
      this.settings,
      (property, note) => files.some((source) => {
        if (source === note) return false;
        const value = this.app.metadataCache.getFileCache(source)?.frontmatter?.[property];
        return (Array.isArray(value) ? value : [value]).some((item) => {
          const path = extractLinkPath(item);
          return path !== null && resolveNote(this.app, path, source.path) === note;
        });
      })
    );
    for (const { note, category, targetFolder } of plan) {
      if (!targetFolder) continue;
      await this.moveFile(note, targetFolder, moves, errors);
      if (category === "question" && !isRootLevelVaultPath(note.path)) {
        await this.insertQuestionTemplate(note, errors);
      }
    }
  }

  private async insertQuestionTemplate(file: TFile, errors: string[]): Promise<void> {
    try {
      const template = this.app.vault.getAbstractFileByPath(QUESTION_NOTE_TEMPLATE_PATH)
        ?? this.app.vault.getAbstractFileByPath(LEGACY_TOPIC_NOTE_TEMPLATE_PATH);
      if (!(template instanceof TFile)) {
        errors.push(`${file.path}: question template ${QUESTION_NOTE_TEMPLATE_PATH} was not found.`);
        return;
      }
      const templateContent = await this.app.vault.read(template);
      const templateInfo = getFrontMatterInfo(templateContent);
      if (templateInfo.exists) {
        const templateFrontmatter = parseYaml(templateInfo.frontmatter);
        if (templateFrontmatter && typeof templateFrontmatter === "object" && !Array.isArray(templateFrontmatter)) {
          await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
            for (const [key, value] of Object.entries(templateFrontmatter)) {
              if (frontmatter[key] === undefined) frontmatter[key] = value;
            }
          });
        }
      }
      const templateBody = templateContent.slice(templateInfo.contentStart).trim();
      if (!templateBody) return;
      await this.app.vault.process(file, (content) => {
        const separator = content.trim() ? "\n\n" : "";
        return `${content.replace(/\s*$/, "")}${separator}${templateBody}\n`;
      });
    } catch (error) {
      errors.push(`${file.path}: could not insert question template: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async organizeEmbeddedImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    for (const mapping of EMBEDDED_IMAGE_FOLDER_MAPPINGS) {
      const images = new Set<TFile>();
      for (const note of files.filter((file) => isVaultPathInFolder(file.path, mapping.noteFolder))) {
        for (const embed of this.app.metadataCache.getFileCache(note)?.embeds ?? []) {
          const image = this.app.metadataCache.getFirstLinkpathDest(embed.link, note.path);
          if (isImageFile(image) && isRootLevelVaultPath(image.path)) images.add(image);
        }
      }
      for (const image of images) await this.moveFile(image, mapping.targetFolder, moves, errors);
    }
  }

  private async organizeCoverImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    for (const note of files) {
      const mapping = this.settings.folderMappings.find((item) =>
        !item.noteFolder || note.path.startsWith(`${item.noteFolder.replace(/\/$/, "")}/`));
      if (!mapping?.targetFolder) continue;
      const coverPath = extractLinkPath(this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.settings.coverField]);
      if (!coverPath || /^(https?:|data:)/i.test(coverPath)) continue;
      const cover = this.app.metadataCache.getFirstLinkpathDest(coverPath, note.path);
      if (!(cover instanceof TFile) || !isImageFile(cover)) continue;
      if (!isRootLevelVaultPath(cover.path)) continue;
      await this.moveFile(cover, mapping.targetFolder, moves, errors);
    }
  }

  private async moveFile(file: TFile, targetFolder: string, moves: string[], errors: string[]): Promise<void> {
    try {
      await this.ensureFolder(targetFolder);
      const targetPath = this.nonCollidingPath(targetFolder, file.name);
      if (targetPath === file.path) return;
      await this.app.fileManager.renameFile(file, targetPath);
      moves.push(`${file.name} → ${targetPath}`);
    } catch (error) {
      errors.push(`${file.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async ensureFolder(path: string): Promise<void> {
    let current = "";
    for (const part of normalizePath(path).split("/").filter(Boolean)) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) await this.app.vault.createFolder(current).catch(() => undefined);
    }
  }

  private nonCollidingPath(folder: string, name: string): string {
    const extensionIndex = name.lastIndexOf(".");
    const base = extensionIndex === -1 ? name : name.slice(0, extensionIndex);
    const extension = extensionIndex === -1 ? "" : name.slice(extensionIndex);
    let candidate = normalizePath(`${folder}/${name}`);
    for (let index = 1; this.app.vault.getAbstractFileByPath(candidate); index++) {
      candidate = normalizePath(`${folder}/${base}-${index}${extension}`);
    }
    return candidate;
  }
}
