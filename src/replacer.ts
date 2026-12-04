import { App, EditorPosition } from "obsidian";
export type Notify = (msg: string) => void;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildGroupRegex(raw: string): RegExp {
  return new RegExp(escapeRegex(raw), "g");
}

export async function checkVaultMatches(app: App, raw: string, includeActive = false): Promise<string[]> {
  const activeFile = includeActive ? null : app.workspace.getActiveFile();
  const files = app.vault.getMarkdownFiles();
  const matches: string[] = [];
  for (const file of files) {
    if (activeFile && file.path === activeFile.path) continue;
    const content = await app.vault.cachedRead(file);
    if (buildGroupRegex(raw).test(content)) matches.push(file.basename);
  }
  return matches;
}

export async function lockInstance(
  app: App, notify: Notify, word: string, from: number, to: number
): Promise<void> {
  const editor = app.workspace.activeEditor?.editor;
  if (!editor) { notify("SR: no active editor"); return; }
  notify(`✓ Locked "${word}" — this bubble only`);
  const fromPos: EditorPosition = editor.offsetToPos(from);
  const toPos: EditorPosition = editor.offsetToPos(to);
  editor.replaceRange(word, fromPos, toPos);
}

export async function lockDocument(
  app: App, notify: Notify, word: string, raw: string
): Promise<void> {
  const activeFile = app.workspace.getActiveFile();
  if (!activeFile) { notify("SR: no active file"); return; }
  let count = 0;
  await app.vault.process(activeFile, (content) => {
    count = (content.match(buildGroupRegex(raw)) ?? []).length;
    return content.replace(buildGroupRegex(raw), () => word);
  });
  notify(`✓ Locked "${word}" — ${count} instance${count !== 1 ? "s" : ""} in this note`);
}

export async function lockVault(
  app: App, notify: Notify, word: string, raw: string
): Promise<void> {
  const files = app.vault.getMarkdownFiles();
  let totalInstances = 0;
  let filesChanged = 0;
  for (const file of files) {
    const matches = (await app.vault.cachedRead(file)).match(buildGroupRegex(raw)) ?? [];
    if (matches.length === 0) continue;
    totalInstances += matches.length;
    filesChanged++;
    await app.vault.process(file, (content) => content.replace(buildGroupRegex(raw), () => word));
  }
  notify(`✓ Locked "${word}" — ${totalInstances} instance${totalInstances !== 1 ? "s" : ""} across ${filesChanged} file${filesChanged !== 1 ? "s" : ""}`);
}
