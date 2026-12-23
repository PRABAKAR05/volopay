export type TestState = { passed: number; failed: number };

const globalState = globalThis as unknown as { __quoteflowTestState?: TestState };

export function declareTestState(): void {
  globalState.__quoteflowTestState = { passed: 0, failed: 0 };
}

function state(): TestState {
  if (!globalState.__quoteflowTestState) declareTestState();
  return globalState.__quoteflowTestState!;
}

export function getTestCounts(): TestState {
  return { ...state() };
}

export async function test(name: string, fn: () => Promise<void>): Promise<boolean> {
  const started = Date.now();
  try {
    await fn();
    state().passed += 1;
    console.log(`  PASS  ${name} (${Date.now() - started} ms)`);
    return true;
  } catch (error) {
    state().failed += 1;
    console.error(`  FAIL  ${name} (${Date.now() - started} ms)`);
    console.error(error instanceof Error ? `        ${error.message}` : error);
    return false;
  }
}

export function finishTests(): void {
  const counts = state();
  console.log(`\n${counts.passed} passed, ${counts.failed} failed`);
  if (counts.failed > 0) process.exit(1);
}
