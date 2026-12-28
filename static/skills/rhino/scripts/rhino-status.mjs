#!/usr/bin/env node
// Progress of a Rhino project, read from .rhino/tasks/*.md.
// Usage: node rhino-status.mjs [--root <dir>] [--check] [--json]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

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
  const section = match[2].match(/^## Acceptance criteria\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] ?? '';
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
const next = tasks.filter((task) => task.status === 'todo' && ready(task)).sort(order)[0] ?? null;
const milestones = [...new Set(tasks.map((task) => task.milestone))]
  .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }))
  .map((name) => ({ milestone: name, ...progress(tasks.filter((task) => task.milestone === name)) }));
const pick = (status) => tasks.filter((task) => task.status === status).sort(order);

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
