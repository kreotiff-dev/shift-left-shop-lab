import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const windows = process.platform === 'win32';
const bin = windows ? '.venv/Scripts/' : '.venv/bin/';
const python = bin + (windows ? 'python.exe' : 'python');
const [command, ...args] = process.argv.slice(2);

function run(program, argv) {
  const result = spawnSync(program, argv, {
    stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1' },
  });
  if (result.error) throw result.error;
  return result.status ?? 2;
}

function main() {
  switch (command) {
    case 'setup': {
      if (windows && spawnSync('py', ['-3.12', '--version']).status === 0)
        return run('py', ['-3.12', 'tools/setup.py']);
      if (!windows && spawnSync('python3.12', ['--version']).status === 0)
        return run('python3.12', ['tools/setup.py']);
      return run(windows ? 'python' : 'python3', ['tools/setup.py']);
    }
    case 'spectral':
      return run(process.execPath, ['node_modules/@stoplight/spectral-cli/dist/index.js', ...args]);
    case 'oasdiff':
      return run(windows ? 'tools/oasdiff.exe' : './tools/oasdiff', args);
    case 'st':
      return run(bin + (windows ? 'st.exe' : 'st'), args);
    case 'check':
    case 'debt':
      return run(python, [command + '.py', ...args]);
    case 'gate': {
      const build = args[0]?.startsWith('--') ? readFileSync('candidate.txt', 'utf8').trim() : args.shift();
      return run(python, ['gate.py', ...(build ? [build] : []), ...args]);
    }
    case 'copy':
      copyFileSync(args[0], args[1]);
      return 0;
    case 'sha256':
      console.log(createHash('sha256').update(readFileSync(args[0])).digest('hex'));
      return 0;
    default:
      throw new Error('Команды: setup, spectral, oasdiff, st, check, debt, gate, copy, sha256.');
  }
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
console.error('Код выхода:', process.exitCode);
