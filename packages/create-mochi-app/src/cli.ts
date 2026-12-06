#!/usr/bin/env node
import { AVAILABLE_TEMPLATES, TEMPLATE_DESCRIPTIONS, scaffoldProject } from '@mochi/cli';
import { MochiError } from '@mochi/plugin-sdk';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

async function promptIfMissing(
  argTarget: string | undefined,
  templateFlag: string | undefined,
  nonInteractive: boolean,
): Promise<{ target: string; template: string }> {
  if (argTarget && templateFlag) {
    return { target: argTarget, template: templateFlag };
  }
  if (nonInteractive || !process.stdin.isTTY) {
    return { target: argTarget ?? 'my-mochi-game', template: templateFlag ?? 'blank' };
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const target =
      argTarget ??
      ((await rl.question('Project directory (my-mochi-game): ')).trim() || 'my-mochi-game');
    const template =
      templateFlag ??
      ((await rl.question(`Template [${AVAILABLE_TEMPLATES.join(', ')}] (blank): `)).trim() ||
        'blank');
    return { target, template };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  let targetArg: string | undefined;
  let templateArg: string | undefined;
  let install = true;
  let local: boolean | undefined;
  let pm: 'npm' | 'pnpm' = 'npm';
  let yes = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === '--help' || token === '-h') {
      const templateLines = AVAILABLE_TEMPLATES.map(
        (id) => `  ${id.padEnd(10)} ${TEMPLATE_DESCRIPTIONS[id]}`,
      ).join('\n');
      console.info(`create-mochi-app v0.1.0

Usage:
  npx create-mochi-app [project-dir] [--template blank|grid-4dir|8dir] [--local] [--no-install] [--pnpm] [--yes]

Templates:
${templateLines}
`);
      return;
    }
    if (token === '--template' || token === '-t') {
      templateArg = argv[++i];
    } else if (token.startsWith('--template=')) {
      templateArg = token.slice('--template='.length);
    } else if (token === '--no-install') {
      install = false;
    } else if (token === '--local') {
      local = true;
    } else if (token === '--pnpm') {
      pm = 'pnpm';
    } else if (token === '--yes' || token === '-y') {
      yes = true;
    } else if (!token.startsWith('-')) {
      targetArg = token;
    }
  }

  const { target, template } = await promptIfMissing(targetArg, templateArg, yes);
  const result = await scaffoldProject({
    targetDir: resolve(process.cwd(), target),
    template,
    install,
    ...(local !== undefined ? { local } : {}),
    packageManager: pm,
  });

  console.info(`\nScaffolded MochiJS workspace "${result.projectName}" (${result.template})`);
  console.info(`Directory: ${result.projectDir}`);
  console.info('\nRun your game:');
  console.info(`  cd ${target}`);
  if (!install) console.info(`  ${pm} install`);
  console.info(`  ${pm} run dev`);
  console.info('  code .\n');
}

main().catch((err: unknown) => {
  if (err instanceof MochiError) {
    console.error(err.format());
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exitCode = 1;
});
