import * as vscode from 'vscode';
import { ButtonConfig, ButtonEntry, ButtonTarget } from './types';

export function targetLabel(target: ButtonTarget): string {
  if (target.scope === 'folder') {
    return target.folder?.name ?? 'Folder';
  }
  return target.scope === 'workspace' ? 'Workspace' : 'User';
}

/** The path of a folder whose name another workspace folder shares, so that the two can be told apart. */
export function folderHint(target: ButtonTarget): string | undefined {
  const folder = target.folder;
  const sameName = (vscode.workspace.workspaceFolders ?? []).filter((candidate) => candidate.name === folder?.name);
  return folder && sameName.length > 1 ? folder.uri.fsPath : undefined;
}

/** Icon IDs come from settings and end up inside "$(...)" labels, so only well-formed IDs pass. */
export function buttonIcon(button: ButtonConfig): string {
  return button.icon && /^[a-z0-9-]+(~spin)?$/i.test(button.icon) ? button.icon : 'terminal';
}

/** Keeps "$(...)" in a button name from being rendered as an icon. */
export function escapeIcons(text: string): string {
  return text.replace(/\$\(/g, '\\$(');
}

export function buttonTooltip(entry: ButtonEntry): vscode.MarkdownString {
  const { button } = entry;
  const tooltip = new vscode.MarkdownString();
  tooltip.appendText(button.name + ' (' + targetLabel(entry) + ')\n');
  tooltip.appendText('Profile: ' + (button.profile ?? 'default') + '\n');
  if (button.cwd) {
    tooltip.appendText('Directory: ' + button.cwd + '\n');
  }
  if (button.command) {
    tooltip.appendCodeblock(button.command, 'shellscript');
  }
  return tooltip;
}
