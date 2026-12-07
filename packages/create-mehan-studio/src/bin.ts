#!/usr/bin/env node
import { createMehanStudio } from "./index.js";

function readFlag(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const positionalTarget = argv.find((a) => !a.startsWith("--"));
  const targetDir = positionalTarget ?? "my-mehan-studio";
  const bundlePath = readFlag(argv, "--bundle");
  const templateDir = readFlag(argv, "--template");

  const result = await createMehanStudio({
    targetDir,
    bundlePath,
    templateDir,
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(
    `[create-mehan-studio] Error: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exit(1);
});
