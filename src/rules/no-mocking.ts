import { defineRule } from "@oxlint/plugins";

import { isPackageImport } from "../shared/imported-module.ts";
import { resolveVariable } from "../shared/local-bindings.ts";
import { importOrigin, importedName, isEffectExport, isTestFile, isTestFrameworkObject, memberName } from "../shared/test-framework.ts";

import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";

const frameworkMethods = new Set([
  "fn", "spyOn", "mock", "doMock", "unmock", "doUnmock", "unstable_mockModule",
  "importMock", "importActual", "mocked", "hoisted", "stubGlobal", "stubEnv",
  "unstubAllGlobals", "unstubAllEnvs", "restoreAllMocks", "resetAllMocks", "clearAllMocks",
  "isMockFunction",
]);
const mockMethods = new Set([
  "mockImplementation", "mockImplementationOnce", "mockReturnValue", "mockReturnValueOnce",
  "mockResolvedValue", "mockResolvedValueOnce", "mockRejectedValue", "mockRejectedValueOnce",
  "mockReturnThis", "mockClear", "mockReset", "mockRestore", "mockName",
]);
const mockMatchers = new Set([
  "toHaveBeenCalled", "toHaveBeenCalledTimes", "toHaveBeenCalledWith", "toHaveBeenLastCalledWith",
  "toHaveBeenNthCalledWith", "toHaveBeenCalledOnce", "toHaveReturned", "toHaveReturnedTimes",
  "toHaveReturnedWith", "toHaveLastReturnedWith", "toHaveNthReturnedWith", "toBeCalled",
  "toBeCalledTimes", "toBeCalledWith", "lastCalledWith", "nthCalledWith", "toReturn",
  "toReturnTimes", "toReturnWith", "lastReturnedWith", "nthReturnedWith",
]);
const mockMetadata = new Set(["calls", "results", "lastCall", "instances", "invocationCallOrder"]);
const mockImports = new Set(["Mock", "MockInstance", "Mocked", "MockedFunction", "MockedObject", "MockedClass"]);
const frameworkModules = new Set(["vitest", "vite-plus/test", "@vitest/spy", "@jest/globals", "jest-mock"]);
const defaultModules = [
  "sinon", "msw", "nock", "fetch-mock", "vitest-mock-extended", "jest-mock-extended",
  "ts-mockito", "testdouble", "aws-sdk-client-mock", "@vitest/spy",
];
const layerFactories = new Set([
  "effect", "succeed", "scoped", "sync", "unwrap", "suspend", "merge", "mergeAll", "provide", "provideMerge",
]);

function unwrap(expression: ESTree.Expression): ESTree.Expression {
  while (expression.type === "TSAsExpression" || expression.type === "TSSatisfiesExpression" ||
    expression.type === "TSNonNullExpression" || expression.type === "TSTypeAssertion" ||
    expression.type === "ParenthesizedExpression") {
    expression = expression.expression;
  }
  return expression;
}

function layerOperation(callee: ESTree.Expression, sourceCode: SourceCode): string | null {
  if (callee.type === "Identifier") {
    const origin = importOrigin(callee, sourceCode);
    return origin?.module === "effect/Layer" ? origin.name : null;
  }
  return callee.type === "MemberExpression" && isEffectExport(callee.object, sourceCode, "effect", "Layer")
    ? memberName(callee) : null;
}

function buildsLayer(value: ESTree.Expression, sourceCode: SourceCode): boolean {
  const expression = unwrap(value);
  if (expression.type !== "CallExpression") return false;
  const callee = unwrap(expression.callee);
  if (callee.type === "MemberExpression" && memberName(callee) === "pipe") {
    return buildsLayer(callee.object, sourceCode);
  }
  const operation = layerOperation(callee, sourceCode);
  return operation !== null && layerFactories.has(operation);
}

function serviceImportOrigin(tag: ESTree.Expression, sourceCode: SourceCode) {
  if (tag.type === "Identifier") return importOrigin(tag, sourceCode);
  if (tag.type !== "MemberExpression" || tag.object.type !== "Identifier") return;
  const origin = importOrigin(tag.object, sourceCode);
  const name = memberName(tag);
  if (origin?.name === "*" && name !== null) return { module: origin.module, name };
}

function sameServiceTag(left: ESTree.Expression, right: ESTree.Expression, sourceCode: SourceCode): boolean {
  if (left.type === "Identifier" && right.type === "Identifier") {
    const binding = resolveVariable(left, sourceCode);
    if (binding !== null && binding === resolveVariable(right, sourceCode)) return true;
  }
  const origin = serviceImportOrigin(left, sourceCode);
  const other = serviceImportOrigin(right, sourceCode);
  return origin !== undefined && other?.module === origin.module && other.name === origin.name;
}

function suppliesBehavior(
  expression: ESTree.Node,
  tag: ESTree.Expression,
  sourceCode: SourceCode,
  visited = new Set<Variable>(),
): boolean {
  if (expression.type === "TSAsExpression" || expression.type === "TSSatisfiesExpression" ||
    expression.type === "TSNonNullExpression" || expression.type === "TSTypeAssertion" ||
    expression.type === "ParenthesizedExpression") {
    return suppliesBehavior(expression.expression, tag, sourceCode, visited);
  }
  if (expression.type === "ArrowFunctionExpression" || expression.type === "FunctionExpression") return true;
  if (expression.type === "ObjectExpression") {
    return expression.properties.some((property) =>
      property.type === "SpreadElement" ? suppliesBehavior(property.argument, tag, sourceCode, visited) :
        property.method || property.kind !== "init" ||
        suppliesBehavior(property.value, tag, sourceCode, visited),
    );
  }
  if (expression.type === "CallExpression") {
    if (expression.callee.type === "MemberExpression" && memberName(expression.callee) === "of" &&
      sameServiceTag(expression.callee.object, tag, sourceCode)) {
      const [value] = expression.arguments;
      return value !== undefined && suppliesBehavior(value, tag, sourceCode, visited);
    }
    const callee = expression.callee.type === "CallExpression" ? expression.callee.callee : expression.callee;
    if (callee.type !== "MemberExpression") return false;
    const name = memberName(callee);
    return (name === "fn" || name === "fnUntraced") &&
      isEffectExport(callee.object, sourceCode, "effect", "Effect");
  }
  if (expression.type !== "Identifier") return false;
  const variable = resolveVariable(expression, sourceCode);
  if (variable === null || visited.has(variable)) return false;
  const definition = variable.defs[0];
  if (definition?.type === "FunctionName") return true;
  return definition?.type === "Variable" && definition.node.type === "VariableDeclarator" &&
    definition.node.init !== null && definition.parent?.type === "VariableDeclaration" &&
    definition.parent.kind === "const" &&
    suppliesBehavior(definition.node.init, tag, sourceCode, new Set(visited).add(variable));
}

/** Follow constant aliases back to a framework object or one of its mocking APIs. */
function mockingSource(
  sourceCode: SourceCode,
  expression: ESTree.Expression,
  visited = new Set<Variable>(),
): "framework" | "method" | null {
  expression = unwrap(expression);
  if (expression.type === "Identifier") {
    const identifierName = expression.name;
    if (isTestFrameworkObject(sourceCode, expression)) return "framework";
    const variable = resolveVariable(expression, sourceCode);
    if (variable === null || variable.defs.length !== 1 || visited.has(variable)) return null;
    const [definition] = variable.defs;
    if (definition.type === "ImportBinding" && definition.parent?.type === "ImportDeclaration" &&
      isPackageImport(definition.parent.source, ["@vitest/spy"])) {
      if (definition.node.type === "ImportNamespaceSpecifier") return "framework";
      const name = importedName(definition.node);
      return name !== null && frameworkMethods.has(name) ? "method" : null;
    }
    if (definition.type !== "Variable" || definition.node.type !== "VariableDeclarator" ||
      definition.node.init === null || definition.parent?.type !== "VariableDeclaration" ||
      definition.parent.kind !== "const") return null;
    const nextVisited = new Set(visited).add(variable);
    const { id, init } = definition.node;
    if (id.type === "Identifier") return mockingSource(sourceCode, init, nextVisited);
    if (id.type !== "ObjectPattern" || mockingSource(sourceCode, init, nextVisited) !== "framework") return null;
    for (const property of id.properties) {
      if (property.type !== "Property") continue;
      const binding = property.value.type === "AssignmentPattern" ? property.value.left : property.value;
      if (binding.type !== "Identifier" || binding.name !== identifierName) continue;
      const name = property.key.type === "Literal" && typeof property.key.value === "string"
        ? property.key.value
        : !property.computed && property.key.type === "Identifier" ? property.key.name : null;
      return name !== null && frameworkMethods.has(name) ? "method" : null;
    }
    return null;
  }
  if (expression.type === "MemberExpression") {
    const name = memberName(expression);
    return name !== null && frameworkMethods.has(name) &&
      mockingSource(sourceCode, expression.object, visited) === "framework" ? "method" : null;
  }
  if (expression.type === "CallExpression") {
    const callee = unwrap(expression.callee);
    if (callee.type === "MemberExpression" && memberName(callee) === "bind" &&
      mockingSource(sourceCode, callee.object, visited) === "method") return "method";
  }
  return null;
}

/** Ban mocking APIs, mock assertions and mocking libraries. */
export const noMockingRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow mocking; test through the real interface instead of replacing parts of the system.",
    },
    schema: [{
      type: "object",
      properties: {
        modules: { type: "array", items: { type: "string" } },
        serviceLayers: {
          type: "object",
          description: "Map import paths to the exported service tags with live layers.",
          additionalProperties: { type: "array", items: { type: "string" } },
        },
      },
      additionalProperties: false,
    }],
    messages: {
      mocking: "Test through the real interface instead of replacing parts of the system with mocks, spies, or stubs.",
      mockAssertion: "Test behavior through the real interface instead of inspecting mocks that replace parts of the system.",
      mockImport: "Test through the real interface instead of importing mocking tools that replace parts of the system.",
      serviceStub: "Provide the service's existing layer and exercise its real interface with test dependencies.",
    },
  },
  createOnce(context) {
    const hasRealLayer = (tag: ESTree.Expression): boolean => {
      const origin = serviceImportOrigin(tag, context.sourceCode);
      if (origin !== undefined) {
        // Oxlint has no cross-file type information. The project can name imported
        // tags whose live layers are assembled elsewhere.
        const option = context.options[0];
        if (typeof option !== "object" || option === null || Array.isArray(option)) return false;
        const layers = option.serviceLayers;
        if (typeof layers !== "object" || layers === null || Array.isArray(layers)) return false;
        const exports = Object.hasOwn(layers, origin.module) ? layers[origin.module] : undefined;
        return Array.isArray(exports) && exports.includes(origin.name);
      }
      if (tag.type !== "Identifier") return false;
      const definition = resolveVariable(tag, context.sourceCode)?.defs[0];
      return definition?.type === "ClassName" &&
        (definition.node.type === "ClassDeclaration" || definition.node.type === "ClassExpression") &&
        definition.node.body.body.some((member) =>
          (member.type === "MethodDefinition" || member.type === "PropertyDefinition") &&
          member.static && !member.computed && member.key.type === "Identifier" &&
          (member.key.name === "layer" || (member.key.name === "Default" &&
            member.type === "PropertyDefinition" && member.value !== null &&
            buildsLayer(member.value, context.sourceCode))),
        );
    };

    const isMockingModule = (source: ESTree.Expression): boolean => {
      const option = context.options[0];
      if (typeof option === "object" && option !== null && !Array.isArray(option) && Array.isArray(option.modules)) {
        const modules = option.modules.filter((module): module is string => typeof module === "string");
        return isPackageImport(source, modules);
      }
      return isPackageImport(source, defaultModules);
    };

    const reportServiceStub = (node: ESTree.CallExpression): void => {
      const curried = node.callee.type === "CallExpression";
      const construction = node.callee.type === "CallExpression" ? node.callee : node;
      const callee = unwrap(construction.callee);
      if (layerOperation(callee, context.sourceCode) !== "succeed") return;
      const [service, directValue] = construction.arguments;
      if (curried && directValue !== undefined) return;
      const implementation = curried ? node.arguments[0] : directValue;
      if (service === undefined || service.type === "SpreadElement" || implementation === undefined) return;
      const tag = unwrap(service);
      if (hasRealLayer(tag) && suppliesBehavior(implementation, tag, context.sourceCode)) {
        context.report({ node, messageId: "serviceStub" });
      }
    };

    return {
      CallExpression(node) {
        if (isTestFile(context.filename)) reportServiceStub(node);
        const callee = unwrap(node.callee);
        if (callee.type === "Identifier" && callee.name === "require") {
          const source = node.arguments[0];
          if (source !== undefined && source.type !== "SpreadElement" && isMockingModule(source)) {
            context.report({ node, messageId: "mockImport" });
          }
        }
        if (callee.type !== "Super" && mockingSource(context.sourceCode, callee) === "method") {
          context.report({ node, messageId: "mocking" });
          return;
        }
        if (callee.type !== "MemberExpression") return;
        const name = memberName(callee);
        if (name === null) return;
        if (mockMethods.has(name)) {
          context.report({ node, messageId: "mocking" });
        } else if (mockMatchers.has(name)) {
          context.report({ node, messageId: "mockAssertion" });
        }
      },
      MemberExpression(node) {
        const name = memberName(node);
        const object = unwrap(node.object);
        if (name !== null && mockMetadata.has(name) && object.type === "MemberExpression" && memberName(object) === "mock") {
          context.report({ node, messageId: "mockAssertion" });
        }
      },
      ImportDeclaration(node) {
        if (isMockingModule(node.source)) {
          context.report({ node, messageId: "mockImport" });
        } else if (frameworkModules.has(node.source.value)) {
          for (const specifier of node.specifiers) {
            const name = importedName(specifier);
            if (name !== null && mockImports.has(name)) {
              context.report({ node: specifier, messageId: "mockImport" });
            }
          }
        }
      },
      ImportExpression(node) {
        if (isMockingModule(node.source)) context.report({ node, messageId: "mockImport" });
      },
    };
  },
});
