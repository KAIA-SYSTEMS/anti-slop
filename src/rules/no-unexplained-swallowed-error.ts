import { defineRule } from "@oxlint/plugins";

import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";

type HandlerFunction = ESTree.ArrowFunctionExpression | ESTree.Function;

const effectCatchNames = new Set(["catch", "catchAll", "catchCause", "catchDefect", "catchTag"]);
const effectCatchTagsName = new Set(["catchTags"]);
const effectDroppingNames = new Set(["ignore", "orDie"]);
const effectTryNames = new Set(["try", "tryPromise"]);
const effectMatchNames = new Set(["match", "matchEffect"]);

function isHandlerFunction(node: ESTree.Node | undefined): node is HandlerFunction {
  return node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";
}

/** The member name when the node reads `Effect.<name>` and the name is in `names`. */
function effectMemberName(
  node: ESTree.MemberExpression,
  names: ReadonlySet<string>,
): string | undefined {
  if (node.computed || node.object.type !== "Identifier" || node.object.name !== "Effect") {
    return undefined;
  }
  return names.has(node.property.name) ? node.property.name : undefined;
}

/** The options object of a data-first or data-last call, which is always the last argument. */
function lastObjectArgument(node: ESTree.CallExpression): ESTree.ObjectExpression | undefined {
  const options = node.arguments.at(-1);
  return options?.type === "ObjectExpression" ? options : undefined;
}

function readsNoDeclaredVariable(variables: readonly Variable[]): boolean {
  return variables.every(
    (variable) => !variable.references.some((reference) => reference.isRead()),
  );
}

/** A named function expression also declares its own name, which is not the error. */
function isParameter(variable: Variable): boolean {
  return variable.defs.some((definition) => definition.type === "Parameter");
}

function ignoresItsError(sourceCode: SourceCode, handler: HandlerFunction): boolean {
  return (
    handler.params.length === 0 ||
    readsNoDeclaredVariable(sourceCode.getDeclaredVariables(handler).filter(isParameter))
  );
}

function commentIsFirstInBlock(sourceCode: SourceCode, block: ESTree.BlockStatement): boolean {
  const [first] = sourceCode.getCommentsInside(block);
  if (first === undefined || first.value.trim() === "") return false;
  const [statement] = block.body;
  return statement === undefined || first.end <= statement.start;
}

/** Require every place that drops an error to say why in a comment, or to handle the error. */
export const noUnexplainedSwallowedErrorRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require a comment on the line above every place that drops or converts an error without reading it.",
    },
    messages: {
      droppedHandler:
        "This handler drops its error without reading it. Add a comment on the line above saying why the error can be dropped, or handle it.",
      emptyCatch:
        "This `catch` drops its error without reading it. Add a comment as the first line of the block saying why the error can be dropped, or handle it.",
      ignoredEffect:
        "`Effect.{{name}}` hides a typed failure. Add a comment on the line above saying why it can be dropped, or handle the failure.",
    },
  },
  createOnce(context) {
    let commentEndLines = new Set<number>();

    const hasReasonAbove = (node: ESTree.Node): boolean =>
      commentEndLines.has(node.loc.start.line - 1);

    // The flagged node is the `catch` name, so each `.catch(` in a split chain needs its own reason.
    const checkHandler = (reported: ESTree.Node, handler: ESTree.Node | undefined) => {
      if (!isHandlerFunction(handler) || !ignoresItsError(context.sourceCode, handler)) return;
      if (hasReasonAbove(reported)) return;
      context.report({ node: reported, messageId: "droppedHandler" });
    };

    const checkProperty = (call: ESTree.CallExpression, name: string) => {
      for (const property of lastObjectArgument(call)?.properties ?? []) {
        if (
          property.type === "Property" &&
          !property.computed &&
          property.key.type === "Identifier" &&
          property.key.name === name
        ) {
          checkHandler(property.key, property.value);
        }
      }
    };

    return {
      Program() {
        const text = context.sourceCode.text;
        // An end-of-line comment belongs to the code before it, not to the code below.
        const startsItsLine = (comment: ESTree.Comment) =>
          text.slice(text.lastIndexOf("\n", comment.start - 1) + 1, comment.start).trim() === "";
        commentEndLines = new Set(
          context.sourceCode
            .getAllComments()
            .filter((comment) => comment.value.trim() !== "" && startsItsLine(comment))
            .map((comment) => comment.loc.end.line),
        );
      },
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || callee.computed) return;
        if (effectMemberName(callee, effectCatchNames) !== undefined) {
          // Data-last calls take the handler as the only or last argument; data-first calls as the last.
          checkHandler(callee.property, node.arguments.at(-1));
        } else if (effectMemberName(callee, effectCatchTagsName) !== undefined) {
          for (const property of lastObjectArgument(node)?.properties ?? []) {
            if (property.type === "Property") checkHandler(property.key, property.value);
          }
        } else if (effectMemberName(callee, effectTryNames) !== undefined) {
          checkProperty(node, "catch");
        } else if (effectMemberName(callee, effectMatchNames) !== undefined) {
          checkProperty(node, "onFailure");
        } else if (callee.property.name === "catch" && node.arguments.length === 1) {
          checkHandler(callee.property, node.arguments[0]);
        } else if (callee.property.name === "then" && node.arguments.length === 2) {
          checkHandler(callee.property, node.arguments[1]);
        }
      },
      CatchClause(node) {
        const ignoresError =
          node.param === null ||
          readsNoDeclaredVariable(context.sourceCode.getDeclaredVariables(node));
        if (
          !ignoresError ||
          hasReasonAbove(node) ||
          commentIsFirstInBlock(context.sourceCode, node.body)
        ) {
          return;
        }
        context.report({ node, messageId: "emptyCatch" });
      },
      MemberExpression(node) {
        const name = effectMemberName(node, effectDroppingNames);
        if (name === undefined || hasReasonAbove(node)) return;
        context.report({ node, messageId: "ignoredEffect", data: { name } });
      },
    };
  },
});
