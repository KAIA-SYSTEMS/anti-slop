import { RuleTester } from "oxlint/plugins-dev";

import { noForwardingWrapperRule } from "./no-forwarding-wrapper.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const error = { messageId: "forwardingWrapper" };

if (noForwardingWrapperRule.meta?.fixable !== undefined) {
  throw new Error("Removing a wrapper changes exports, hoisting and arity; it is not a safe automatic fix.");
}

tester.run("anti-slop/no-forwarding-wrapper", noForwardingWrapperRule, {
  valid: [
    // The wrapper adds work, a fixed argument, a different order, or fewer arguments.
    "function total(items: Item[]) { return sum(items) * 100; }",
    "const fetchUser = (id: string) => request('/users', id);",
    "const swap = (a: number, b: number) => compare(b, a);",
    "const first = (a: number, b: number) => pick(a);",
    // A member call binds `this`.
    "const save = (row: Row) => repository.save(row);",
    // A type predicate narrows the argument's type.
    "function isName(value: string): value is Name { return matchesName(value); }",
    // Type parameters shape what callers infer.
    "export function parseEntry<T>(input: T): Entry { return decodeEntry(input); }",
    // Async changes when a synchronous throw is seen.
    "const load = async (id: string) => fetchRow(id);",
    // Calling a parameter is not a wrapper.
    "const run = (task: () => void) => task();",
    // Inline callbacks are not named wrappers.
    "items.forEach((item) => handle(item));",
    "function noArguments() { return start(); }",
  ],
  invalid: [
    {
      name: "function declaration",
      code: "function formatDay(date: Date): string { return formatDate(date); }",
      errors: [error],
    },
    {
      name: "arrow with expression body",
      code: "const encode = (text: string) => encodeText(text);",
      errors: [error],
    },
    {
      name: "function expression with statement body",
      code: "const log = function (message: string) { write(message); };",
      errors: [error],
    },
    {
      name: "rest parameters",
      code: "const query = (...args: Args) => execute(...args);",
      errors: [error],
    },
    {
      name: "exported alias",
      code: "export function oldName(value: number, unit: Unit) { return newName(value, unit); }",
      errors: [error],
    },
  ],
});
