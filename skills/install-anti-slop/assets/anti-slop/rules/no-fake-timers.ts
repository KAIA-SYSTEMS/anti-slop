import { defineRule } from "@oxlint/plugins";

import { isPackageImport } from "../shared/imported-module.ts";
import { resolveVariable } from "../shared/local-bindings.ts";
import { importOrigin, isEffectExport, isTestFile, isTestFrameworkObject, memberName } from "../shared/test-framework.ts";

import type { ESTree, SourceCode } from "@oxlint/plugins";

const timerMethods = new Set([
  "useFakeTimers", "useRealTimers", "setSystemTime", "getMockedSystemTime",
  "advanceTimersByTime", "advanceTimersByTimeAsync", "advanceTimersToNextTimer",
  "advanceTimersToNextTimerAsync", "runAllTimers", "runAllTimersAsync",
  "runOnlyPendingTimers", "runOnlyPendingTimersAsync", "clearAllTimers",
]);
const timerModules = ["@sinonjs/fake-timers"];
const testClockMethods = new Set(["adjust", "setTime"]);
const testClockModules = new Set(["effect/testing/TestClock", "effect/TestClock"]);

function isTestClockModule(node: ESTree.Expression, sourceCode: SourceCode): boolean {
  return isEffectExport(node, sourceCode, "effect/testing", "TestClock") ||
    isEffectExport(node, sourceCode, "effect", "TestClock");
}

function isTestClockOperation(
  callee: ESTree.CallExpression["callee"],
  name: string,
  sourceCode: SourceCode,
): boolean {
  if (callee.type === "Identifier") {
    const origin = importOrigin(callee, sourceCode);
    return origin !== undefined && testClockModules.has(origin.module) && origin.name === name;
  }
  return callee.type === "MemberExpression" && memberName(callee) === name &&
    isTestClockModule(callee.object, sourceCode);
}

function isTestClockCallback(
  callback: ESTree.Node,
  parameter: ESTree.Node,
  sourceCode: SourceCode,
): boolean {
  if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression") return false;
  const call = callback.parent;
  if (callback.params[0] !== parameter || call.type !== "CallExpression" ||
    call.arguments[0] !== callback) return false;
  return isTestClockOperation(call.callee, "testClockWith", sourceCode);
}

function callbackParameterType(
  callback: ESTree.Node,
  parameter: ESTree.Node,
  sourceCode: SourceCode,
): ESTree.TSType | undefined {
  if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression") return;
  const call = callback.parent;
  if (call.type !== "CallExpression" || call.callee.type !== "Identifier") return;
  const definition = resolveVariable(call.callee, sourceCode)?.defs[0]?.node;
  if (definition?.type !== "FunctionDeclaration") return;
  const input = definition.params[call.arguments.indexOf(callback)];
  const annotation = input?.type === "Identifier" ? input.typeAnnotation?.typeAnnotation : undefined;
  if (annotation?.type !== "TSFunctionType") return;
  const param = annotation.params[callback.params.findIndex((param) => param === parameter)];
  return param?.type === "Identifier" ? param.typeAnnotation?.typeAnnotation : undefined;
}

function isTestClockInstance(node: ESTree.Expression, sourceCode: SourceCode): boolean {
  if (node.type !== "Identifier") return false;
  const definition = resolveVariable(node, sourceCode)?.defs[0];
  if (definition?.name.type !== "Identifier") return false;
  const binding = definition.name;
  if (definition.type === "Parameter" && isTestClockCallback(definition.node, binding, sourceCode)) return true;
  const type = binding.typeAnnotation?.typeAnnotation ??
    (definition.type === "Parameter" ? callbackParameterType(definition.node, binding, sourceCode) : undefined);
  if (type?.type === "TSTypeReference") {
    const name = type.typeName;
    if (name.type === "TSQualifiedName" && name.right.name === "TestClock" && name.left.type === "Identifier" &&
      isTestClockModule(name.left, sourceCode)) return true;
    if (name.type === "Identifier") {
      const origin = importOrigin(name, sourceCode);
      if (origin !== undefined && testClockModules.has(origin.module) && origin.name === "TestClock") return true;
    }
  }
  if (definition.type !== "Variable" || definition.node.type !== "VariableDeclarator") return false;
  const initializer = definition.node.init;
  const call = initializer?.type === "YieldExpression" ? initializer.argument : initializer;
  return call?.type === "CallExpression" && isTestClockOperation(call.callee, "make", sourceCode);
}

/** Ban fake clocks and timer manipulation in tests. */
export const noFakeTimersRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow fake timers; test through the real interface and real timer behavior.",
    },
    messages: {
      fakeTimers: "Test through the real interface and real timer behavior instead of replacing the system clock or timers.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type === "Identifier" && callee.name === "require") {
          const source = node.arguments[0];
          if (source !== undefined && source.type !== "SpreadElement" && isPackageImport(source, timerModules)) {
            context.report({ node, messageId: "fakeTimers" });
          }
        }
        if (isTestFile(context.filename) && callee.type === "Identifier") {
          const origin = importOrigin(callee, context.sourceCode);
          if (origin !== undefined && testClockModules.has(origin.module) && testClockMethods.has(origin.name)) {
            context.report({ node, messageId: "fakeTimers" });
          }
        }
        if (callee.type !== "MemberExpression") return;
        const name = memberName(callee);
        if (name === null) return;
        if (timerMethods.has(name) && isTestFrameworkObject(context.sourceCode, callee.object) ||
          testClockMethods.has(name) && isTestFile(context.filename) &&
          (isTestClockModule(callee.object, context.sourceCode) ||
            isTestClockInstance(callee.object, context.sourceCode))) {
          context.report({ node, messageId: "fakeTimers" });
        }
      },
      ImportDeclaration(node) {
        if (isPackageImport(node.source, timerModules)) context.report({ node, messageId: "fakeTimers" });
      },
      ImportExpression(node) {
        if (isPackageImport(node.source, timerModules)) context.report({ node, messageId: "fakeTimers" });
      },
    };
  },
});
