#!/usr/bin/env node
// Progress of a Rhino project, read from .rhino/tasks/*.md.
// Usage: node rhino-status.mjs [--root <dir>] [--check] [--json] [--page]
// --page writes .rhino/status.html, for the user to open in a browser.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const POINTS = { S: 1, M: 2, L: 4 };
const STATUSES = ['todo', 'doing', 'blocked', 'review', 'done', 'dropped'];

const root = resolve(value('--root') ?? '.');
const plan = join(root, '.rhino');
const tasksDir = join(plan, 'tasks');

if (!existsSync(tasksDir)) {
  console.error(`No plan found: ${tasksDir} does not exist.`);
  process.exit(2);
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith('.md') ? [join(dir, entry.name)] : [],
  );

function parse(file) {
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;
  const meta = {};
  for (const line of match[1].split('\n')) {
    const pair = line.match(/^(\w+):\s*(.*)$/);
    if (!pair) continue;
    const raw = pair[2].replace(/\s+#.*$/, '').trim();
    meta[pair[1]] = raw.startsWith('[')
      ? raw.replace(/^\[|\]$/g, '').split(',').map((item) => item.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
      : raw.replace(/^["']|["']$/g, '');
  }
  // Only acceptance criteria count as checks, not boxes elsewhere in the notes.
  const heading = (name) => match[2].match(new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm'))?.[1].trim() ?? '';
  const section = heading('Acceptance criteria');
  return {
    file: file.slice(root.length + 1),
    id: meta.id ?? '',
    title: meta.title ?? '',
    milestone: meta.milestone ?? '?',
    status: (meta.status ?? '').toLowerCase(),
    size: (meta.size ?? 'M').toUpperCase(),
    dependsOn: [].concat(meta.depends_on || []),
    checked: (section.match(/^\s*[-*] \[[xX]\]/gm) ?? []).length,
    criteria: (section.match(/^\s*[-*] \[[ xX]\]/gm) ?? []).length,
    // Only for the page.
    details: {
      goal: heading('Goal'),
      criteria: [...section.matchAll(/^\s*[-*] \[([ xX])\]\s*(.*)$/gm)].map(([, mark, text]) => ({ text, done: mark !== ' ' })),
    },
  };
}

const problems = [];
const tasks = [];
for (const file of walk(tasksDir).sort()) {
  const task = parse(file);
  if (task) tasks.push(task);
  else if (!/readme\.md$/i.test(file)) problems.push(`${file.slice(root.length + 1)}: no frontmatter, so it is not counted`);
}

const byId = new Map();
for (const task of tasks) {
  if (!task.id) problems.push(`${task.file}: no id`);
  else if (byId.has(task.id)) problems.push(`${task.id}: used by two files`);
  byId.set(task.id, task);
  if (!STATUSES.includes(task.status)) problems.push(`${task.id || task.file}: unknown status "${task.status}"`);
  if (!POINTS[task.size]) problems.push(`${task.id || task.file}: unknown size "${task.size}", counted as M`);
}
for (const task of tasks) {
  for (const id of task.dependsOn) if (!byId.has(id)) problems.push(`${task.id}: depends on ${id}, which does not exist`);
  if (task.status === 'done') {
    if (task.criteria === 0) problems.push(`${task.id}: done, but has no acceptance criteria`);
    else if (task.checked < task.criteria) problems.push(`${task.id}: done, but ${task.criteria - task.checked} of ${task.criteria} criteria are not ticked`);
    const open = task.dependsOn.filter((id) => byId.has(id) && !['done', 'dropped'].includes(byId.get(id).status));
    if (open.length) problems.push(`${task.id}: done, but depends on unfinished ${open.join(', ')}`);
  }
}
if (!existsSync(join(plan, 'checkpoint.md'))) problems.push('checkpoint.md is missing');
else {
  const checkpoint = readFileSync(join(plan, 'checkpoint.md'), 'utf8');
  for (const task of tasks.filter((item) => item.status === 'doing'))
    if (!checkpoint.includes(task.id)) problems.push(`${task.id}: in progress, but checkpoint.md does not mention it`);
}

const points = (list) => list.reduce((sum, task) => sum + (POINTS[task.size] ?? 2), 0);
const progress = (list) => {
  const active = list.filter((task) => task.status !== 'dropped');
  const done = active.filter((task) => task.status === 'done');
  const total = points(active);
  // Round down, so 100% always means finished.
  return { percent: total ? Math.floor((points(done) / total) * 100) : 0, done: done.length, total: active.length };
};

const ready = (task) => task.dependsOn.every((id) => ['done', 'dropped'].includes(byId.get(id)?.status));
const order = (a, b) =>
  String(a.milestone).localeCompare(String(b.milestone), undefined, { numeric: true }) ||
  a.id.localeCompare(b.id, undefined, { numeric: true });
const brief = ({ details, ...task }) => task;
const next = tasks.filter((task) => task.status === 'todo' && ready(task)).sort(order).map(brief)[0] ?? null;
const milestones = [...new Set(tasks.map((task) => task.milestone))]
  .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }))
  .map((name) => ({ milestone: name, ...progress(tasks.filter((task) => task.milestone === name)) }));
const pick = (status) => tasks.filter((task) => task.status === status).sort(order).map(brief);

// Everything the page shows. It comes from the files, so the page holds no fact of its own.
function pageData() {
  const read = (name) => (existsSync(join(plan, name)) ? readFileSync(join(plan, name), 'utf8').replace(/\r\n/g, '\n') : '');
  // "{...}" is a blank the template left to fill in.
  const filled = (text) => (/^\{.*\}$/.test(text?.trim() ?? '') ? '' : (text?.trim() ?? ''));
  const rows = (text) =>
    text.split('\n').filter((line) => /^\s*\|/.test(line) && !/^[\s|:-]+$/.test(line))
      .map((line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|')));

  // The rows of the table under a heading, the header first. Rows with nothing after the first cell are blanks.
  const tableUnder = (text, name) =>
    rows(text.match(new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm'))?.[1] ?? '').filter((row) => row.slice(1).some(Boolean));

  const prd = read('prd.md');
  const access = read('access.md');
  const images = existsSync(join(plan, 'evidence')) ? readdirSync(join(plan, 'evidence')).filter((name) => /\.(png|jpe?g|webp|gif)$/i.test(name)).sort() : [];
  const checkpoint = read('checkpoint.md').split(/^\*\*(?=[^*\n]+:\*\*)/m).slice(1).map((part) => {
    const [, label, text] = part.match(/^([^*\n]+):\*\*([\s\S]*)$/);
    return { label, text: text.trim() };
  });

  return {
    project: filled(prd.match(/^# (.+)$/m)?.[1]) || basename(root),
    summary: prd.match(/^\*\*In one sentence:\*\*\s*(.+)$/m)?.[1].replace(/^.*\{.*$/, '') ?? '',
    branch: filled(read('checkpoint.md').match(/^Updated:.*Branch:\s*(.+)$/m)?.[1]),
    generated: new Date().toISOString(),
    milestones: tableUnder(prd, 'Milestones').filter(([id, name]) => /^\d/.test(id) && name).map(([id, name]) => ({ id, name })),
    tasks: [...tasks].sort(order).map(({ details, file, id, title, milestone, status, size, dependsOn }) => ({
      id, title, milestone, status, size, dependsOn, ...details,
      file: file.split('\\').join('/').replace(/^\.rhino\//, ''),
      images: images.filter((name) => id && new RegExp(`^${id}(?!\\d)`, 'i').test(name)).map((name) => `evidence/${name}`),
    })),
    checkpoint,
    decisions: rows(read('decisions.md')).filter(([date, decision]) => /\d/.test(date) && decision)
      .map(([date, decision, why, source]) => ({ date, decision, why, source })),
    // Newest first.
    journal: [...read('journal.md').matchAll(/^\s*(?:[-*]\s+)?(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)\s+(.+)$/gm)].map(([, date, text]) => ({ date, text })).reverse(),
    access: {
      matrix: tableUnder(access, 'What each role can do'),
      rows: tableUnder(access, 'Which rows'),
      fields: tableUnder(access, 'Which fields'),
    },
    problems,
  };
}

if (flag('--page')) {
  const template = readFileSync(new URL('../assets/status.html', import.meta.url), 'utf8');
  const target = join(plan, 'status.html');
  // "<" is escaped, so that no text in the plan can close the script element.
  const json = JSON.stringify(pageData()).replaceAll('<', '\\u003c');
  writeFileSync(target, template.replace(/(<script type="application\/json" id="rhino-data">)[\s\S]*?(<\/script>)/, (_, open, close) => open + json + close));
  console.log(`Updated ${target}\n`);
}

if (flag('--json')) {
  console.log(JSON.stringify({ ...progress(tasks), milestones, doing: pick('doing'), review: pick('review'), blocked: pick('blocked'), next, dropped: pick('dropped').length, problems }, null, 2));
} else {
  const all = progress(tasks);
  const bar = (percent) => '█'.repeat(Math.floor(percent / 5)).padEnd(20, '░');
  console.log(`${bar(all.percent)} ${all.percent}%  (${all.done} of ${all.total} tasks done, weighted by size)\n`);
  for (const item of milestones) console.log(`  Milestone ${item.milestone}: ${item.percent}%  (${item.done}/${item.total})`);
  const show = (label, list) => {
    if (!list.length) return;
    console.log(`\n${label}`);
    for (const task of list) console.log(`  ${task.id}  ${task.title}${task.criteria ? `  [${task.checked}/${task.criteria} criteria]` : ''}`);
  };
  show('In progress', pick('doing'));
  show('Waiting for review', pick('review'));
  show('Blocked', pick('blocked'));
  show('Next', next ? [next] : []);
  if (problems.length) {
    console.log(`\n${problems.length} inconsistenc${problems.length === 1 ? 'y' : 'ies'}${flag('--check') ? ':' : ' (run with --check to list them)'}`);
    if (flag('--check')) for (const problem of problems) console.log(`  - ${problem}`);
  } else if (flag('--check')) console.log('\nThe plan is consistent.');
}

process.exit(flag('--check') && problems.length ? 1 : 0);
