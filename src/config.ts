import * as vscode from 'vscode';
import { ButtonConfig, ButtonEntry, ButtonTarget } from './types';

const SECTION = 'terminalSpawn';
const KEY = 'buttons';
export const SETTING = SECTION + '.' + KEY;

const USER: ButtonTarget = { scope: 'user' };

export function sameTarget(a: ButtonTarget, b: ButtonTarget): boolean {
  return a.scope === b.scope && a.folder?.uri.toString() === b.folder?.uri.toString();
}

/** The settings locations besides User that can hold buttons in this window. Empty until the workspace is trusted. */
export function workspaceTargets(): ButtonTarget[] {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const workspaceFile = vscode.workspace.workspaceFile;
  if (!vscode.workspace.isTrusted || (!workspaceFile && !folders.length)) {
    return [];
  }
  // Without a .code-workspace file, the settings of the single folder are the workspace settings.
  const folderTargets = workspaceFile ? folders.map((folder): ButtonTarget => ({ scope: 'folder', folder })) : [];
  return [{ scope: 'workspace' }, ...folderTargets];
}

function isButton(item: unknown): item is ButtonConfig {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const candidate = item as Record<string, unknown>;
  const optional = (keys: string[], type: string) => keys.every((key) => candidate[key] === undefined || typeof candidate[key] === type);
  return (
    typeof candidate.name === 'string' &&
    candidate.name.trim() !== '' &&
    optional(['command', 'profile', 'cwd', 'icon'], 'string') &&
    optional(['execute', 'statusBar', 'overrideName'], 'boolean')
  );
}

/** Keeps the original array index of every valid entry, because edits are written back by index. */
export function parseButtons(raw: unknown, target: ButtonTarget): ButtonEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const entries: ButtonEntry[] = [];
  raw.forEach((item, index) => {
    if (isButton(item)) {
      entries.push({ ...target, button: item, index });
    }
  });
  return entries;
}

function rawValue(target: ButtonTarget): unknown {
  const inspected = vscode.workspace.getConfiguration(SECTION, target.folder?.uri ?? null).inspect<unknown>(KEY);
  if (target.scope === 'user') {
    return inspected?.globalValue;
  }
  return target.scope === 'workspace' ? inspected?.workspaceValue : inspected?.workspaceFolderValue;
}

/** VS Code does not merge array settings across scopes, so every location is read separately. */
export function readButtons(): ButtonEntry[] {
  return [...workspaceTargets(), USER].flatMap((target) => parseButtons(rawValue(target), target));
}

/**
 * Looks up the configured button that a command argument refers to. Only the location, the position
 * and the name of the argument are used, so a caller cannot make a command act on a button of its own.
 */
export function findEntry(reference: unknown): ButtonEntry | undefined {
  if (typeof reference !== 'object' || reference === null) {
    return undefined;
  }
  const { scope, folder, index, button } = reference as Partial<ButtonEntry>;
  const folderKey = typeof folder?.uri?.toString === 'function' ? folder.uri.toString() : undefined;
  const candidates = readButtons().filter(
    (entry) => entry.scope === scope && entry.folder?.uri.toString() === folderKey && entry.button.name === button?.name,
  );
  return candidates.find((entry) => entry.index === index) ?? (candidates.length === 1 ? candidates[0] : undefined);
}

function storedButtons(target: ButtonTarget): unknown[] {
  const raw = rawValue(target);
  if (raw !== undefined && !Array.isArray(raw)) {
    throw new Error('The setting ' + SETTING + ' is not a list. Correct it in the settings file first.');
  }
  return Array.isArray(raw) ? [...raw] : [];
}

// The list can change while a dialog is open, so the position is confirmed against the stored value before a write.
function currentIndex(buttons: unknown[], entry: ButtonEntry): number {
  const expected = JSON.stringify(entry.button);
  if (JSON.stringify(buttons[entry.index]) === expected) {
    return entry.index;
  }
  const matches = buttons.flatMap((button, index) => (JSON.stringify(button) === expected ? [index] : []));
  if (matches.length !== 1) {
    throw new Error('The button "' + entry.button.name + '" was changed in the meantime. Nothing was saved.');
  }
  return matches[0];
}

async function writeButtons(target: ButtonTarget, buttons: unknown[]): Promise<void> {
  const configurationTarget =
    target.scope === 'user'
      ? vscode.ConfigurationTarget.Global
      : target.scope === 'workspace'
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.WorkspaceFolder;
  const configuration = vscode.workspace.getConfiguration(SECTION, target.folder?.uri ?? null);
  await configuration.update(KEY, buttons.length ? buttons : undefined, configurationTarget);
}

export async function addButton(target: ButtonTarget, button: ButtonConfig): Promise<void> {
  await writeButtons(target, [...storedButtons(target), button]);
}

export async function updateButton(entry: ButtonEntry, button: ButtonConfig): Promise<void> {
  const buttons = storedButtons(entry);
  buttons[currentIndex(buttons, entry)] = button;
  await writeButtons(entry, buttons);
}

export async function deleteButton(entry: ButtonEntry): Promise<void> {
  const buttons = storedButtons(entry);
  buttons.splice(currentIndex(buttons, entry), 1);
  await writeButtons(entry, buttons);
}
