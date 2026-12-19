import { RuleTester } from "oxlint/plugins-dev";

import { noComplexTernaryRule } from "./no-complex-ternary.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "tsx" } } });
const hidden = { messageId: "hiddenNesting" };
const compound = { messageId: "compoundTest" };

if (noComplexTernaryRule.meta?.fixable !== undefined) {
  throw new Error("Rewriting a ternary into statements is not a safe automatic fix.");
}

tester.run("anti-slop/no-complex-ternary", noComplexTernaryRule, {
  valid: [
    "const label = count === 1 ? 'item' : 'items';",
    "const text = `${count} ${count === 1 ? 'item' : 'items'}`;",
    "const allowed = ready && signedIn ? 'yes' : 'no';",
    "const guarded = typeof value === 'object' && value !== null && 'tag' in value ? value : null;",
    // Direct nesting is the built-in no-nested-ternary's job.
    "const size = small ? 1 : large ? 3 : 2;",
    "const size = small ? 1 : (large ? 3 : 2);",
    // A function in a branch starts a new expression.
    "const pick = enabled ? (items) => items.map((item) => (item.done ? 1 : 0)) : null;",
    // JSX conditional rendering inside a branch element is the usual React shape.
    "const view = loading ? null : <Row tone={error ? 'bad' : 'good'} />;",
    "const view = (\n  <ul>{items.length === 0 ? <Empty /> : <List compact={dense ? true : false} />}</ul>\n);",
  ],
  invalid: [
    {
      name: "ternary inside a template literal branch",
      code: "const url = secure ? `https://${host}${port ? `:${port}` : ''}` : null;",
      errors: [hidden],
    },
    {
      name: "ternary inside a call argument in a branch",
      code: "const total = known ? format(cents > 0 ? cents : 0) : '-';",
      errors: [hidden],
    },
    {
      name: "ternary inside an object branch",
      code: "const options = enabled ? { mode: fast ? 'fast' : 'safe' } : undefined;",
      errors: [hidden],
    },
    {
      name: "ternary inside an array in the test",
      code: "const value = [a ? 1 : 2].includes(target) ? 'found' : 'missing';",
      errors: [hidden],
    },
    {
      name: "ternary inside arithmetic in a branch",
      code: "const width = wide ? (bordered ? 2 : 0) + base : base;",
      errors: [hidden],
    },
    {
      name: "four checks",
      code: "const label = ready && signedIn && !locked && !expired ? 'open' : 'closed';",
      errors: [compound],
    },
    {
      name: "mixed operators count every check",
      code: "const code = status === 'a' || (status === 'b' && retry) || failed ? 400 : 200;",
      errors: [compound],
    },
    {
      name: "both problems",
      code: "const text = a && b && c && e ? `${d ? 'x' : 'y'}` : '';",
      errors: [compound, hidden],
    },
  ],
});
