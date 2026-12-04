import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import * as state from '../cli-template/deploy/update-state.js';

const require = createRequire(import.meta.url);
const remotePath = 'cli-template/.agents/skills/deploy/scripts/remote.js';

test('dependency, build and documentation inputs', () => {
  assert.deepEqual(state.classifyChanges(['README.md']), { dependencies: false, build: false });
  for (const file of ['yarn.lock', 'package.json', 'patches/fix.patch']) {
    assert.deepEqual(state.classifyChanges([file]), { dependencies: true, build: true });
  }
  for (const file of ['tsconfig.json', 'scripts/copy-assets.js', 'src/server.ts', 'assets/icon.png']) {
    assert.equal(state.classifyChanges([file]).build, true);
  }
});

test('pending state survives a new reader and damaged state requests full retry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-update-'));
  try {
    const file = path.join(dir, '.git', 'pending.json');
    assert.equal(state.readPending(file), null);
    state.writePending(file, { dependencies: true, build: true });
    assert.deepEqual(state.readPending(file), { dependencies: true, build: true });
    fs.writeFileSync(file, '{');
    assert.deepEqual(state.readPending(file), { dependencies: true, build: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('readiness retries and rejects a service that remains unavailable', async () => {
  let attempts = 0;
  await state.waitForHealth('http://localhost/health', {
    attempts: 3,
    delay: 0,
    fetcher: async () => ({ status: ++attempts === 3 ? 204 : 503 }),
  });
  assert.equal(attempts, 3);
  await assert.rejects(
    state.waitForHealth('http://localhost/health', {
      attempts: 2,
      delay: 0,
      fetcher: async () => ({ status: 302 }),
    }),
    /health check failed/,
  );
});

test('failed build after Git reset is retried with identical HEAD; success requires health', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-retry-'));
  const pendingFile = path.join(dir, 'pending.json');
  const source = fs.readFileSync('cli-template/update.js', 'utf8');
  const main = source.slice(source.indexOf('async function main()'), source.indexOf('// Handle process termination'));
  let head = 'old';
  let builds = 0;
  let healthFails = false;
  const verdicts = [];
  const processMock = { exitCode: 0 };
  const context = vm.createContext({
    ...state,
    pendingFile,
    checkStatusFile: path.join(dir, 'check_status.log'),
    process: processMock,
    nodeVersion: null,
    DEFAULT_NODE_VERSION: '22',
    runTimeLogFile: path.join(dir, 'run.log'),
    lastDeployLogFile: path.join(dir, 'last.log'),
    CWD: dir,
    path,
    logBuffer: '',
    fs: { ...fs, existsSync: (file) => ['node_modules', 'dist'].includes(file) || fs.existsSync(file) },
    logTryUpdate() {},
    logIt() {},
    logError() {},
    nowPretty: () => '',
    colorG: { y: (s) => s },
    parseArgs: () => ({}),
    getServiceName: () => ({ serviceName: 'app', serviceNamePM: 'app--prod' }),
    loadConfig: () => ({ branch: 'main', healthUrl: 'http://localhost/health' }),
    execCommand: (command) => {
      if (command === 'git rev-parse HEAD') {
        return head;
      }
      if (command.startsWith('git rev-parse origin/')) {
        return 'new';
      }
      if (command === 'git branch --show-current') {
        return 'main';
      }
      if (command.startsWith('git diff --name-only HEAD')) {
        return head === 'old' ? 'src/app.ts' : '';
      }
      if (command.startsWith('git reset --hard')) {
        head = 'new';
      }
      return '';
    },
    reinstallDependencies() {},
    buildQuasar() {},
    restartService() {},
    systemctlServiceExists: () => true,
    compile: () => {
      if (++builds === 1) {
        throw new Error('Build failed');
      }
    },
    waitForHealth: async () => {
      if (healthFails) {
        throw new Error('Health failed');
      }
    },
    writeStatus: (status) => verdicts.push(status),
    sendNotifications: async () => {},
  });
  try {
    vm.runInContext(main, context);
    await vm.runInContext('main()', context);
    assert.equal(head, 'new');
    assert.equal(processMock.exitCode, 1);
    assert.equal(state.readPending(pendingFile).build, true);
    healthFails = true;
    await vm.runInContext('main()', context);
    assert.equal(builds, 2);
    assert.equal(fs.existsSync(pendingFile), true);
    healthFails = false;
    processMock.exitCode = 0;
    await vm.runInContext('main()', context);
    assert.equal(builds, 3);
    assert.equal(fs.existsSync(pendingFile), false);
    assert.deepEqual(verdicts, ['FAIL', 'FAIL', 'SUCCESS']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

// The deploy orchestrator is an ES module that runs main() only when launched directly. The sandbox drops its
// module lines and maps the script folder to a temporary skill, so every ssh call is intercepted in-process.
function remoteBody() {
  const body = fs
    .readFileSync(remotePath, 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export \{.*$/gm, '')
    .replace(/^if \(process\.argv\[1\].*$/gm, '')
    .replaceAll('import.meta.dirname', '__dirname');
  assert.doesNotMatch(body, /^(?:import\s|export\s*\{)/m);
  assert.equal(body.includes('import.meta'), false);
  return body;
}

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-remote-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const skill = path.join(dir, '.agents', 'skills', 'deploy');
  const calls = [];
  const output = [];
  const errors = [];
  let status = 0;
  const processMock = {
    argv: [],
    exitCode: 0,
    exit: (code) => {
      throw new Error(`exit ${code}`);
    },
  };
  const context = vm.createContext({
    fs,
    path,
    Buffer,
    __dirname: path.join(skill, 'scripts'),
    console: {
      log: (...args) => output.push(args.join(' ')),
      error: (...args) => errors.push(args.join(' ')),
    },
    process: processMock,
    spawnSync: (command, args, options) => {
      calls.push({ command, args, options });
      return { status: typeof status === 'function' ? status(args) : status };
    },
  });
  vm.runInContext(remoteBody(), context);
  return {
    dir,
    skill,
    calls,
    output,
    errors,
    processMock,
    context,
    setStatus: (value) => {
      status = value;
    },
    run: (args) => {
      processMock.argv = ['node', 'remote.js', ...args];
      vm.runInContext('main()', context);
    },
  };
}

function prepare(s) {
  fs.mkdirSync(path.join(s.skill, 'docker'), { recursive: true });
  // The real Dockerfile, so the image build below is checked for the optional progress script and srv.js.
  fs.copyFileSync('cli-template/.agents/skills/deploy/docker/Dockerfile', path.join(s.skill, 'docker', 'Dockerfile'));
  fs.writeFileSync(path.join(s.dir, 'package.json'), '{"name":"example"}');
  const key = path.join(s.dir, 'key');
  fs.writeFileSync(key, 'PRIVATE_KEY_TEST');
  return key;
}

function installation(s, alias, { mode, key, replace = {} }) {
  const folder = path.join(s.skill, 'configs', alias);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'rules.md'), 'Rules');
  let config = `server:
  host: ${alias}.example.com
  user: root
  keyPath: ${key}
deployment:
  mode: ${mode}
git:
  repoUrl: git@example.com:repo
  deployKeyPath: ${key}
mcp:
  dns: ${alias}.example.com
project:
  branch: main
update:
  healthUrl: http://localhost:9876/health
  telegram:
    botToken: "SECRET # token"
    chatId: "00123"
  smtp:
    pass: "SMTP # secret"
`;
  for (const [from, to] of Object.entries(replace)) {
    assert.ok(config.includes(from), `fixture lacks: ${from}`);
    config = config.replace(from, to);
  }
  fs.writeFileSync(path.join(folder, 'config.yaml'), config);
  fs.writeFileSync(path.join(folder, 'local.yaml'), 'webServer:\n  port: 9876\nsecret: SECRET_TEST\n');
}

test('named targets, argument separation, private delivery and failure propagation without SSH', (t) => {
  const s = sandbox(t);
  const key = prepare(s);
  for (const alias of ['dev-1', 'prod-2']) {
    installation(s, alias, { mode: alias === 'prod-2' ? 'docker' : 'systemd', key });
  }
  const { calls, output, processMock, run } = s;
  assert.throws(() => run(['status']), /exit 1/);
  assert.throws(() => run(['--server', '../dev-1', 'status']), /exit 1/);
  assert.throws(() => run(['--server', '_example', 'status']), /exit 1/);
  assert.throws(() => run(['--server', 'missing', 'status']), /exit 1/);
  run(['--server', 'dev-1', 'show']);
  run(['show', '--server', 'prod-2']);
  assert.equal(calls.length, 0);
  assert.match(output.join('\n'), /example-dev-1/);
  assert.match(output.join('\n'), /example-prod-2/);
  assert.doesNotMatch(output.join('\n'), /SECRET_TEST|PRIVATE_KEY_TEST/);
  const selected = vm.runInContext("selectServer(['--server', 'dev-1', 'exec', '--', '--server', 'child'])", s.context);
  assert.deepEqual(Array.from(selected.rest), ['exec', '--', '--server', 'child']);
  run(['--server', 'dev-1', 'show']);
  const deployment = vm.runInContext('loadConfig("dev-1")', s.context);
  assert.equal(deployment.deploymentMode, 'systemd');
  assert.equal(deployment.statePath, '/opt/node/example-dev-1/data-cache');
  const generated = require('yaml').parse(deployment.deployConfigYaml);
  assert.equal(generated.branch, 'main');
  assert.equal(generated.healthUrl, 'http://localhost:9876/health');
  assert.equal(generated.telegram.botToken, 'SECRET # token');
  assert.equal(generated.telegram.chatId, '00123');
  assert.equal(generated.smtp.pass, 'SMTP # secret');
  assert.equal(generated.server, undefined);
  assert.equal(generated.git, undefined);
  const legacyFile = path.join(s.skill, 'configs', 'dev-1', 'config.yml');
  fs.writeFileSync(legacyFile, 'branch: old');
  assert.throws(() => run(['--server', 'dev-1', 'show']), /exit 1/);
  fs.unlinkSync(legacyFile);
  run(['--server', 'dev-1', 'deploy']);
  const script = calls.at(-1).options.input;
  assert.match(script, /node deploy\/srv\.js install --refresh/);
  assert.match(script, /if \[ -f scripts\/runtime\/run-progress\.js \]; then/);
  assert.match(script, /systemctl restart example-dev-1--prod/);
  assert.match(script, /command -v restart/);
  assert.match(script, /restart add "\$CANDIDATE" example-dev-1--prod/);
  assert.match(script, /git clean -fd -e '\/data-cache\/'/);
  assert.doesNotMatch(script, /docker create|docker cp/);
  assert.doesNotMatch(script, /-e (GIT_SSH_KEY|CONFIG_LOCAL|DEPLOY_CONFIG)/);
  run(['--server', 'dev-1', 'uninstall', '--yes']);
  const uninstallScript = calls.at(-1).options.input;
  assert.match(uninstallScript, /restart del "\$ALIAS"/);
  assert.match(uninstallScript, /systemctl disable --now example-dev-1--prod/);
  assert.match(uninstallScript, /rm -rf -- "\$PROJECT_PATH"/);
  assert.match(uninstallScript, /Removed systemd state with project path: \$STATE_PATH/);
  assert.doesNotMatch(uninstallScript, /docker rm|docker rmi/);
  run(['--server', 'prod-2', 'deploy']);
  const dockerScript = calls.findLast((call) => call.options?.input?.includes('docker create')).options.input;
  assert.match(dockerScript, /docker create/);
  assert.match(dockerScript, /docker cp/);
  assert.match(dockerScript, /-v '\/opt\/node\/example-prod-2':\/opt\/node\/example-prod-2/);
  const image = calls.find((call) => call.options?.input?.includes('FROM ubuntu')).options.input;
  assert.match(image, /if \[ -f scripts\/runtime\/run-progress\.js \]; then/);
  assert.match(image, /node deploy\/srv\.js install/);
  for (const alias of ['dev-1', 'prod-2']) {
    for (const command of ['status', 'updatelog']) {
      run(['--server', alias, command]);
      const report = calls.at(-1).options.input;
      assert.match(report, new RegExp(`deploy__example-${alias}__check_status[.]log`));
      assert.match(report, new RegExp(`deploy__example-${alias}__status[.]log`));
    }
  }
  run(['--server', 'prod-2', 'uninstall', '--yes']);
  const dockerUninstallScript = calls.at(-1).options.input;
  assert.match(dockerUninstallScript, /docker rm -f example-prod-2/);
  assert.match(dockerUninstallScript, /docker rmi -f "\$IMAGE_ID"/);
  assert.match(dockerUninstallScript, /Preserved state path: \$STATE_PATH/);
  assert.doesNotMatch(dockerUninstallScript, /rm -rf -- "\$STATE_PATH"/);
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
  if (fs.existsSync(bash)) {
    run(['--server', 'dev-1', 'push-config']);
    for (const call of calls) {
      if (call.args.at(-1) === 'bash -l') {
        const syntax = spawnSync(bash, ['-n'], { input: call.options.input, encoding: 'utf8' });
        assert.equal(syntax.status, 0, syntax.stderr);
      }
    }
  }
  assert.doesNotMatch(calls.map((call) => call.args.join(' ')).join('\n'), /PRIVATE_KEY_TEST|SECRET_TEST/);
  s.setStatus(7);
  run(['--server', 'dev-1', 'update']);
  assert.equal(processMock.exitCode, 7);
});

test('ordered connection routes select the first reachable host, and every route is printed', (t) => {
  const s = sandbox(t);
  const key = prepare(s);
  installation(s, 'prod-2', {
    mode: 'docker',
    key,
    replace: {
      '  host: prod-2.example.com\n': `  connections:
    - host: first.example.com
      port: 2222
    - host: second.example.com
      port: 2322
  hostKeyAlias: shared-key
`,
    },
  });
  s.setStatus((args) => (args.at(-1) === 'true' && args.at(-2) === 'root@first.example.com' ? 255 : 0));
  s.run(['--server', 'prod-2', 'show']);
  assert.deepEqual(JSON.parse(s.output.at(-1)).connections, [
    { host: 'first.example.com', port: '2222' },
    { host: 'second.example.com', port: '2322' },
  ]);
  assert.equal(s.calls.length, 0, 'show never connects');

  s.run(['--server', 'prod-2', 'status']);
  const command = s.calls.findLast((call) => call.args.at(-1) !== 'true');
  assert.equal(command.args.at(-2), 'root@second.example.com');
  assert.equal(command.args[command.args.indexOf('-p') + 1], '2322');
  assert.match(s.output.join('\n'), /SSH connection established via second\.example\.com:2322/);
  assert.match(s.errors.join('\n'), /Connection to first\.example\.com:2222 failed\./);

  s.run(['--server', 'prod-2', 'ssh']);
  const routes = s.output.filter((line) => line.startsWith('ssh '));
  assert.equal(routes.length, 2);
  assert.match(routes[0], /-p 2222 .*HostName=first\.example\.com -o IdentitiesOnly=yes -o HostKeyAlias=shared-key/);
  assert.match(routes[1], /-p 2322 .*root@second\.example\.com$/);

  s.setStatus(255);
  assert.throws(() => s.run(['--server', 'prod-2', 'status']), /exit 1/);
  assert.match(s.errors.at(-1), /Could not connect to the server at any of the configured addresses\./);
});

test('a remote deploy key is accepted in systemd mode only and is never uploaded', (t) => {
  const s = sandbox(t);
  const key = prepare(s);
  const localKey = `  deployKeyPath: ${key}\n`;
  installation(s, 'prod-2', { mode: 'docker', key, replace: { [localKey]: `  useRemoteDeployKey: 'true'\n` } });
  assert.throws(() => s.run(['--server', 'prod-2', 'deploy']), /exit 1/);
  assert.match(s.errors.at(-1), /git\.useRemoteDeployKey is available only in systemd mode/);
  assert.equal(s.calls.length, 0);

  installation(s, 'dev-1', {
    mode: 'systemd',
    key,
    replace: { [localKey]: `  useRemoteDeployKey: true\n  deployKeyPath: ${path.join(s.skill, 'missing-key')}\n` },
  });
  s.run(['--server', 'dev-1', 'deploy']);
  const script = s.calls.at(-1).options.input;
  assert.match(script, /DEPLOY_KEY="\$HOME\/\.ssh\/example-dev-1-deploy"/);
  assert.match(script, /test -s "\$DEPLOY_KEY"/);
  assert.doesNotMatch(script, /PRIVATE_KEY_TEST|id_ed25519/);
});

test('installation YAML reader accepts block lists of maps and keeps nested mappings intact', (t) => {
  const s = sandbox(t);
  const sample = [
    'server:',
    '  user: root   # inline comment',
    '  connections:',
    '    - host: a.example.com',
    '      port: 2222',
    '      options:',
    '        keep: yes',
    '    - host: b.example.com',
    'git:',
    "  repoUrl: 'git@example.com:repo'",
  ].join('\n');
  const parsed = JSON.parse(vm.runInContext(`JSON.stringify(parseYaml(${JSON.stringify(sample)}))`, s.context));
  assert.deepEqual(parsed, {
    server: {
      user: 'root',
      connections: [{ host: 'a.example.com', port: '2222', options: { keep: 'yes' } }, { host: 'b.example.com' }],
    },
    git: { repoUrl: 'git@example.com:repo' },
  });
});
