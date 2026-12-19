import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

type WrapperFunction = ESTree.ArrowFunctionExpression | ESTree.Function;

/** A parameter's name when it is a plain identifier or `...rest`; null for defaults and patterns. */
function parameterName(parameter: ESTree.Node): string | null {
  if (parameter.type === "Identifier") return `${parameter.name}`;
  if (parameter.type === "RestElement" && parameter.argument.type === "Identifier") {
    return `...${parameter.argument.name}`;
  }
  return null;
}

function argumentName(argument: ESTree.Node): string | null {
  if (argument.type === "Identifier") return argument.name;
  if (argument.type === "SpreadElement" && argument.argument.type === "Identifier") {
    return `...${argument.argument.name}`;
  }
  return null;
}

/** The single call the function body consists of, or null. */
function onlyCall(fn: WrapperFunction): ESTree.CallExpression | null {
  const body = fn.body;
  if (body === null || body === undefined) return null;
  if (body.type === "CallExpression") return body;
  if (body.type !== "BlockStatement" || body.body.length !== 1) return null;
  const [statement] = body.body;
  if (statement?.type === "ReturnStatement" && statement.argument?.type === "CallExpression") {
    return statement.argument;
  }
  if (statement?.type === "ExpressionStatement" && statement.expression.type === "CallExpression") {
    return statement.expression;
  }
  return null;
}

/**
 * The plain function name the wrapper forwards to when it passes exactly its own parameters, in
 * order. A member call (`owner.method(x)`) binds `this`, and a type predicate or type parameters
 * shape the types callers see, so none of them is a plain forward.
 */
function forwardedCallee(fn: WrapperFunction): string | null {
  if (fn.async || fn.generator || fn.params.length === 0) return null;
  if (fn.typeParameters !== null && fn.typeParameters !== undefined) return null;
  if (fn.returnType?.typeAnnotation.type === "TSTypePredicate") return null;
  const call = onlyCall(fn);
  if (call === null || call.optional || call.callee.type !== "Identifier") return null;
  const parameters = fn.params.map(parameterName);
  const forwarded = call.arguments.map(argumentName);
  if (parameters.includes(null) || parameters.length !== forwarded.length) return null;
  if (parameters.includes(call.callee.name)) return null;
  return parameters.every((name, index) => name === forwarded[index]) ? call.callee.name : null;
}

/** Ban functions that only pass their own parameters, unchanged, to another function. */
export const noForwardingWrapperRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow named functions whose whole body passes their own parameters, unchanged and in order, to another plain function.",
    },
    messages: {
      forwardingWrapper:
        "`{{name}}` only passes its arguments to `{{callee}}`. Call `{{callee}}` directly instead of adding a wrapper.",
    },
  },
  createOnce(context) {
    const check = (node: ESTree.Node, name: string, fn: WrapperFunction) => {
      const callee = forwardedCallee(fn);
      if (callee !== null) {
        context.report({ node, messageId: "forwardingWrapper", data: { name, callee } });
      }
    };
    return {
      FunctionDeclaration(node) {
        if (node.id !== null) check(node.id, node.id.name, node);
      },
      VariableDeclarator(node) {
        const init = node.init;
        if (node.id.type !== "Identifier" || init === null) return;
        if (init.type === "ArrowFunctionExpression" || init.type === "FunctionExpression") {
          check(node.id, node.id.name, init);
        }
      },
    };
  },
});
