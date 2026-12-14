import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

export interface ResolvedProfile {
  shellPath: string;
  shellArgs?: string[] | string;
  env?: Record<string, string | null>;
  icon?: string;
  color?: string;
}

interface ProfileConfig {
  path?: string | string[];
  source?: string;
  args?: string[] | string;
  env?: Record<string, string | null>;
  icon?: string;
  color?: string;
}

export type ProfileMap = Record<string, ProfileConfig | null>;

// The detection below mirrors src/vs/platform/terminal/node/terminalProfiles.ts and src/vs/base/node/powershell.ts of VS Code.

const isWindows = process.platform === 'win32';
const system32 = (process.env.windir ?? 'C:\\Windows') + '\\System32';
const windowsPowerShell = system32 + '\\WindowsPowerShell\\v1.0\\powershell.exe';

function platformKey(): 'windows' | 'osx' | 'linux' {
  return isWindows ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await fs.stat(file)).isFile();
  } catch (error) {
    // The aliases of Store apps, for example pwsh.exe, cannot be read directly. VS Code checks their link target as well.
    if (!isWindows || (error as NodeJS.ErrnoException).code !== 'EACCES') {
      return false;
    }
    try {
      return (await fs.stat(await fs.readlink(file))).isFile();
    } catch {
      return false;
    }
  }
}

function substitute(value: string): string {
  return value
    .replace(/\$\{env:([^}]+)\}/g, (_match, name: string) => process.env[name] ?? '')
    .replace(/\$\{userHome\}/g, os.homedir());
}

export async function findOnPath(name: string, env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  const extensions = isWindows ? [...(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean), ''] : [''];
  for (const dir of (env.PATH ?? '').split(path.delimiter)) {
    // A relative entry would be resolved against the working directory, which can be an untrusted folder.
    if (!path.isAbsolute(dir)) {
      continue;
    }
    for (const extension of extensions) {
      const candidate = path.join(dir, name) + extension;
      if (await isFile(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

async function firstExisting(candidates: string[]): Promise<string | undefined> {
  for (const candidate of candidates) {
    // An unset variable in a configured path leaves an empty candidate.
    if (!candidate) {
      continue;
    }
    const found = path.basename(candidate) === candidate ? await findOnPath(candidate) : path.isAbsolute(candidate) && (await isFile(candidate)) ? candidate : undefined;
    if (found) {
      return found;
    }
  }
  return undefined;
}

// VS Code detects these without listing a path in settings, so the names are mirrored here.
// Cygwin, MSYS2 and Cmder are left to VS Code, because it treats their locations as writable by other users.
function windowsDefaults(): ProfileMap {
  return {
    PowerShell: { source: 'PowerShell', icon: 'terminal-powershell' },
    'Windows PowerShell': { path: windowsPowerShell, icon: 'terminal-powershell' },
    'Git Bash': { source: 'Git Bash', icon: 'terminal-bash' },
    'Command Prompt': { path: system32 + '\\cmd.exe', icon: 'terminal-cmd' },
  };
}

/** Builds the detected Unix profiles from the contents of /etc/shells, with the names VS Code gives them. */
export function parseShells(contents: string): ProfileMap {
  const map: ProfileMap = {};
  const counts = new Map<string, number>();
  for (const line of contents.split('\n')) {
    const shell = line.split('#')[0].trim();
    if (!shell) {
      continue;
    }
    // VS Code counts by the already renamed entry, so a third duplicate replaces "name (2)". The same is done here.
    let name = path.posix.basename(shell);
    const count = (counts.get(name) ?? 0) + 1;
    if (count > 1) {
      name = name + ' (' + count + ')';
    }
    counts.set(name, count);
    map[name] = { path: shell };
  }
  return map;
}

async function unixDefaults(): Promise<ProfileMap> {
  try {
    return parseShells(await fs.readFile('/etc/shells', 'utf8'));
  } catch {
    return {};
  }
}

// $SHELL can be stale or missing from PATH, so VS Code also accepts the login shell for a bare shell name.
function loginShells(): string[] {
  const shells = [process.env.SHELL];
  try {
    shells.push(os.userInfo().shell ?? undefined);
  } catch {
    // The user database is not available on every system.
  }
  return shells.filter((shell): shell is string => !!shell);
}

async function pwshInProgramFiles(programFiles: string | undefined, preview: boolean): Promise<string | undefined> {
  if (!programFiles) {
    return undefined;
  }
  const root = path.join(programFiles, 'PowerShell');
  let best: { version: number; exe: string } | undefined;
  for (const dir of await fs.readdir(root).catch(() => [] as string[])) {
    const match = (preview ? /^(\d+)-preview$/ : /^(\d+)$/).exec(dir);
    const exe = path.join(root, dir, 'pwsh.exe');
    if (match && Number(match[1]) > (best?.version ?? -1) && (await isFile(exe))) {
      best = { version: Number(match[1]), exe };
    }
  }
  return best?.exe;
}

async function pwshFromStore(preview: boolean): Promise<string | undefined> {
  if (!process.env.LOCALAPPDATA) {
    return undefined;
  }
  const root = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps');
  const pattern = preview ? /^Microsoft\.PowerShellPreview_/ : /^Microsoft\.PowerShell_/;
  const dir = (await fs.readdir(root).catch(() => [] as string[])).find((candidate) => pattern.test(candidate));
  return dir ? path.join(root, dir, 'pwsh.exe') : undefined;
}

// The order is the one VS Code uses for its "PowerShell" profile.
async function pwshCandidates(): Promise<string[]> {
  const native = process.env.ProgramFiles;
  const alternate = process.arch === 'x64' ? process.env['ProgramFiles(x86)'] : process.env.ProgramW6432;
  const candidates = [
    await pwshInProgramFiles(native, false),
    await pwshInProgramFiles(alternate, false),
    await pwshFromStore(false),
    path.join(os.homedir(), '.dotnet', 'tools', 'pwsh.exe'),
    await pwshInProgramFiles(native, true),
    await pwshFromStore(true),
    await pwshInProgramFiles(alternate, true),
    path.join(os.homedir(), 'scoop', 'apps', 'pwsh', 'current', 'pwsh.exe'),
    windowsPowerShell,
  ];
  return candidates.filter((candidate): candidate is string => !!candidate);
}

async function gitBashCandidates(): Promise<string[]> {
  const parents = new Set<string>();
  const git = await findOnPath('git.exe');
  if (git) {
    parents.add(path.resolve(path.dirname(git), '../..'));
  }
  const localAppData = process.env.LocalAppData;
  for (const dir of [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(X86)'], localAppData && localAppData + '\\Program']) {
    if (dir) {
      parents.add(dir);
    }
  }
  const candidates = [...parents].flatMap((dir) => [dir + '\\Git\\bin\\bash.exe', dir + '\\Git\\usr\\bin\\bash.exe', dir + '\\usr\\bin\\bash.exe']);
  const scoop = path.join(os.homedir(), 'scoop', 'apps');
  candidates.push(path.join(scoop, 'git', 'current', 'bin', 'bash.exe'), path.join(scoop, 'git-with-openssh', 'current', 'bin', 'bash.exe'));
  return candidates;
}

async function profileMap(): Promise<ProfileMap> {
  const detected = isWindows ? windowsDefaults() : await unixDefaults();
  const configured = vscode.workspace.getConfiguration('terminal.integrated.profiles').get<ProfileMap>(platformKey()) ?? {};
  return { ...detected, ...configured };
}

/** Names of the profiles that resolveProfile can start on this machine. */
export async function listProfileNames(): Promise<string[]> {
  const names = Object.keys(await profileMap());
  const resolved = await Promise.all(names.map(async (name) => ((await resolveProfile(name)) ? name : undefined)));
  return resolved.filter((name): name is string => name !== undefined);
}

/** Resolves a terminal profile name to its executable, or undefined if only VS Code can start it. */
export async function resolveProfile(name: string): Promise<ResolvedProfile | undefined> {
  const profile = (await profileMap())[name];
  if (!profile) {
    return undefined;
  }

  let candidates: string[];
  let args = profile.args;
  if (profile.source === 'PowerShell') {
    candidates = await pwshCandidates();
  } else if (profile.source === 'Git Bash') {
    candidates = await gitBashCandidates();
    args = args || ['--login', '-i'];
  } else if (profile.source === undefined && profile.path) {
    candidates = [profile.path].flat().map(substitute);
    const bareNames = candidates.filter((candidate) => candidate && path.basename(candidate) === candidate);
    candidates.push(...bareNames.flatMap((bare) => loginShells().filter((shell) => path.basename(shell) === bare)));
    // VS Code only accepts a string for the arguments on Windows.
    if (!isWindows && !Array.isArray(args)) {
      args = undefined;
    }
  } else {
    return undefined;
  }

  const shellPath = await firstExisting(candidates);
  if (!shellPath) {
    return undefined;
  }
  const shellArgs = Array.isArray(args) ? args.map(substitute) : args;
  return { shellPath, shellArgs, env: profile.env, icon: profile.icon, color: profile.color };
}
