'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BIN = path.join(__dirname, '..', 'bin', 'install.js');
const SKILL_SRC = path.join(__dirname, '..', 'skills', 'ship-feature', 'SKILL.md');

function run(args, { home, cwd } = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd: cwd || os.tmpdir(),
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
  });
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sf-'));
}

test('installs into ~/.claude/skills by default', () => {
  const home = tmp();
  const r = run([], { home });
  assert.strictEqual(r.status, 0, r.stderr);
  const dest = path.join(home, '.claude', 'skills', 'ship-feature', 'SKILL.md');
  assert.ok(fs.existsSync(dest));
  assert.strictEqual(fs.readFileSync(dest, 'utf8'), fs.readFileSync(SKILL_SRC, 'utf8'));
});

test('--project installs into ./.claude/skills', () => {
  const home = tmp(), proj = tmp();
  const r = run(['--project'], { home, cwd: proj });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'skills', 'ship-feature', 'SKILL.md')));
  assert.ok(!fs.existsSync(path.join(home, '.claude')));
});

test('--dir installs into a custom folder', () => {
  const home = tmp(), dir = tmp();
  const r = run(['--dir', dir], { home });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(dir, 'ship-feature', 'SKILL.md')));
});

test('re-running is a no-op when already up to date', () => {
  const home = tmp();
  run([], { home });
  const r = run([], { home });
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /Already up to date/);
});

test('refuses to overwrite a modified copy without --force, backs up with --force', () => {
  const home = tmp();
  run([], { home });
  const skillDir = path.join(home, '.claude', 'skills', 'ship-feature');
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), 'my local edits');

  const refused = run([], { home });
  assert.strictEqual(refused.status, 1);
  assert.match(refused.stderr, /--force/);
  assert.strictEqual(fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'), 'my local edits');

  const forced = run(['--force'], { home });
  assert.strictEqual(forced.status, 0, forced.stderr);
  const backups = fs.readdirSync(path.dirname(skillDir)).filter((n) => n.startsWith('ship-feature.bak-'));
  assert.strictEqual(backups.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(path.dirname(skillDir), backups[0], 'SKILL.md'), 'utf8'), 'my local edits');
  assert.strictEqual(fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'), fs.readFileSync(SKILL_SRC, 'utf8'));
});

test('--uninstall removes the skill', () => {
  const home = tmp();
  run([], { home });
  const r = run(['--uninstall'], { home });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'skills', 'ship-feature')));
});

test('unknown options fail with a helpful message', () => {
  const r = run(['--nope'], { home: tmp() });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /Unknown option/);
});

test('skill frontmatter has name and description', () => {
  const text = fs.readFileSync(SKILL_SRC, 'utf8');
  const fm = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fm, 'frontmatter block present');
  assert.match(fm[1], /^name: ship-feature$/m);
  assert.match(fm[1], /^description: .{50,}/m);
});
