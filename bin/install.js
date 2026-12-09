#!/usr/bin/env node
'use strict';

// Installs the ship-feature skill for Claude Code.
//   npx ship-feature                 -> ~/.claude/skills/ship-feature   (all projects)
//   npx ship-feature --project       -> ./.claude/skills/ship-feature   (this repo only)
//   npx ship-feature --dir <path>    -> <path>/ship-feature
//   npx ship-feature --force         overwrite an existing, different copy (old one is backed up)
//   npx ship-feature --uninstall     remove it from the chosen location

const fs = require('fs');
const os = require('os');
const path = require('path');

const SKILL_NAME = 'ship-feature';
const SOURCE = path.join(__dirname, '..', 'skills', SKILL_NAME);
const pkg = require('../package.json');

function parseArgs(argv) {
  const opts = { project: false, force: false, uninstall: false, dir: null, help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' || a === '-p') opts.project = true;
    else if (a === '--force' || a === '-f') opts.force = true;
    else if (a === '--uninstall' || a === '-u') opts.uninstall = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-v') opts.version = true;
    else if (a === '--dir' || a === '-d') {
      opts.dir = argv[++i];
      if (!opts.dir) fail('--dir needs a path');
    } else if (a.startsWith('--dir=')) opts.dir = a.slice(6);
    else fail(`Unknown option: ${a}\nRun with --help for usage.`);
  }
  if (opts.project && opts.dir) fail('Use either --project or --dir, not both.');
  return opts;
}

function fail(msg) {
  console.error(`ship-feature: ${msg}`);
  process.exit(1);
}

const HELP = `ship-feature ${pkg.version} — installs the ship-feature skill for Claude Code

Usage: npx ship-feature [options]

  (no options)      install for your user: ~/.claude/skills/${SKILL_NAME}
  -p, --project     install into the current project: ./.claude/skills/${SKILL_NAME}
  -d, --dir <path>  install into <path>/${SKILL_NAME}
  -f, --force       replace an existing, different copy (the old one is backed up)
  -u, --uninstall   remove the skill from the chosen location
  -h, --help        show this help
  -v, --version     show the version

After installing, start Claude Code and run:  /${SKILL_NAME} <feature or issue #>
`;

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  }).sort();
}

function sameContents(a, b) {
  if (!fs.existsSync(b) || !fs.statSync(b).isDirectory()) return false;
  const fa = listFiles(a), fb = listFiles(b);
  if (fa.join('\n') !== fb.join('\n')) return false;
  return fa.every((f) => fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))));
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of listFiles(src)) {
    const to = path.join(dest, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, f), to);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return void process.stdout.write(HELP);
  if (opts.version) return void console.log(pkg.version);

  const root = opts.dir
    ? path.resolve(opts.dir)
    : opts.project
      ? path.join(process.cwd(), '.claude', 'skills')
      : path.join(os.homedir(), '.claude', 'skills');
  const target = path.join(root, SKILL_NAME);

  if (opts.uninstall) {
    if (!fs.existsSync(target)) return void console.log(`Nothing to remove at ${target}`);
    if (!fs.existsSync(path.join(target, 'SKILL.md'))) fail(`${target} doesn't look like a skill folder; not removing it.`);
    fs.rmSync(target, { recursive: true, force: true });
    return void console.log(`Removed ${target}`);
  }

  if (fs.existsSync(target)) {
    if (sameContents(SOURCE, target)) return void console.log(`Already up to date: ${target}`);
    if (!opts.force) {
      fail(`A different copy already exists at ${target}\n` +
           `Re-run with --force to replace it (your current copy will be backed up).`);
    }
    const backup = `${target}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(target, backup);
    console.log(`Backed up existing copy to ${backup}`);
  }

  copyDir(SOURCE, target);
  console.log(`Installed ${SKILL_NAME} ${pkg.version} to ${target}`);
  console.log(`\nNext: open Claude Code in a GitHub repo and run  /${SKILL_NAME} <feature description or issue #>`);
  console.log('Requires git and the GitHub CLI (gh), signed in with `gh auth login`.');
}

main();
