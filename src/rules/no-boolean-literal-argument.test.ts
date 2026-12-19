import { RuleTester } from "oxlint/plugins-dev";

import { noBooleanLiteralArgumentRule } from "./no-boolean-literal-argument.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const error = { messageId: "booleanArgument" };

if (noBooleanLiteralArgumentRule.meta?.fixable !== undefined) {
  throw new Error("Changing a function's parameters is not a safe automatic fix.");
}

tester.run("anti-slop/no-boolean-literal-argument", noBooleanLiteralArgumentRule, {
  valid: [
    // One argument: the function name says what the boolean means.
    "function setOpen(open: boolean) {}\nsetOpen(true);",
    // Named values and options objects say what they mean.
    "function save(user: User, sealed: boolean) {}\nconst sealed = true;\nsave(user, sealed);",
    "function save(user: User, options: { sealed: boolean }) {}\nsave(user, { sealed: true });",
    // Functions this file does not own: globals, members, package imports.
    "element.addEventListener('scroll', onScroll, true);",
    "expect(value).toBe(true);",
    "import { render } from 'some-library';\nrender(view, true);",
    "unknownGlobal(value, false);",
  ],
  invalid: [
    {
      name: "local function declaration",
      code: "function save(user: User, sealed: boolean) {}\nsave(user, true);",
      errors: [error],
    },
    {
      name: "local arrow function",
      code: "const measure = (size: number, sealed: boolean) => size;\nmeasure(5, false);",
      errors: [error],
    },
    {
      name: "relative import",
      code: "import { seatSql } from './seat-sql.ts';\nseatSql(true, false);",
      errors: [error, error],
    },
    {
      name: "local factory",
      code: "function makeQueue(name: string, durable: boolean) {}\nmakeQueue('jobs', true);",
      errors: [error],
    },
  ],
});
