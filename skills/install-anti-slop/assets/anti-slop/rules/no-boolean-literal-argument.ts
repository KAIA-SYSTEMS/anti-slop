import { defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

import { resolveVariable } from "../shared/local-bindings.ts";

function isRelativeImport(definition: { node: ESTree.Node; parent?: ESTree.Node | null }): boolean {
  const declaration = definition.node.parent;
  return (
    declaration?.type === "ImportDeclaration" &&
    typeof declaration.source.value === "string" &&
    declaration.source.value.startsWith(".")
  );
}

/** The callee is a function this repository owns: declared in this file or imported by relative path. */
function calleeIsOwned(callee: ESTree.Node, sourceCode: SourceCode): boolean {
  if (callee.type !== "Identifier") return false;
  const variable = resolveVariable(callee, sourceCode);
  if (variable === null) return false;
  return variable.defs.some((definition) => {
    if (definition.type === "FunctionName") return true;
    if (definition.type === "ImportBinding") return isRelativeImport(definition);
    if (definition.type !== "Variable" || definition.node.type !== "VariableDeclarator") return false;
    const init = definition.node.init;
    return init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression";
  });
}

function isBooleanLiteral(node: ESTree.Node): node is ESTree.BooleanLiteral {
  return node.type === "Literal" && typeof node.value === "boolean";
}

/** Ban bare `true`/`false` arguments in multi-argument calls to functions the repository owns. */
export const noBooleanLiteralArgumentRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow bare boolean literals as arguments to multi-argument functions declared in the same file or imported by relative path.",
    },
    messages: {
      booleanArgument:
        "`{{value}}` here does not say what it switches. Split `{{callee}}` into two named functions, or take a named option such as `{ sealed: {{value}} }` or a string union.",
    },
  },
  createOnce(context) {
    const check = (node: ESTree.CallExpression | ESTree.NewExpression) => {
      if (node.arguments.length < 2) return;
      if (!calleeIsOwned(node.callee, context.sourceCode)) return;
      for (const argument of node.arguments) {
        if (isBooleanLiteral(argument)) {
          context.report({
            node: argument,
            messageId: "booleanArgument",
            data: {
              value: String(argument.value),
              callee: node.callee.type === "Identifier" ? node.callee.name : "this function",
            },
          });
        }
      }
    };
    return { CallExpression: check, NewExpression: check };
  },
});
