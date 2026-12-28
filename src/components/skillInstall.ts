// How to get the Rhino skill, shared by every place on the site that offers it.
// The archives are built by scripts/pack-skill.mjs.
const ARCHIVE_URL = 'https://rhino-project.org/skills/rhino.tar.gz';
export const SKILL_ZIP = '/skills/rhino.zip';

export type AiTool = 'claude' | 'cursor' | 'codex';
export type Os = 'unix' | 'windows';

export const AI_TOOLS: {id: AiTool; label: string; folder: string; command: string}[] = [
  {id: 'claude', label: 'Claude Code', folder: '.claude/skills', command: '/rhino'},
  {id: 'cursor', label: 'Cursor', folder: '.cursor/skills', command: '/rhino'},
  {id: 'codex', label: 'Codex', folder: '.agents/skills', command: '$rhino'},
];

export const getTool = (id: AiTool) => AI_TOOLS.find((tool) => tool.id === id)!;

/** Installs the skill for the current user, so it also works in an empty folder. */
export function installCommand(id: AiTool, os: Os): string {
  const {folder} = getTool(id);
  if (os === 'windows') {
    const path = `$HOME\\${folder.replace('/', '\\')}`;
    return (
      `mkdir -Force "${path}" | Out-Null; ` +
      `curl.exe -fsSL ${ARCHIVE_URL} -o "$env:TEMP\\rhino.tar.gz"; ` +
      `tar -xzf "$env:TEMP\\rhino.tar.gz" -C "${path}"`
    );
  }
  return `mkdir -p ~/${folder} && curl -fsSL ${ARCHIVE_URL} | tar -xz -C ~/${folder}`;
}

/** Call it in an effect: the server cannot know the visitor's system. */
export const detectOs = (): Os => (/win/i.test(navigator.platform) ? 'windows' : 'unix');
