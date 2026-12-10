import { RuleTester } from "oxlint/plugins-dev";

import { noFakeTimersRule } from "./no-fake-timers.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const error = { messageId: "fakeTimers" };
const filename = "clock.test.ts";

tester.run("anti-slop/no-fake-timers", noFakeTimersRule, {
  valid: [
    { code: "import { TestClock } from 'effect/testing'; TestClock.adjust(10);", filename: "clock.ts" },
    { code: "import { TestClock } from './clock'; TestClock.adjust(10);", filename },
    { code: "import { TestClock } from 'effect/testing'; function use(TestClock: { adjust(ms: number): void }) { TestClock.adjust(10); }", filename },
    { code: "import { TestClock } from 'effect/testing'; TestClock.layer();", filename },
    { code: "import { TestClock } from 'effect/testing'; TestClock.testClockWith(clock => clock.currentTimeMillis);", filename },
    { code: "import { adjust } from './clock'; adjust(10);", filename },
    { code: "import { make } from './clock'; function* test() { const clock = yield* make(); yield* clock.setTime(1000); }", filename },
    "await new Promise((resolve) => setTimeout(resolve, 10));",
    "expect(x).toBe(1);",
    "vi.fn(); vi.spyOn(store, 'save'); jest.mock('./store');",
    "const vi = { useFakeTimers() {} }; vi.useFakeTimers();",
    "function test(jest: { setSystemTime(time: number): void }) { jest.setSystemTime(0); }",
    "import { vi } from './helpers'; vi.useFakeTimers();",
    "import { jest as localJest } from './helpers'; localJest.runAllTimers();",
    "const clock = { useFakeTimers() {} }; clock.useFakeTimers();",
    "vi[method]();",
    "import 'fake-indexeddb'; import { MemoryStorage } from './memory-storage';",
    "import 'sinon'; import 'msw/node';",
    "import './clock'; import('./clock'); require('./clock');",
    "import '@sinonjs/fake-timers-extra';",
    "import(moduleName); require(moduleName); require();",
  ],
  invalid: [
    ...[
      "import { TestClock } from 'effect/testing'; TestClock.adjust(10);",
      "import { TestClock as Clock } from 'effect/testing'; Clock['setTime'](10);",
      "import * as Testing from 'effect/testing'; Testing.TestClock.adjust(10);",
      "import { TestClock } from 'effect'; TestClock.adjust(10);",
      "import { TestClock } from 'effect/testing'; TestClock.testClockWith(clock => clock.adjust('2 hours'));",
      "import { testClockWith as withClock } from 'effect/testing/TestClock'; withClock(clock => clock.setTime(0));",
      "import { adjust } from 'effect/testing/TestClock'; adjust(10);",
      "import { setTime as jump } from 'effect/testing/TestClock'; jump(0);",
      "import * as Clock from 'effect/testing/TestClock'; Clock.adjust(10);",
      "import { make } from 'effect/testing/TestClock'; function* test() { const clock = yield* make(); yield* clock.setTime(1000); }",
      "import * as Clock from 'effect/TestClock'; Clock.setTime(0);",
      "import { adjust as jump } from 'effect/TestClock'; jump(10);",
      "import { TestClock as Clock } from 'effect/testing'; function* test() { const clock = yield* Clock.make(); yield* clock.setTime(0); }",
      "import { TestClock } from 'effect/testing'; const test = (clock: TestClock.TestClock) => clock.adjust(10);",
      "import { TestClock } from 'effect/testing'; function withClock(run: (clock: TestClock.TestClock) => void) {} withClock(clock => clock.adjust(10));",
    ].map((code) => ({ code, filename, errors: [error] })),
    ...[
      "useFakeTimers", "useRealTimers", "setSystemTime", "getMockedSystemTime",
      "advanceTimersByTime", "advanceTimersByTimeAsync", "advanceTimersToNextTimer",
      "advanceTimersToNextTimerAsync", "runAllTimers", "runAllTimersAsync",
      "runOnlyPendingTimers", "runOnlyPendingTimersAsync", "clearAllTimers",
    ].flatMap((method) => [
      { code: `vi.${method}();`, errors: [error] },
      { code: `jest.${method}();`, errors: [error] },
    ]),
    { code: "vi['useFakeTimers']();", errors: [error] },
    { code: "jest['advanceTimersByTimeAsync'](100);", errors: [error] },
    { code: "import { vi } from 'vitest'; vi.useFakeTimers();", errors: [error] },
    { code: "import { vi as clock } from 'vitest'; clock.setSystemTime(0);", errors: [error] },
    { code: "import { jest } from '@jest/globals'; jest.runAllTimers();", errors: [error] },
    { code: "import { jest as clock } from '@jest/globals'; clock['useRealTimers']();", errors: [error] },
    { code: "import FakeTimers from '@sinonjs/fake-timers';", errors: [error] },
    { code: "import type { Clock } from '@sinonjs/fake-timers';", errors: [error] },
    { code: "import('@sinonjs/fake-timers');", errors: [error] },
    { code: "require('@sinonjs/fake-timers');", errors: [error] },
    { code: "import '@sinonjs/fake-timers/src/fake-timers-src.js';", errors: [error] },
  ],
});
