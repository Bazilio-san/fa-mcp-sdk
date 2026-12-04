// Перенос локальных секретов между компьютерами средствами Node.js и JavaScript.
// Скрипт одинаков во всех проектах; дополнительные файлы проекта перечисляет scripts/zip-secrets.txt.
// node scripts/zip-secrets.js [pack [-u <алиас разработчика>] | unpack [--force]]
// С ключом -u применяются явные правила разработчика из scripts/developer-secrets.local.yaml.
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { parseDocument } from 'yaml';
import {
  mkdtempSync,
  existsSync,
  readdirSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join, relative, resolve, dirname, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ARCHIVE = 'secrets.local.zip';
// Общий для всех проектов состав архива.
const COMMON_FILES = [
  'servers.local.md',
  '.claude/settings.local.json',
  '.env',
  '.env.local',
  '.env.development.local',
  '.env.test.local',
  '.env.production.local',
  'config/local.yaml',
  'config/local.yml',
  'config/access.local.yaml',
  '.agents/skills/deploy/config/deploy.local.yaml',
  '.agents/skills/deploy/config/local.yaml',
];
// Необязательный список дополнительных файлов проекта: всё до строки-отделителя из знаков «=» — описание формата.
const EXTRA_LIST = 'scripts/zip-secrets.txt';
const EXTRA_SEPARATOR = /^={5,}\s*$/;
// Папки, которые не просматриваются при отборе файлов по регулярным выражениям.
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.junie',
  '.idea',
  '.run',
  '.runtime',
  '_archive',
  '_input',
  '_logs',
  '_misc_',
  '_temp',
  '_tmp',
]);
const DEVELOPER_SECRETS = 'scripts/developer-secrets.local.yaml';

function ruleError(index, detail) {
  throw new Error(`Не выполнено правило замены #${index + 1}: ${detail} Архив не создан.`);
}

function parseReplacements(source, alias) {
  const document = parseDocument(source);
  if (document.errors.length) {
    throw new Error('Не удалось разобрать личные настройки разработчиков как YAML; проверьте формат файла.');
  }
  const developers = document.toJS()?.developers;
  const rules = developers && Object.hasOwn(developers, alias) ? developers[alias]?.replacements : null;
  if (!Array.isArray(rules) || !rules.length) {
    throw new Error(`Для разработчика «${alias}» не задан непустой список замен (replacements).`);
  }
  return rules;
}

function applyReplacements(input, rules, summary) {
  const output = Object.assign(Object.create(null), input);
  for (const [index, rule] of rules.entries()) {
    if (
      !rule ||
      !Array.isArray(rule.files) ||
      !rule.files.length ||
      !Object.hasOwn(rule, 'value') ||
      !['yaml', 'json', 'text'].includes(rule.format)
    ) {
      ruleError(index, 'нужны список файлов, формат и новое значение.');
    }
    fileLoop: for (const name of rule.files) {
      const skip = () => {
        const search = Object.hasOwn(rule, 'pattern')
          ? rule.pattern
          : rule.format === 'text'
            ? `искомый текст ${JSON.stringify(rule.find)}`
            : `путь к полю ${JSON.stringify(rule.path)}`;
        summary.skipped.push(`В «${name}» замена пропущена: ${search}`);
      };
      if (typeof name !== 'string' || name === DEVELOPER_SECRETS) {
        ruleError(index, 'целевой файл запрещён или его путь задан неверно.');
      }
      if (!Object.hasOwn(output, name)) {
        skip();
        continue;
      }
      const source = output[name].toString('utf8');
      let text;
      if (rule.format === 'text') {
        if (Object.hasOwn(rule, 'pattern')) {
          if (
            Object.hasOwn(rule, 'find') ||
            typeof rule.pattern !== 'string' ||
            !rule.pattern ||
            typeof rule.value !== 'string' ||
            (rule.flags !== undefined && typeof rule.flags !== 'string')
          ) {
            ruleError(index, 'задайте только pattern, необязательные flags и строковое значение.');
          }
          let expression;
          try {
            expression = new RegExp(rule.pattern, rule.flags ?? 'g');
          } catch {
            ruleError(index, 'регулярное выражение или его флаги некорректны.');
          }
          if (!expression.test(source)) {
            skip();
            continue;
          }
          expression.lastIndex = 0;
          text = source.replace(expression, rule.value);
          output[name] = Buffer.from(text);
          summary.applied += 1;
          continue;
        }
        if (rule.flags !== undefined) {
          ruleError(index, 'флаги применимы только к регулярному выражению (pattern).');
        }
        if (typeof rule.find !== 'string' || !rule.find || typeof rule.value !== 'string') {
          ruleError(index, 'для текстовой замены нужны непустая искомая строка и строковое значение.');
        }
        if (!source.includes(rule.find)) {
          skip();
          continue;
        }
        text = source.split(rule.find).join(rule.value);
      } else {
        const keys = Array.isArray(rule.path) ? rule.path : typeof rule.path === 'string' ? rule.path.split('.') : [];
        if (
          !keys.length ||
          keys.some((key) => !((typeof key === 'string' && key.length) || (Number.isInteger(key) && key >= 0)))
        ) {
          ruleError(index, 'путь к полю должен быть строкой с точками или списком ключей и индексов.');
        }
        if (rule.format === 'yaml') {
          const document = parseDocument(source);
          if (document.errors.length) {
            ruleError(index, 'файл YAML некорректен.');
          }
          if (!document.hasIn(keys)) {
            skip();
            continue;
          }
          document.setIn(keys, rule.value);
          text = document.toString();
        } else {
          let data;
          try {
            data = JSON.parse(source);
          } catch {
            ruleError(index, 'файл JSON некорректен.');
          }
          let parent = data;
          for (const key of keys.slice(0, -1)) {
            if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, key)) {
              skip();
              continue fileLoop;
            }
            parent = parent[key];
          }
          const key = keys.at(-1);
          if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, key)) {
            skip();
            continue;
          }
          Object.defineProperty(parent, key, {
            value: rule.value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
          text = `${JSON.stringify(data, null, 2)}\n`;
        }
      }
      output[name] = Buffer.from(text);
      summary.applied += 1;
    }
  }
  return output;
}

function loadDeveloper(alias) {
  const file = join(ROOT, DEVELOPER_SECRETS);
  if (!existsSync(file)) {
    throw new Error('Не найден файл личных правил разработчиков (scripts/developer-secrets.local.yaml).');
  }
  return parseReplacements(readFileSync(file, 'utf8'), alias);
}
// Правила из scripts/zip-secrets.txt: строка — путь от корня проекта, строка вида /шаблон/флаги — регулярное
// выражение для путей файлов. Пустые строки и строки с «#» в начале пропускаются.
function readExtraRules() {
  const rules = { files: [], patterns: [] };
  const file = join(ROOT, EXTRA_LIST);
  if (!existsSync(file)) {
    return rules;
  }
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const separator = lines.findIndex((line) => EXTRA_SEPARATOR.test(line));
  for (const raw of lines.slice(separator + 1)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const regex = /^\/(.+)\/([a-z]*)$/.exec(line);
    if (!regex) {
      rules.files.push(line.replaceAll('\\', '/'));
      continue;
    }
    try {
      rules.patterns.push(new RegExp(regex[1], regex[2].replace(/[gy]/g, '')));
    } catch (error) {
      throw new Error(`В ${EXTRA_LIST} неверное регулярное выражение ${line}: ${error.message}`);
    }
  }
  return rules;
}
let extraRules = null;
function extra() {
  extraRules ??= readExtraRules();
  return extraRules;
}
// Пути всех файлов проекта относительно корня, кроме папок SKIP_DIRS и символических ссылок.
function projectFiles(dir = '', found = []) {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const name = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) {
      projectFiles(name, found);
    } else if (entry.isFile()) {
      found.push(name);
    }
  }
  return found;
}
function collectFiles() {
  const { files: extraFiles, patterns } = extra();
  const files = new Set([...COMMON_FILES, ...extraFiles]);
  if (patterns.length) {
    for (const name of projectFiles()) {
      if (patterns.some((pattern) => pattern.test(name))) {
        files.add(name);
      }
    }
  }
  return [...files].filter((name) => {
    if (name === DEVELOPER_SECRETS) {
      return false;
    }
    const full = join(ROOT, name);
    if (!existsSync(full)) {
      return false;
    }
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error('Секретные файлы не должны быть символическими ссылками.');
    }
    return stat.isFile();
  });
}

function allowed(name) {
  const { files, patterns } = extra();
  return (
    name !== DEVELOPER_SECRETS &&
    (COMMON_FILES.includes(name) || files.includes(name) || patterns.some((pattern) => pattern.test(name)))
  );
}
function targetPath(name) {
  if (
    name.includes('\\') ||
    name.includes(':') ||
    name.split('/').some((part) => !part || part === '.' || part === '..') ||
    !allowed(name)
  ) {
    throw new Error('Архив содержит неожиданный путь; распаковка отменена.');
  }
  const target = resolve(ROOT, name);
  const rel = relative(ROOT, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('Путь выходит за пределы проекта.');
  }
  let current = ROOT;
  for (const part of rel.split(sep)) {
    current = join(current, part);
    try {
      if (lstatSync(current).isSymbolicLink()) {
        throw new Error('Символические ссылки в путях секретов запрещены.');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
  if (existsSync(target) && !lstatSync(target).isFile()) {
    throw new Error('Вместо целевого файла существует каталог.');
  }
  return target;
}
// Внешние программы получают только временные копии; извлечение идёт в память, не в рабочие файлы.
const require = createRequire(import.meta.url);
const externalPrograms = [
  { name: 'zip', pack: 'zip', read: 'unzip' },
  ...['7z', '7zz', 'C:/Program Files/7-Zip/7z.exe'].map((exe) => ({ name: '7-Zip', pack: exe, read: exe })),
  ...['WinRAR', 'C:/Program Files/WinRAR/WinRAR.exe'].map((exe) => ({ name: 'WinRAR', pack: exe, read: exe })),
  { name: 'rar', read: 'rar' },
];
function fallbackLibrary() {
  try {
    return require('fflate');
  } catch {
    throw new Error(
      'Не удалось использовать внешние архиваторы. Установите пакет командой npm install fflate и повторите операцию.',
    );
  }
}
function temporaryArchive(action) {
  const directory = mkdtempSync(join(tmpdir(), 'fa-secrets-'));
  try {
    return action(directory);
  } finally {
    // directory создан здесь через mkdtempSync и всегда находится внутри системного временного каталога.
    rmSync(directory, { recursive: true, force: true });
  }
}
function runArchiver(exe, args, cwd, input) {
  return spawnSync(exe, args, {
    cwd,
    input,
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, LC_ALL: 'C' },
  });
}
function archiveEntries(bytes) {
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557)) {
    if (bytes.readUInt32LE(end) === 0x06054b50 && end + 22 + bytes.readUInt16LE(end + 20) === bytes.length) {
      break;
    }
    end -= 1;
  }
  if (end < Math.max(0, bytes.length - 65557)) {
    throw new Error('Не найден каталог ZIP.');
  }
  const count = bytes.readUInt16LE(end + 10);
  if (bytes.readUInt32LE(end + 4) !== 0 || bytes.readUInt16LE(end + 8) !== count || count > 1000) {
    throw new Error('Неподдерживаемый каталог ZIP.');
  }
  let offset = bytes.readUInt32LE(end + 16);
  const entries = [];
  const seen = new Set();
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Повреждён каталог ZIP.');
    }
    const size = bytes.readUInt32LE(offset + 24);
    const length = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 46, offset + 46 + length).toString('utf8');
    targetPath(name);
    total += size;
    if (seen.has(name) || total > 64 * 1024 * 1024 || bytes.readUInt16LE(offset + 8) & 1) {
      throw new Error('Недопустимое содержимое ZIP.');
    }
    seen.add(name);
    entries.push({ name, size, crc: bytes.readUInt32LE(offset + 16) });
    offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  if (offset !== end || !count) {
    throw new Error('Неподдерживаемый каталог ZIP.');
  }
  return entries;
}
function checksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function readArchive(bytes) {
  let entries;
  try {
    entries = archiveEntries(bytes);
  } catch {
    throw new Error('Архив повреждён, содержит недопустимые пути или превышает допустимый размер.');
  }
  return temporaryArchive((directory) => {
    const archive = join(directory, 'data.zip');
    writeFileSync(archive, bytes, { mode: 0o600 });
    for (const program of externalPrograms) {
      const output = Object.create(null);
      for (const entry of entries) {
        const args =
          program.name === 'zip'
            ? ['-p', archive, entry.name]
            : program.name === '7-Zip'
              ? ['e', '-so', '-spd', '-y', archive, entry.name]
              : ['p', '-inul', archive, entry.name];
        const result = runArchiver(program.read, args, directory);
        if (result.status !== 0 || result.stdout.length !== entry.size || checksum(result.stdout) !== entry.crc) {
          break;
        }
        output[entry.name] = result.stdout;
      }
      if (Object.keys(output).length === entries.length) {
        return output;
      }
    }
    const output = fallbackLibrary().unzipSync(bytes);
    if (Object.keys(output).length !== entries.length) {
      throw new Error('Состав архива не соответствует его каталогу.');
    }
    for (const entry of entries) {
      if (
        !output[entry.name] ||
        output[entry.name].length !== entry.size ||
        checksum(output[entry.name]) !== entry.crc
      ) {
        throw new Error('Проверка целостности архива завершилась ошибкой.');
      }
    }
    return output;
  });
}
function createArchive(data) {
  return temporaryArchive((directory) => {
    for (const [name, bytes] of Object.entries(data)) {
      const file = join(directory, name);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes, { mode: 0o600 });
    }
    const names = Object.keys(data);
    for (const program of externalPrograms.filter((item) => item.pack)) {
      const archive = join(directory, 'data.zip');
      rmSync(archive, { force: true });
      const args =
        program.name === 'zip'
          ? ['-q', archive, '-@']
          : program.name === '7-Zip'
            ? ['a', '-tzip', '-y', '-spd', archive, ...names]
            : ['a', '-afzip', '-r-', '-y', archive, ...names];
      const result = runArchiver(program.pack, args, directory, program.name === 'zip' ? names.join('\n') : undefined);
      if (result.status !== 0 || !existsSync(archive)) {
        continue;
      }
      const bytes = readFileSync(archive);
      try {
        const restored = readArchive(bytes);
        if (
          Object.keys(restored).length !== names.length ||
          names.some((name) => !Buffer.from(restored[name] || []).equals(data[name]))
        ) {
          continue;
        }
        console.log(`Для создания ZIP использован архиватор ${program.name}.`);
        return bytes;
      } catch {
        // Следующий архиватор получает те же исходные копии.
      }
    }
    console.log('Внешние архиваторы не удалось задействовать; используется пакет fflate.');
    return fallbackLibrary().zipSync(data, { level: 6 });
  });
}
function pack(alias) {
  const rules = alias ? loadDeveloper(alias) : [];
  const files = collectFiles();
  if (!files.length) {
    throw new Error('Локальные секретные файлы не найдены.');
  }
  const originals = Object.create(null);
  for (const name of files) {
    originals[name] = readFileSync(targetPath(name));
  }
  const summary = { applied: 0, skipped: [] };
  const data = applyReplacements(originals, rules, summary);
  const bytes = createArchive(data);
  const restored = readArchive(bytes);
  for (const name of files) {
    if (!Buffer.from(restored[name]).equals(data[name]) || !readFileSync(targetPath(name)).equals(originals[name])) {
      throw new Error('Файл изменился во время сборки; прежний архив сохранён.');
    }
  }
  const temporary = join(ROOT, `secrets.local.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes, { mode: 0o600, flag: 'wx' });
    renameSync(temporary, join(ROOT, ARCHIVE));
  } finally {
    rmSync(temporary, { force: true });
  }
  console.log(`Создан ${ARCHIVE}. Файлов в архиве: ${files.length}.`);
  for (const name of files) {
    console.log(`  ${name}`);
  }
  if (alias) {
    const skipped = summary.skipped.length ? `; пропущено: ${summary.skipped.length}` : '';
    console.log(`Для разработчика «${alias}» выполнено замен по файлам: ${summary.applied}${skipped}.`);
    for (const message of summary.skipped) {
      console.warn(message);
    }
  }
}
function unpack(force) {
  const entries = Object.entries(readArchive(readFileSync(join(ROOT, ARCHIVE))));
  const planned = entries.map(([name, bytes]) => {
    const target = targetPath(name);
    const local = existsSync(target) ? readFileSync(target) : null;
    const same = Boolean(local) && local.equals(bytes);
    return { name, bytes, target, same, conflict: Boolean(local) && !same };
  });
  const conflicts = planned.filter((entry) => entry.conflict);
  if (conflicts.length && !force) {
    for (const entry of conflicts) {
      console.error(entry.name);
    }
    throw new Error('Существующие файлы отличаются. Ничего не распаковано; для замены используйте --force.');
  }
  let written = 0;
  for (const entry of planned) {
    if (entry.same) {
      continue;
    }
    targetPath(entry.name);
    mkdirSync(dirname(entry.target), { recursive: true });
    writeFileSync(entry.target, entry.bytes, { mode: 0o600 });
    written += 1;
  }
  console.log(`Распаковано файлов: ${written}, совпадающих и пропущенных: ${planned.length - written}.`);
}
const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('-') ? args.shift() : 'pack';
try {
  const alias = args[0] === '-u' && args.length === 2 && args[1] && !args[1].startsWith('-') ? args[1] : null;
  if (command === 'pack' && (!args.length || alias)) {
    pack(alias);
  } else if (command === 'unpack' && args.every((arg) => arg === '--force')) {
    unpack(args.includes('--force'));
  } else {
    throw new Error('Использование: node scripts/zip-secrets.js [pack [-u <алиас разработчика>] | unpack [--force]]');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
