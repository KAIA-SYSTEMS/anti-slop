import type { ESTree, SourceCode } from "@oxlint/plugins";

import { resolveVariable } from "./local-bindings.ts";

export function importedName(node: ESTree.Node): string | null {
  if (node.type !== "ImportSpecifier") return null;
  return node.imported.type === "Identifier" ? node.imported.name : node.imported.value;
}

export function isTestFrameworkObject(
  sourceCode: SourceCode,
  expression: ESTree.Expression,
): expression is ESTree.IdentifierReference {
  if (expression.type !== "Identifier") return false;
  if (
    (expression.name === "vi" || expression.name === "jest") &&
    sourceCode.isGlobalReference(expression)
  ) {
    return true;
  }

  const variable = resolveVariable(expression, sourceCode);
  if (variable === null || variable.defs.length === 0) {
    return expression.name === "vi" || expression.name === "jest";
  }
  return variable.defs.some((definition) => {
    if (definition.type !== "ImportBinding" || definition.parent?.type !== "ImportDeclaration") {
      return false;
    }
    const source = definition.parent.source.value;
    const name = importedName(definition.node);
    return ((source === "vitest" || source === "vite-plus/test" || source === "@vitest/spy") && name === "vi") ||
      (source === "@jest/globals" && name === "jest");
  });
}

/** Read a static member name, including computed string literals. */
export function memberName(expression: ESTree.MemberExpression): string | null {
  const property = expression.property;
  return expression.computed
    ? property.type === "Literal" && typeof property.value === "string"
      ? property.value
      : null
    : property.type === "Identifier"
      ? property.name
      : null;
}

export function isTestFile(filename: string): boolean {
  return /(?:^|[/\\])(?:__tests__|tests?)[/\\]|\.(?:test|spec)\.[cm]?[jt]sx?$/.test(filename);
}

/** Read the source and original export of a named, default, or namespace import. */
export function importOrigin(
  identifier: Extract<ESTree.Node, { type: "Identifier" }>,
  sourceCode: SourceCode,
): { module: string; name: string } | undefined {
  const definition = resolveVariable(identifier, sourceCode)?.defs[0];
  if (definition?.type !== "ImportBinding" || definition.parent?.type !== "ImportDeclaration") return;
  return {
    module: definition.parent.source.value,
    name: importedName(definition.node) ?? (definition.node.type === "ImportNamespaceSpecifier" ? "*" : "default"),
  };
}

export function isEffectExport(
  expression: ESTree.Expression,
  sourceCode: SourceCode,
  module: string,
  name: string,
): boolean {
  if (expression.type === "Identifier") {
    const origin = importOrigin(expression, sourceCode);
    return origin?.module === module && origin.name === name ||
      (origin?.module === `${module}/${name}` || origin?.module === `effect/${name}`) &&
        (origin.name === "*" || origin.name === "default");
  }
  if (expression.type !== "MemberExpression" || memberName(expression) !== name ||
    expression.object.type !== "Identifier") return false;
  const origin = importOrigin(expression.object, sourceCode);
  return origin?.module === module && origin.name === "*";
}
