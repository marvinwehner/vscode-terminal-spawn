import * as vscode from 'vscode';
import { ButtonConfig, ButtonEntry, ButtonScope } from './types';

const SECTION = 'terminalSpawn';
const KEY = 'buttons';
export const SETTING = SECTION + '.' + KEY;

export function scopeLabel(scope: ButtonScope): string {
  return scope === 'workspace' ? 'Workspace' : 'User';
}

export function workspaceScopeAvailable(): boolean {
  return vscode.workspace.isTrusted && (vscode.workspace.workspaceFolders?.length ?? 0) > 0;
}

function isButton(item: unknown): item is ButtonConfig {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const candidate = item as Record<string, unknown>;
  const optionalStrings = ['command', 'profile', 'cwd', 'icon'].every((key) => candidate[key] === undefined || typeof candidate[key] === 'string');
  return typeof candidate.name === 'string' && candidate.name.trim() !== '' && optionalStrings;
}

/** Keeps the original array index of every valid entry, because edits are written back by index. */
export function parseButtons(raw: unknown, scope: ButtonScope): ButtonEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const entries: ButtonEntry[] = [];
  raw.forEach((item, index) => {
    if (isButton(item)) {
      entries.push({ button: item, scope, index });
    }
  });
  return entries;
}

function rawButtons(scope: ButtonScope): unknown[] {
  const inspected = vscode.workspace.getConfiguration(SECTION).inspect<unknown>(KEY);
  const raw = scope === 'user' ? inspected?.globalValue : inspected?.workspaceValue;
  return Array.isArray(raw) ? raw : [];
}

/** VS Code does not merge array settings across scopes, so both scopes are read separately. */
export function readButtons(): ButtonEntry[] {
  const workspace = vscode.workspace.isTrusted ? parseButtons(rawButtons('workspace'), 'workspace') : [];
  return [...workspace, ...parseButtons(rawButtons('user'), 'user')];
}

async function writeButtons(scope: ButtonScope, buttons: unknown[]): Promise<void> {
  const target = scope === 'user' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace;
  await vscode.workspace.getConfiguration(SECTION).update(KEY, buttons.length ? buttons : undefined, target);
}

export async function addButton(scope: ButtonScope, button: ButtonConfig): Promise<void> {
  await writeButtons(scope, [...rawButtons(scope), button]);
}

export async function updateButton(entry: ButtonEntry, button: ButtonConfig): Promise<void> {
  const buttons = [...rawButtons(entry.scope)];
  buttons[entry.index] = button;
  await writeButtons(entry.scope, buttons);
}

export async function deleteButton(entry: ButtonEntry): Promise<void> {
  const buttons = [...rawButtons(entry.scope)];
  buttons.splice(entry.index, 1);
  await writeButtons(entry.scope, buttons);
}
