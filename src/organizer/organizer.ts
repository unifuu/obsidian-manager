import { App, Notice, TFile, getFrontMatterInfo, normalizePath, parseYaml } from "obsidian";
import { extractLinkPath, resolveNote } from "../shared/note-links";
import { isDevelopmentNoteType, planRootNoteMoves } from "./organizer-notes";
import { isRootLevelVaultPath, isVaultPathInFolder, timestampImageName } from "./organizer-images";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
const DEFAULT_ASSETS_FOLDER = "☁️ Infras/Assets";
const QUESTION_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Question.md";
const LEGACY_TOPIC_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Topic.md";

interface FolderMapping {
  noteFolder: string;
  targetFolder: string;
}

interface RelationMapping {
  property: string;
  targetFolder: string;
}


interface OrganizerSettings {
  coverField: string;
  folderMappings: FolderMapping[];
  embeddedImageFolderMappings: FolderMapping[];
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

function isImageFile(file: TFile | null): file is TFile {
  return file !== null && IMAGE_EXTENSIONS.has(file.extension.toLowerCase());
}

export class Organizer {
  private static readonly activeRuns = new WeakSet<App>();

  constructor(private app: App, private settings: OrganizerSettings) {}

  async organizeFiles(): Promise<void> {
    if (Organizer.activeRuns.has(this.app)) return;
    Organizer.activeRuns.add(this.app);
    try {
      const markdownFiles = this.app.vault.getMarkdownFiles();
      const moves: string[] = [];
      const errors: string[] = [];
      await this.organizeRootNotes(markdownFiles, moves, errors);
      await this.organizeRootImages(markdownFiles, moves, errors);

      const detail = moves.length ? `\n${moves.map((move) => `• ${move}`).join("\n")}` : "";
      new Notice(`Obsidian Manager moved ${moves.length} file(s).${detail}`, 8000);
      if (errors.length) console.error("Obsidian Manager organization errors:", errors);
    } finally {
      Organizer.activeRuns.delete(this.app);
    }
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
      }),
      (note) => isDevelopmentNoteType(this.app.metadataCache.getFileCache(note)?.frontmatter?.type)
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

  private async organizeRootImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    const images = this.app.vault.getRoot().children.filter((file): file is TFile => file instanceof TFile && isImageFile(file));
    if (!images.length) return;
    const destinations = new Map<TFile, string>();
    this.planEmbeddedImages(files, destinations);
    this.planCoverImages(files, destinations);
    const names = new Set(this.app.vault.getFiles().map(file => file.name.toLowerCase()));
    for (const image of images) {
      if (!isRootLevelVaultPath(image.path)) continue;
      const timestamp = image.stat.ctime || image.stat.mtime || Date.now();
      const name = timestampImageName(timestamp, image.extension);
      await this.moveFile(image, destinations.get(image) ?? DEFAULT_ASSETS_FOLDER, moves, errors, name, names);
    }
  }

  private planEmbeddedImages(files: TFile[], destinations: Map<TFile, string>): void {
    for (const mapping of this.settings.embeddedImageFolderMappings) {
      if (!mapping.noteFolder.trim() || !mapping.targetFolder.trim()) continue;
      for (const note of files.filter((file) => isVaultPathInFolder(file.path, mapping.noteFolder))) {
        for (const embed of this.app.metadataCache.getFileCache(note)?.embeds ?? []) {
          const image = this.app.metadataCache.getFirstLinkpathDest(embed.link, note.path);
          if (isImageFile(image) && isRootLevelVaultPath(image.path) && !destinations.has(image)) {
            destinations.set(image, mapping.targetFolder);
          }
        }
      }
    }
  }

  private planCoverImages(files: TFile[], destinations: Map<TFile, string>): void {
    for (const note of files) {
      const mapping = this.settings.folderMappings.find((item) =>
        !item.noteFolder || note.path.startsWith(`${item.noteFolder.replace(/\/$/, "")}/`));
      if (!mapping?.targetFolder) continue;
      const coverPath = extractLinkPath(this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.settings.coverField]);
      if (!coverPath || /^(https?:|data:)/i.test(coverPath)) continue;
      const cover = this.app.metadataCache.getFirstLinkpathDest(coverPath, note.path);
      if (!(cover instanceof TFile) || !isImageFile(cover)) continue;
      if (isRootLevelVaultPath(cover.path) && !destinations.has(cover)) destinations.set(cover, mapping.targetFolder);
    }
  }

  private async moveFile(
    file: TFile, targetFolder: string, moves: string[], errors: string[], name = file.name, reservedNames?: Set<string>
  ): Promise<void> {
    try {
      await this.ensureFolder(targetFolder);
      const originalName = file.name;
      const targetPath = this.nonCollidingPath(targetFolder, name, reservedNames);
      if (targetPath === file.path) return;
      await this.app.fileManager.renameFile(file, targetPath);
      reservedNames?.add(file.name.toLowerCase());
      moves.push(`${originalName} → ${targetPath}`);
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

  private nonCollidingPath(folder: string, name: string, reservedNames?: ReadonlySet<string>): string {
    const extensionIndex = name.lastIndexOf(".");
    const base = extensionIndex === -1 ? name : name.slice(0, extensionIndex);
    const extension = extensionIndex === -1 ? "" : name.slice(extensionIndex);
    let filename = name;
    let candidate = normalizePath(`${folder}/${filename}`);
    for (let index = 1; reservedNames?.has(filename.toLowerCase()) || this.app.vault.getAbstractFileByPath(candidate); index++) {
      filename = `${base}-${index}${extension}`;
      candidate = normalizePath(`${folder}/${filename}`);
    }
    return candidate;
  }
}
