#!/usr/bin/env node
// Finds likely violations of the Rhino rules in Laravel, Rails, NestJS and
// React code. Text heuristics, no parser: read each hit before acting on it.
// Usage: node rhino-lint.mjs [--root <dir>] [--json] [--strict] [--only rule,rule]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const root = resolve(value('--root') ?? '.');
const only = value('--only')?.split(',');

const SKIP = new Set(['node_modules', 'vendor', '.git', 'dist', 'build', 'storage', 'tmp', 'log', 'coverage', '.next', '.expo', 'ios', 'android', 'bootstrap', 'public', '.claude', '.agents', '.cursor', '.docusaurus']);
const MAX_MODEL_LINES = 300;
// Read directly on purpose when finding out who is asking.
const IDENTITY = new Set(['User', 'Organization', 'Role', 'UserRole']);

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name)) walk(join(dir, entry.name));
    } else if (/\.(php|rb|tsx?|jsx?)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) files.push(join(dir, entry.name));
  }
})(root);

const findings = [];
const add = (rule, level, file, line, message) => {
  if (!only || only.includes(rule)) findings.push({ rule, level, file: relative(root, file).split(sep).join('/'), line, message });
};

// Blank out comments but keep every line in place, so documentation that shows
// a bad example is not reported and line numbers stay right.
function code(text, file) {
  const blank = (match) => match.replace(/[^\n]/g, ' ');
  if (file.endsWith('.rb')) return text.replace(/(^|\s)#(?!\{).*$/gm, blank);
  return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[\s;{}(),])\/\/.*$/gm, blank);
}
// The text up to the parenthesis that closes a call opened just before `from`.
function callArguments(text, from) {
  let depth = 1;
  let at = from;
  while (at < text.length && depth > 0) {
    if (text[at] === '(') depth++;
    else if (text[at] === ')') depth--;
    at++;
  }
  return text.slice(from, at);
}
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const each = (text, regex, callback) => {
  for (const match of text.matchAll(regex)) callback(match, lineOf(text, match.index));
};

const isTest = (path) => /(^|\/)(tests?|spec|__tests__|e2e)\//i.test(path) || /[._](test|spec)\.\w+$/.test(path);
const phpModels = new Set();
const rubyModels = new Set();
const paths = files.map((file) => ({ file, path: relative(root, file).split(sep).join('/') })).filter(({ path }) => !isTest(path));
const read = new Map(paths.map(({ file }) => [file, code(readFileSync(file, 'utf8'), file)]));

for (const { file, path } of paths) {
  if (/(^|\/)app\/Models\//.test(path) && /class\s+\w+\s+extends\s+(RhinoModel|Model|Authenticatable|Pivot)\b/.test(read.get(file))) phpModels.add(basename(file, '.php'));
  if (/(^|\/)app\/models\/(?!concerns\/|scopes\/)/.test(path) && path.endsWith('.rb')) {
    const name = read.get(file).match(/class\s+(\w+)\s*<\s*(?:ApplicationRecord|Rhino::RhinoModel)/)?.[1];
    if (name) rubyModels.add(name);
  }
}
const alternatives = (set) => [...set].join('|');

for (const { file, path } of paths) {
  const text = read.get(file);

  // ---------------------------------------------------------------- Laravel
  if (path.endsWith('.php')) {
    const inController = /(^|\/)Http\/Controllers\//.test(path);
    if (inController) {
      each(text, /Rhino::(?:query|scopedQuery)\([^)]*\)[^;,]*?->(count|sum|avg|average)\s*\(/g, (match, line) =>
        add('aggregate-controller', 'warning', file, line, `${match[1]}() in a controller. If it only returns numbers, use a collection computed attribute.`));
      each(text, /public\s+function\s+(index|store|update|destroy|restore|forceDelete|trashed)\s*\(/g, (match, line) =>
        add('crud-controller', 'error', file, line, `${basename(file)}::${match[1]}() looks like CRUD. Use the generated API, or give the method a name that says what it really does.`));
      if (phpModels.size) {
        const writes = new RegExp(`\\b(?:${alternatives(phpModels)})::(?:query\\(\\)->)?(create|firstOrCreate|updateOrCreate|insert|upsert|destroy|forceCreate)\\s*\\(`, 'g');
        each(text, writes, (match, line) => add('crud-controller', 'error', file, line, `Writes a model in a controller (${match[0].trim()}...).`));
        const reads = new RegExp(`(?<!Rhino::query\\()\\b(${alternatives(phpModels)})::(query|where\\w*|find\\w*|all|with|first\\w*|count|sum|select|paginate|latest|orderBy)\\s*\\(`, 'g');
        each(text, reads, (match, line) => IDENTITY.has(match[1])
          ? add('identity-query', 'warning', file, line, `Reads ${match[1]} directly. Fine to identify the caller, not to return data.`)
          : add('raw-query', 'error', file, line, `${match[1]}::${match[2]}() skips the tenant boundary. Use Rhino::query(${match[1]}::class).`));
      }
      each(text, /\bDB::(table|select|insert|update|delete|statement)\s*\(/g, (match, line) =>
        add('raw-query', 'error', file, line, `DB::${match[1]}() has no policy, scope or tenant.`));
    }
    if (/(^|\/)app\/(Jobs|Console|Listeners)\//.test(path) && phpModels.size && !/Rhino::(forUser|inRouteGroup)|inOrganization\(/.test(text)) {
      const all = new RegExp(`\\b(${alternatives(phpModels)})::(query|where\\w*|all)\\s*\\(`, 'g');
      const first = all.exec(text);
      if (first) add('job-context', 'warning', file, lineOf(text, first.index), `Reads ${first[1]} without a Rhino context, so it sees every organization. Confirm that is intended.`);
    }
    if (/(^|\/)config\/rhino\.php$/.test(path)) {
      const lines = text.split('\n');
      const indent = (line) => line.search(/\S/);
      lines.forEach((line, index) => {
        if (!/['"]models['"]\s*=>\s*['"]\*['"]/.test(line)) return;
        // The group is the lines around it with at least the same indentation.
        let from = index;
        let to = index;
        const inside = (at) => lines[at] !== undefined && (!lines[at].trim() || indent(lines[at]) >= indent(line));
        while (inside(from - 1)) from--;
        while (inside(to + 1)) to++;
        if (!/['"]tenant['"]\s*=>\s*false/.test(lines.slice(from, to + 1).join('\n')))
          add('wildcard-models', 'warning', file, index + 1, "'models' => '*' exposes every model you add later. List them.");
      });
    }
    if (/(^|\/)routes\/.*\.php$/.test(path)) {
      // One statement at a time. Rhino's own routes point at Rhino controllers.
      let start = 0;
      for (const statement of text.split(/;\s*\n/)) {
        const at = statement.search(/(?:Route::|->)(?:get|post|put|patch|delete|match|any)\s*\(/);
        const custom = /\b(?!Global|Auth|Invitation)\w+Controller::class/.test(statement);
        if (at >= 0 && custom && !/route_group/.test(statement))
          add('untagged-route', 'warning', file, lineOf(text, start + at), "Custom route without ->defaults('route_group', ...): policies and Rhino::query() will not know the app.");
        start += statement.length + (text.slice(start + statement.length).match(/^;\s*\n/)?.[0].length ?? 0);
      }
    }
    if (/(^|\/)app\/Models\//.test(path)) {
      const lines = text.split('\n').length;
      if (phpModels.has(basename(file, '.php')) && lines > MAX_MODEL_LINES)
        add('fat-model', 'warning', file, 1, `${lines} lines. Move behaviour to traits by model and concern.`);
      const writable = !/\$exceptActions\s*=\s*\[(?=[^\]]*['"]store['"])(?=[^\]]*['"]update['"])/.test(text);
      if (writable) each(text, /\$validationRules(Store|Update)?\s*=/g, (match, line) =>
        add('deprecated-validation', 'warning', file, line, `$validationRules${match[1] ?? ''} is removed in 5.0. Use a request class.`));
      each(text, /function\s+asRhinoJson\s*\(/g, (_, line) =>
        add('rhino-json-override', 'error', file, line, 'Overriding asRhinoJson() adds values after the policy filter. Use computed attributes.'));
      const fillable = text.match(/\$fillable\s*=\s*\[([\s\S]*?)\]/);
      if (writable && fillable && /class\s+\w+\s+extends\s+RhinoModel\b/.test(text)) {
        const model = basename(file, '.php');
        const requests = paths.filter((item) => new RegExp(`/${model}(Store|Update)Request\\.php$`).test(item.path)).map((item) => read.get(item.file));
        // A request with its own base class may get its rules from there.
        if (requests.every((request) => /extends\s+ResourceRequest\b/.test(request))) {
          const rules = [...requests, ...(text.match(/\$validationRules\w*\s*=\s*\[[\s\S]*?\];/g) ?? [])].join('\n');
          const missing = [...fillable[1].matchAll(/['"](\w+)['"]/g)].map((match) => match[1]).filter((field) => !new RegExp(`['"]${field}['"]\\s*=>`).test(rules));
          if (missing.length) add('missing-rule', 'warning', file, lineOf(text, fillable.index), `Fillable without a validation rule, so sent values are silently not saved: ${missing.join(', ')}. Add a rule, or take them out of $fillable if only the server sets them.`);
        }
      }
      const inApi = /extends\s+RhinoModel\b|use\s[^;]*BelongsToOrganization/.test(text);
      if (inApi && fillable && /['"]organization_id['"]/.test(fillable[1]))
        add('fillable-tenant', 'error', file, lineOf(text, fillable.index), 'organization_id is fillable. The server must set it.');
      if (/Scopes\/[^/]+\.php$/.test(path)) {
        const body = text.match(/function\s+apply\s*\([^)]*\)\s*(?::\s*void\s*)?\{([\s\S]*?)\n\s*\}/)?.[1];
        if (body !== undefined && !body.trim()) add('empty-scope', 'warning', file, 1, 'The global scope is empty, so it protects nothing. Fill it in or delete it.');
      }
      const name = basename(file, '.php');
      if (/class\s+\w+\s+extends\s+RhinoModel\b/.test(text) && !paths.some((item) => item.path.endsWith(`/Policies/${name}Policy.php`) || item.path === `Policies/${name}Policy.php`))
        add('missing-policy', 'error', file, 1, `No ${name}Policy found.`);
    }
    if (/(^|\/)Policies\//.test(path)) {
      if (/class\s+\w+Policy\b(?!\s+extends)/.test(text)) add('plain-policy', 'error', file, 1, 'Does not extend ResourcePolicy, so role permissions are not checked: any signed-in user may pass. Check who can delete.');
      each(text, /function\s+(viewAny|view|create|update|delete|restore|forceDelete|viewTrashed)\s*\([^)]*\)[^{]*\{([\s\S]*?)\n    \}/g, (match, line) => {
        if (/extends\s+ResourcePolicy/.test(text) && !/parent::/.test(match[2]) && !/^\s*return\s+false;\s*$/.test(match[2]))
          add('policy-parent', 'warning', file, line, `${match[1]}() does not call parent::, so the role permission is not checked.`);
      });
    }
    each(text, /(?:request\(\)|\$request)->(?:get|input)\(\s*['"]organization(?:_id)?['"]/g, (_, line) =>
      add('client-tenant', 'error', file, line, 'Takes the organization from client input. Use the route organization.'));
  }

  // ------------------------------------------------------------------ Rails
  if (path.endsWith('.rb')) {
    if (/(^|\/)app\/controllers\//.test(path)) {
      each(text, /^\s*def\s+(index|create|update|destroy)\b/gm, (match, line) =>
        add('crud-controller', 'error', file, line, `${basename(file)}#${match[1]} looks like CRUD. Use the generated API.`));
      if (rubyModels.size) each(text, new RegExp(`(?<!Rhino\\.query\\()\\b(${alternatives(rubyModels)})\\.(where|find\\w*|all|create!?|includes|count|order|first|pluck|joins)\\b`, 'g'), (match, line) =>
        IDENTITY.has(match[1])
          ? add('identity-query', 'warning', file, line, `Reads ${match[1]} directly. Fine to identify the caller, not to return data.`)
          : add('raw-query', 'error', file, line, `${match[1]}.${match[2]} skips the tenant boundary. Use Rhino.query(${match[1]}).`));
    }
    if (/(^|\/)app\/models\//.test(path) && text.split('\n').length > MAX_MODEL_LINES)
      add('fat-model', 'warning', file, 1, `${text.split('\n').length} lines. Move behaviour to concerns.`);
    each(text, /permit\([^)]*:organization_id/g, (_, line) => add('client-tenant', 'error', file, line, 'Accepts organization_id from the client.'));
  }

  // ------------------------------------------------------ NestJS and client
  if (/\.(tsx?|jsx?)$/.test(path)) {
    if (/\.controller\.ts$/.test(path)) {
      each(text, /\bprisma\.(\w+)\.(findMany|findFirst|findUnique|create|update|delete|count|aggregate|groupBy|upsert|deleteMany|updateMany)\w*\s*\(/g, (match, line) =>
        IDENTITY.has(match[1][0].toUpperCase() + match[1].slice(1))
          ? add('identity-query', 'warning', file, line, `Reads ${match[1]} directly. Fine to identify the caller, not to return data.`)
          : add('raw-query', 'error', file, line, `prisma.${match[1]}.${match[2]}() skips tenant and policy. Use ResourceScopeService.`));
      each(text, /@(Put|Patch|Delete)\s*\(/g, (match, line) =>
        add('crud-controller', 'warning', file, line, `@${match[1]} in a custom controller is often CRUD. Confirm that it is not.`));
    } else if (/from\s+['"]react['"]|rhino-react|\.(tsx|jsx)$/.test(text + path)) {
      const isApiFile = /(^|\/)(api|\w+Api)\.[jt]sx?$/.test(path);
      each(text, /\b(?:api|axios|http|client)\.(get|post|put|patch|delete)\s*(?:<[^>()]*>)?\(\s*([`'"][^`'"]*)?/g, (match, line) => {
        const url = match[2] ?? '';
        if (/\/computed\b/.test(url)) add('client-bypass', 'error', file, line, 'Calls /computed by hand. Use useModelComputedAttributes.');
        else if (/nested/.test(url)) add('client-bypass', 'error', file, line, 'Calls the nested endpoint by hand. Use useNestedOperations.');
        else if (['put', 'patch', 'delete'].includes(match[1])) add('client-bypass', 'error', file, line, `${match[1].toUpperCase()} by hand. Use useModelUpdate or useModelDelete.`);
        else if (!isApiFile) add('client-bypass', 'warning', file, line, `${match[1].toUpperCase()} outside api.ts. If it is CRUD use a hook, otherwise move it to api.ts and say why.`);
      });
      each(text, /\bfetch\s*\(\s*[`'"](?!https?:\/\/)/g, (_, line) => add('client-bypass', 'warning', file, line, 'fetch() to the API. Use a Rhino hook.'));
      each(text, /\.map\(/g, (match, line) => {
        if (/\buse(?:Model\w+|NestedOperations)\s*(?:<[^>]*>)?\(/.test(callArguments(text, match.index + match[0].length)))
          add('request-per-row', 'error', file, line, 'Rhino hook inside a loop: one request per row, and it breaks the rules of hooks.');
      });
      each(text, /export\s+(?:default\s+)?function\s+\w*(?:Row|Cell|ListItem)\b/g, (match, line) => {
        const body = text.slice(match.index, match.index + 1500).split(/\n}\s*\n/)[0];
        if (/\buseModel(Index|Show|ComputedAttributes|Infinite)\s*(?:<[^>]*>)?\(/.test(body))
          add('request-per-row', 'warning', file, line, 'Loads data inside a row component. Use includes or a computed attribute in the list.');
      });
      each(text, /:\s*\w+(?:\??\.\w+)*\s*\?\?\s*(?:0|-1)\s*[,}]/g, (match, line) => {
        if (/filters\s*:\s*\{[^}]*$/.test(text.slice(Math.max(0, match.index - 200), match.index + 1)))
          add('impossible-filter', 'warning', file, line, 'Filter with a fake id still sends a request. Use { enabled: !!id }.');
      });
      each(text, /pagination\??\.total\s*\?\?\s*[\w.?]+\.length/g, (_, line) =>
        add('fake-total', 'warning', file, line, 'Falls back to the length of the page. Expose X-Total in CORS instead.'));
    }
  }
}

const unique = [...new Map(findings.map((item) => [`${item.rule}|${item.file}|${item.line}|${item.message}`, item])).values()]
  .sort((a, b) => a.level.localeCompare(b.level) || a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file) || a.line - b.line);
const errors = unique.filter((item) => item.level === 'error').length;

if (flag('--json')) console.log(JSON.stringify(unique, null, 2));
else {
  let rule = '';
  for (const item of unique) {
    if (item.rule !== rule) console.log(`\n${item.level === 'error' ? '✗' : '!'} ${(rule = item.rule)}`);
    console.log(`  ${item.file}:${item.line}  ${item.message}`);
  }
  console.log(`\n${files.length} files read. ${errors} likely violation${errors === 1 ? '' : 's'}, ${unique.length - errors} to check.`);
  if (unique.length) console.log('These are heuristics: read each one before changing code.');
  if (!existsSync(join(root, '.rhino'))) console.log('Note: there is no .rhino/ here. Is this the project root?');
}
process.exit(flag('--strict') && errors ? 1 : 0);
