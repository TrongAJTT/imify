import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USE_CASES = {
  MISSING: 'missing',
  OBSOLETE: 'obsolete',
  SORT: 'sort',
  ALL: 'all',
  CLEAN: 'clean',
};

const LEGACY_NUMERIC_MAP = {
  '1': USE_CASES.MISSING,
  '2': USE_CASES.OBSOLETE,
  '3': USE_CASES.SORT,
  '4': USE_CASES.ALL,
};

const KEYWORD_ALIASES = {
  '1': USE_CASES.MISSING,
  'missing': USE_CASES.MISSING,
  'add-missing': USE_CASES.MISSING,
  'insert-missing': USE_CASES.MISSING,
  'check-missing': USE_CASES.MISSING,

  '2': USE_CASES.OBSOLETE,
  'obsolete': USE_CASES.OBSOLETE,
  'remove-obsolete': USE_CASES.OBSOLETE,
  'prune': USE_CASES.OBSOLETE,

  '3': USE_CASES.SORT,
  'sort': USE_CASES.SORT,
  'reorder': USE_CASES.SORT,
  'order': USE_CASES.SORT,

  '4': USE_CASES.ALL,
  'all': USE_CASES.ALL,
  'full': USE_CASES.ALL,
  'sync': USE_CASES.ALL,

  'clean': USE_CASES.CLEAN,
  'clean-unused': USE_CASES.CLEAN,
  'prune-unused': USE_CASES.CLEAN,
  'unused': USE_CASES.CLEAN,
};

function printHelp() {
  console.log(`
Language Sync & Cleanup Tool (imify)

Usage:
  pnpm sync:lang <target-lang> <file-name> [action-flag]
  pnpm sync:lang clean [dry-run]
  pnpm sync:lang --clean

Arguments:
  <target-lang>     Target language code (e.g., 'vi'). Folder must exist in packages/i18n/src/locales/
  <file-name>       Name of the JSON file to sync (e.g., 'inspector' or 'inspector.json')
                    or '-all' to sync all translation files.
  [action-flag]     Action keyword (default: 'all'):
                    missing  (or 1): Insert missing source keys with blank values into target.
                    obsolete (or 2): Remove target keys that do not exist in source.
                    sort     (or 3): Re-order/sort target file keys to match source file key order.
                    all      (or 4): Run 'missing', then 'obsolete', then 'sort' (recommended).

Independent Cleanup Flag (NOT part of 'all'):
  clean / --clean   Scan the entire codebase (apps & packages) for unused i18n keys and
                    remove them from the source locale files (packages/i18n/src/locales/en/)
                    as well as all target locales.

Examples:
  pnpm sync:lang vi inspector
  pnpm sync:lang vi -all missing
  pnpm sync:lang vi settings.json --case=sort
  pnpm sync:lang vi -all all
  pnpm sync:lang clean
  pnpm sync:lang --clean --dry-run
`);
}

function isPlainObject(item) {
  return item && typeof item === 'object' && !Array.isArray(item);
}

// Action 'missing' (Use case 1): Check and insert missing keys recursively
function insertMissingKeys(src, tgt) {
  const result = { ...tgt };
  for (const key in src) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      if (isPlainObject(src[key])) {
        if (!isPlainObject(result[key])) {
          result[key] = {};
        }
        result[key] = insertMissingKeys(src[key], result[key]);
      } else {
        if (!(key in result)) {
          if (Array.isArray(src[key])) {
            result[key] = [];
          } else if (typeof src[key] === 'boolean') {
            result[key] = false;
          } else if (typeof src[key] === 'number') {
            result[key] = 0;
          } else {
            result[key] = "";
          }
        }
      }
    }
  }
  return result;
}

// Action 'obsolete' (Use case 2): Remove target keys that do not exist in source recursively
function removeObsoleteKeys(src, tgt) {
  const result = {};
  for (const key in tgt) {
    if (Object.prototype.hasOwnProperty.call(tgt, key)) {
      if (key in src) {
        if (isPlainObject(tgt[key]) && isPlainObject(src[key])) {
          result[key] = removeObsoleteKeys(src[key], tgt[key]);
        } else {
          result[key] = tgt[key];
        }
      }
    }
  }
  return result;
}

// Action 'sort' (Use case 3): Sort target keys to match source keys order recursively
function sortKeysToMatch(src, tgt) {
  const sorted = {};

  for (const key in src) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      if (key in tgt) {
        if (isPlainObject(src[key]) && isPlainObject(tgt[key])) {
          sorted[key] = sortKeysToMatch(src[key], tgt[key]);
        } else {
          sorted[key] = tgt[key];
        }
      }
    }
  }

  // Preserve target-only keys at the end (only useful if obsolete keys were not pruned)
  for (const key in tgt) {
    if (Object.prototype.hasOwnProperty.call(tgt, key) && !(key in src)) {
      sorted[key] = tgt[key];
    }
  }

  return sorted;
}

// Recursively traverse directory to collect code files
function collectProjectFiles(dir, extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs']) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.next' ||
      entry.name === '.plasmo' ||
      entry.name === 'build' ||
      entry.name === 'dist' ||
      entry.name === 'locales' ||
      entry.name === '.turbo' ||
      entry.name === 'docs'
    ) {
      continue;
    }

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectProjectFiles(fullPath, extensions));
    } else if (extensions.some(ext => entry.name.endsWith(ext))) {
      files.push(fullPath);
    }
  }
  return files;
}

// Flatten all keys of a JSON object into dot-notated paths
function extractLeafKeys(obj, prefix = '') {
  let keys = [];
  for (const k of Object.keys(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (obj[k] && typeof obj[k] === 'object' && !Array.isArray(obj[k])) {
      keys.push(...extractLeafKeys(obj[k], fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

// Delete a dot-notated key from an object, and clean up empty parent objects
function deleteNestedKey(obj, pathParts) {
  if (!obj || pathParts.length === 0) return false;

  const currentKey = pathParts[0];
  if (pathParts.length === 1) {
    if (Object.prototype.hasOwnProperty.call(obj, currentKey)) {
      delete obj[currentKey];
      return true;
    }
    return false;
  }

  if (isPlainObject(obj[currentKey])) {
    const deleted = deleteNestedKey(obj[currentKey], pathParts.slice(1));
    if (Object.keys(obj[currentKey]).length === 0) {
      delete obj[currentKey];
    }
    return deleted;
  }
  return false;
}

// Cleanup unused keys across the project
function cleanUnusedKeys(isDryRun = false) {
  console.log(`\n🔍 Scanning project for unused translation keys${isDryRun ? ' (DRY-RUN)' : ''}...`);

  const rootDir = path.resolve(__dirname, '..');
  const localesDir = path.join(rootDir, 'packages/i18n/src/locales');
  const sourceLangDir = path.join(localesDir, 'en');

  if (!fs.existsSync(sourceLangDir)) {
    console.error(`Error: Source locale directory "${sourceLangDir}" not found.`);
    process.exit(1);
  }

  // 1. Discover all source namespace files (excluding _meta.json)
  const namespaceFiles = fs.readdirSync(sourceLangDir).filter(f => f.endsWith('.json') && f !== '_meta.json');

  // 2. Collect all source keys by namespace
  const allKeysByNamespace = {};
  for (const file of namespaceFiles) {
    const ns = file.replace('.json', '');
    const data = JSON.parse(fs.readFileSync(path.join(sourceLangDir, file), 'utf-8'));
    allKeysByNamespace[ns] = extractLeafKeys(data);
  }

  // 3. Scan code files in apps/ and packages/ (excluding packages/i18n/src/locales)
  const scanDirs = [
    path.join(rootDir, 'apps'),
    path.join(rootDir, 'packages'),
    path.join(rootDir, 'scripts'),
  ];

  let codeFiles = [];
  for (const dir of scanDirs) {
    if (fs.existsSync(dir)) {
      codeFiles.push(...collectProjectFiles(dir));
    }
  }

  const normalizedLocalesPath = path.normalize(localesDir);
  codeFiles = codeFiles.filter(f => !path.normalize(f).startsWith(normalizedLocalesPath));

  console.log(`  Read ${codeFiles.length} source files for key usage...`);
  const fileContents = codeFiles.map(f => fs.readFileSync(f, 'utf-8'));

  // Helper to check if key is referenced
  function isKeyUsed(ns, key) {
    const fullWithNs = `${ns}:${key}`;

    for (const content of fileContents) {
      if (content.includes(key) || content.includes(fullWithNs)) {
        return true;
      }
    }

    // Dynamic key reference handling:
    // e.g. `t(\`models.\${modelKey}.name\`)` or `t(\`variants.\${id}.label\`)`
    const segments = key.split('.');
    if (segments.length > 1) {
      const prefix = `${segments[0]}.`;
      const middle = segments.slice(1, -1);
      const last = segments[segments.length - 1];

      for (const content of fileContents) {
        if (content.includes(prefix)) {
          if (middle.length === 0 || middle.some(m => content.includes(m)) || content.includes(last)) {
            return true;
          }
        }
      }
    }

    return false;
  }

  // 4. Find all unused keys
  const unusedKeysByNs = {};
  let totalUnusedCount = 0;

  for (const [ns, keys] of Object.entries(allKeysByNamespace)) {
    for (const key of keys) {
      if (!isKeyUsed(ns, key)) {
        unusedKeysByNs[ns] = unusedKeysByNs[ns] || [];
        unusedKeysByNs[ns].push(key);
        totalUnusedCount++;
      }
    }
  }

  if (totalUnusedCount === 0) {
    console.log(`  ✓ No unused translation keys found. Everything is clean!`);
    return;
  }

  console.log(`\nFound ${totalUnusedCount} unused translation keys across ${Object.keys(unusedKeysByNs).length} namespaces:`);
  for (const [ns, keys] of Object.entries(unusedKeysByNs)) {
    console.log(`  📁 [${ns}.json] (${keys.length} unused):`);
    for (const key of keys) {
      console.log(`     - ${key}`);
    }
  }

  if (isDryRun) {
    console.log(`\n[DRY-RUN] No files modified. Run without --dry-run to delete these keys.`);
    return;
  }

  // 5. Delete unused keys from all languages in packages/i18n/src/locales/
  const langDirs = fs
    .readdirSync(localesDir, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => dirent.name);

  let deletedCount = 0;

  for (const lang of langDirs) {
    const currentLangDir = path.join(localesDir, lang);

    for (const [ns, keys] of Object.entries(unusedKeysByNs)) {
      const filePath = path.join(currentLangDir, `${ns}.json`);
      if (!fs.existsSync(filePath)) continue;

      try {
        const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        let modified = false;

        for (const key of keys) {
          const parts = key.split('.');
          if (deleteNestedKey(content, parts)) {
            modified = true;
            deletedCount++;
          }
        }

        if (modified) {
          fs.writeFileSync(filePath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
          console.log(`  ✓ Pruned unused keys in ${lang}/${ns}.json`);
        }
      } catch (err) {
        console.error(`  ✗ Failed to process ${filePath}:`, err.message);
      }
    }
  }

  console.log(`\n🎉 Successfully removed ${totalUnusedCount} unused keys (${deletedCount} total instances pruned across ${langDirs.length} locales).`);
}

// -------------------------------------------------------------
// Argument Parsing & Execution
// -------------------------------------------------------------

const rawArgs = process.argv.slice(2);

if (rawArgs.includes('--help') || rawArgs.includes('-h') || rawArgs.length === 0) {
  printHelp();
  process.exit(0);
}

const isCleanRequested = rawArgs.some(a => ['clean', '--clean', '-clean', 'clean-unused', '--clean-unused'].includes(a.toLowerCase()));
const isDryRun = rawArgs.some(a => ['--dry-run', '-n', 'dry-run'].includes(a.toLowerCase()));

if (isCleanRequested) {
  cleanUnusedKeys(isDryRun);
  process.exit(0);
}

let targetLang = null;
let fileName = null;
let action = USE_CASES.ALL;

function normalizeAction(rawVal) {
  if (!rawVal) return null;
  const lower = String(rawVal).toLowerCase().trim();
  return KEYWORD_ALIASES[lower] || null;
}

const positionalArgs = [];
for (let i = 0; i < rawArgs.length; i++) {
  const arg = rawArgs[i];

  if (arg.startsWith('--case=')) {
    const val = arg.split('=')[1];
    const parsed = normalizeAction(val);
    if (parsed && parsed !== USE_CASES.CLEAN) {
      action = parsed;
    } else {
      console.error(`Error: Invalid action value "${val}". Must be 'missing' (1), 'obsolete' (2), 'sort' (3), or 'all' (4).`);
      printHelp();
      process.exit(1);
    }
  } else if (arg.startsWith('--action=')) {
    const val = arg.split('=')[1];
    const parsed = normalizeAction(val);
    if (parsed && parsed !== USE_CASES.CLEAN) {
      action = parsed;
    } else {
      console.error(`Error: Invalid action value "${val}". Must be 'missing' (1), 'obsolete' (2), 'sort' (3), or 'all' (4).`);
      printHelp();
      process.exit(1);
    }
  } else if (arg === '-c' || arg === '--case' || arg === '-a' || arg === '--action' || arg === '-uc' || arg === '--use-case') {
    const nextArg = rawArgs[i + 1];
    if (nextArg) {
      const parsed = normalizeAction(nextArg);
      if (parsed && parsed !== USE_CASES.CLEAN) {
        action = parsed;
        i++;
      } else {
        console.error(`Error: Invalid action value "${nextArg}". Must be 'missing' (1), 'obsolete' (2), 'sort' (3), or 'all' (4).`);
        printHelp();
        process.exit(1);
      }
    } else {
      console.error(`Error: Missing value for ${arg}.`);
      printHelp();
      process.exit(1);
    }
  } else if (arg === '-all') {
    positionalArgs.push(arg);
  } else if (!arg.startsWith('-')) {
    positionalArgs.push(arg);
  }
}

if (positionalArgs.length < 2) {
  console.error("Error: Missing required arguments.");
  printHelp();
  process.exit(1);
}

targetLang = positionalArgs[0];
fileName = positionalArgs[1];

if (positionalArgs[2]) {
  const parsed = normalizeAction(positionalArgs[2]);
  if (parsed && parsed !== USE_CASES.CLEAN) {
    action = parsed;
  } else {
    console.error(`Error: Invalid action keyword "${positionalArgs[2]}". Must be 'missing' (1), 'obsolete' (2), 'sort' (3), or 'all' (4).`);
    printHelp();
    process.exit(1);
  }
}

const localesDir = path.resolve(__dirname, '../packages/i18n/src/locales');
const sourceLangDir = path.join(localesDir, 'en');
const targetLangDir = path.join(localesDir, targetLang);

if (!fs.existsSync(sourceLangDir)) {
  console.error(`Error: Source language directory "en" not found in "${localesDir}".`);
  process.exit(1);
}

if (!fs.existsSync(targetLangDir)) {
  console.error(`Error: Target language directory "${targetLang}" does not exist in "${localesDir}".`);
  process.exit(1);
}

// Determine files to sync
let filesToSync = [];
if (fileName === '-all') {
  filesToSync = fs.readdirSync(sourceLangDir).filter(f => f.endsWith('.json') && f !== '_meta.json');
} else {
  const normalized = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  filesToSync = [normalized];
}

console.log(`Syncing language "${targetLang}" with action "${action}"...`);

let successCount = 0;
let failCount = 0;

for (const file of filesToSync) {
  const srcPath = path.join(sourceLangDir, file);
  const tgtPath = path.join(targetLangDir, file);

  if (!fs.existsSync(srcPath)) {
    console.error(`Warning: Source file "${file}" does not exist in English locale. Skipping.`);
    failCount++;
    continue;
  }

  try {
    const srcData = JSON.parse(fs.readFileSync(srcPath, 'utf-8'));
    let tgtData = {};
    if (fs.existsSync(tgtPath)) {
      tgtData = JSON.parse(fs.readFileSync(tgtPath, 'utf-8'));
    }

    let resultData = tgtData;

    if (action === USE_CASES.MISSING) {
      resultData = insertMissingKeys(srcData, tgtData);
    } else if (action === USE_CASES.OBSOLETE) {
      resultData = removeObsoleteKeys(srcData, tgtData);
    } else if (action === USE_CASES.SORT) {
      resultData = sortKeysToMatch(srcData, tgtData);
    } else if (action === USE_CASES.ALL) {
      const step1 = insertMissingKeys(srcData, tgtData);
      const step2 = removeObsoleteKeys(srcData, step1);
      resultData = sortKeysToMatch(srcData, step2);
    }

    fs.writeFileSync(tgtPath, JSON.stringify(resultData, null, 2) + '\n', 'utf-8');
    console.log(`  ✓ Synced: ${file}`);
    successCount++;
  } catch (err) {
    console.error(`  ✗ Failed to sync "${file}":`, err.message);
    failCount++;
  }
}

console.log(`\nSync finished. Success: ${successCount}, Failed: ${failCount}.`);
if (failCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
