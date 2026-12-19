import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

/** A ternary whose condition joins this many `&&`/`||` operands is reported. */
const MAX_TEST_OPERANDS = 4;

function unwrapParentheses(node: ESTree.Node): ESTree.Node {
  let current = node;
  while (current.type === "ParenthesizedExpression") {
    current = current.expression;
  }
  return current;
}

function countOperands(node: ESTree.Node): number {
  const inner = unwrapParentheses(node);
  if (inner.type === "LogicalExpression" && inner.operator !== "??") {
    return countOperands(inner.left) + countOperands(inner.right);
  }
  return 1;
}

/** Nodes that end an expression: a ternary beyond them is not part of the same expression. */
function isExpressionBoundary(node: ESTree.Node): boolean {
  return (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression" ||
    node.type === "FunctionDeclaration" ||
    node.type === "ClassBody" ||
    node.type === "JSXElement" ||
    node.type === "JSXFragment" ||
    node.type.endsWith("Statement") ||
    node.type.endsWith("Declaration")
  );
}

/**
 * The ternary that contains this one indirectly, through a template literal, call, array or
 * object. Direct nesting (`a ? b : c ? d : e`) is left to the built-in `no-nested-ternary`.
 */
function indirectlyEnclosingTernary(
  node: ESTree.ConditionalExpression,
): ESTree.ConditionalExpression | null {
  let child: ESTree.Node = node;
  for (
    let current: ESTree.Node | null = node.parent;
    current !== null && !isExpressionBoundary(current);
    current = current.parent
  ) {
    if (current.type === "ConditionalExpression") {
      const direct = [current.test, current.consequent, current.alternate].some(
        (part) => part === child && unwrapParentheses(part) === node,
      );
      return direct ? null : current;
    }
    child = current;
  }
  return null;
}

/** Ban ternaries that hide nesting inside another ternary or that branch on a compound condition. */
export const noComplexTernaryRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow ternaries nested inside another ternary through a template literal, call, array or object, and ternaries whose condition joins four or more checks.",
    },
    messages: {
      hiddenNesting:
        "Nested ternary hidden inside another ternary's branch. Compute the inner value first with if/else or a lookup object, store it in a named const, and use that const here.",
      compoundTest:
        "This ternary's condition joins {{count}} checks. Name the condition in a const (for example `const canSubmit = ...`) or use if/else.",
    },
  },
  createOnce(context) {
    return {
      ConditionalExpression(node) {
        if (indirectlyEnclosingTernary(node) !== null) {
          context.report({ node, messageId: "hiddenNesting" });
        }
        const count = countOperands(node.test);
        if (count >= MAX_TEST_OPERANDS) {
          context.report({ node: node.test, messageId: "compoundTest", data: { count: String(count) } });
        }
      },
    };
  },
});
