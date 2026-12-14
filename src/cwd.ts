import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * Returns the working directory, undefined for the VS Code default, or null if the user cancelled.
 * The folder is given for buttons from folder settings. It then replaces the workspace as the base.
 */
export async function resolveCwd(cwd: string | undefined, folder?: vscode.WorkspaceFolder): Promise<string | undefined | null> {
  const folders = vscode.workspace.workspaceFolders ?? [];

  if (!cwd) {
    if (folder) {
      return folder.uri.fsPath;
    }
    if (folders.length > 1) {
      const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Select the folder for the new terminal' });
      return picked ? picked.uri.fsPath : null;
    }
    return undefined;
  }

  const resolved = cwd
    .replace(/\$\{workspaceFolder:([^}]+)\}/g, (_match, name: string) => {
      const named = folders.find((candidate) => candidate.name === name);
      if (!named) {
        throw new Error('The workspace has no folder named "' + name + '".');
      }
      return named.uri.fsPath;
    })
    .replace(/\$\{workspaceFolder\}/g, () => {
      const base = folder ?? folders[0];
      if (!base) {
        throw new Error('${workspaceFolder} needs an open folder.');
      }
      return base.uri.fsPath;
    })
    .replace(/\$\{userHome\}/g, () => os.homedir());

  return path.isAbsolute(resolved) ? resolved : path.resolve(relativeBase(folders, folder), resolved);
}

function relativeBase(folders: readonly vscode.WorkspaceFolder[], folder: vscode.WorkspaceFolder | undefined): string {
  if (folder) {
    return folder.uri.fsPath;
  }
  const workspaceFile = vscode.workspace.workspaceFile;
  // Folder paths inside a .code-workspace file are relative to that file, so cwd follows the same rule.
  if (workspaceFile && workspaceFile.scheme !== 'untitled') {
    return path.dirname(workspaceFile.fsPath);
  }
  return folders[0]?.uri.fsPath ?? os.homedir();
}
