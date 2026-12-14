import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/** Returns the working directory, undefined for the VS Code default, or null if the user cancelled. */
export async function resolveCwd(cwd: string | undefined): Promise<string | undefined | null> {
  const folders = vscode.workspace.workspaceFolders ?? [];

  if (!cwd) {
    if (folders.length > 1) {
      const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Select the folder for the new terminal' });
      return picked ? picked.uri.fsPath : null;
    }
    return undefined;
  }

  const resolved = cwd
    .replace(/\$\{workspaceFolder:([^}]+)\}/g, (_match, name: string) => {
      const folder = folders.find((f) => f.name === name);
      if (!folder) {
        throw new Error(`The workspace has no folder named "${name}".`);
      }
      return folder.uri.fsPath;
    })
    .replace(/\$\{workspaceFolder\}/g, () => {
      if (!folders.length) {
        throw new Error('${workspaceFolder} needs an open folder.');
      }
      return folders[0].uri.fsPath;
    })
    .replace(/\$\{userHome\}/g, () => os.homedir());

  if (path.isAbsolute(resolved)) {
    return resolved;
  }
  return path.resolve(relativeBase(folders), resolved);
}

function relativeBase(folders: readonly vscode.WorkspaceFolder[]): string {
  const workspaceFile = vscode.workspace.workspaceFile;
  // Folder paths inside a .code-workspace file are relative to that file, so cwd follows the same rule.
  if (folders.length > 1 && workspaceFile?.scheme === 'file') {
    return path.dirname(workspaceFile.fsPath);
  }
  return folders[0]?.uri.fsPath ?? os.homedir();
}
