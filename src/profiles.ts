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

type ProfileMap = Record<string, ProfileConfig | null>;

const system32 = `${process.env.windir ?? 'C:\\Windows'}\\System32`;
const windowsPowerShell = `${system32}\\WindowsPowerShell\\v1.0\\powershell.exe`;

function platformKey(): 'windows' | 'osx' | 'linux' {
  return process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

function substitute(value: string): string {
  return value
    .replace(/\$\{env:([^}]+)\}/g, (_match, name: string) => process.env[name] ?? '')
    .replace(/\$\{userHome\}/g, os.homedir());
}

async function findOnPath(name: string): Promise<string | undefined> {
  const names = process.platform === 'win32' && !path.extname(name) ? [name, `${name}.exe`] : [name];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const candidate of names.map((n) => path.join(dir, n))) {
      if (await exists(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

async function firstExisting(candidates: string[]): Promise<string | undefined> {
  for (const candidate of candidates) {
    const found = path.isAbsolute(candidate) ? ((await exists(candidate)) ? candidate : undefined) : await findOnPath(candidate);
    if (found) {
      return found;
    }
  }
  return undefined;
}

// VS Code detects these without listing a path in settings, so the names are mirrored here.
function windowsDefaults(): ProfileMap {
  return {
    PowerShell: { source: 'PowerShell', icon: 'terminal-powershell' },
    'Windows PowerShell': { path: windowsPowerShell, icon: 'terminal-powershell' },
    'Command Prompt': { path: `${system32}\\cmd.exe`, icon: 'terminal-cmd' },
    'Git Bash': { source: 'Git Bash', icon: 'terminal-bash' },
  };
}

// VS Code names detected Unix profiles after the entries of /etc/shells.
async function unixDefaults(): Promise<ProfileMap> {
  const map: ProfileMap = {};
  let contents: string;
  try {
    contents = await fs.readFile('/etc/shells', 'utf8');
  } catch {
    return map;
  }
  const counts = new Map<string, number>();
  for (const line of contents.split('\n')) {
    const shell = line.split('#')[0].trim();
    if (!shell) {
      continue;
    }
    const base = path.basename(shell);
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    map[count > 1 ? `${base} (${count})` : base] = { path: shell };
  }
  return map;
}

async function pwshCandidates(): Promise<string[]> {
  const candidates: string[] = [];
  const root = process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'PowerShell') : undefined;
  if (root && (await exists(root))) {
    const versions = (await fs.readdir(root)).filter((dir) => /^\d+$/.test(dir)).sort((a, b) => Number(b) - Number(a));
    candidates.push(...versions.map((version) => path.join(root, version, 'pwsh.exe')));
  }
  candidates.push('pwsh.exe', windowsPowerShell);
  return candidates;
}

async function gitBashCandidates(): Promise<string[]> {
  const parents = new Set<string>();
  const git = await findOnPath('git.exe');
  if (git) {
    parents.add(path.resolve(path.dirname(git), '../..'));
  }
  const localAppData = process.env.LocalAppData ? path.join(process.env.LocalAppData, 'Programs') : undefined;
  for (const dir of [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(X86)'], localAppData]) {
    if (dir) {
      parents.add(dir);
    }
  }
  const candidates = [...parents].flatMap((dir) => [path.join(dir, 'Git', 'bin', 'bash.exe'), path.join(dir, 'Git', 'usr', 'bin', 'bash.exe')]);
  candidates.push(path.join(os.homedir(), 'scoop', 'apps', 'git', 'current', 'bin', 'bash.exe'));
  return candidates;
}

async function profileMap(): Promise<ProfileMap> {
  const key = platformKey();
  const detected = key === 'windows' ? windowsDefaults() : await unixDefaults();
  const configured = vscode.workspace.getConfiguration('terminal.integrated.profiles').get<ProfileMap>(key) ?? {};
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
    args ??= ['--login', '-i'];
  } else if (profile.path) {
    candidates = [profile.path].flat().map(substitute);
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
