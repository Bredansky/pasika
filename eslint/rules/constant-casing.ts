/**
 * ESLint rule: pasika/constant-casing
 *
 * A constant's name MUST be camelCase, unless a framework requires a
 * specific name (Next.js route handlers exported as GET, POST, PUT, PATCH,
 * DELETE, HEAD, or OPTIONS).
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import { enforceCollectionMemberSpacing } from "./collection-member-spacing";
import { enforceConstantSpacing, NEXTJS_ROUTE_HANDLER_NAMES } from "./constant-spacing";
import {
  enforceControlFlowSpacing,
  enforceRedundantBlankLines,
  enforceTopLevelCallSpacing,
  enforceTopLevelMockSpacing,
} from "./control-flow-spacing";
import { declarationOrderRule } from "./declaration-order";
import { enforceInterfaceMemberSpacing, type InterfaceBody } from "./interface-member-spacing";
import { sourceRootOf } from "./project-root";

function isScreamingSnakeCase(name: string): boolean {
  return /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(name);
}

export const constantCasingRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    fixable: "code",
    docs: {
      description: "Require camelCase module-level constants and safely order and format module declarations.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const sourceRoot = sourceRootOf(context);
    const e2eRoot = path.join(path.dirname(sourceRoot), "e2e");
    const isSourceOrE2eFile = filename.startsWith(sourceRoot + path.sep) || filename.startsWith(e2eRoot + path.sep);
    if (!isSourceOrE2eFile) return {};

    const ordering = declarationOrderRule.create(context);

    return {
      Program(node) {
        ordering.Program?.(node);
        enforceConstantSpacing(context);
        enforceTopLevelCallSpacing(context, node);
        enforceTopLevelMockSpacing(context, node);
      },
      BlockStatement(node) {
        enforceControlFlowSpacing(context, node.body);
        enforceRedundantBlankLines(context, node);
      },
      TSInterfaceBody(node: InterfaceBody) {
        enforceInterfaceMemberSpacing(context, node);
      },
      ArrayExpression(node) {
        enforceCollectionMemberSpacing(context, node, node.elements);
      },
      ObjectExpression(node) {
        enforceCollectionMemberSpacing(context, node, node.properties);
      },
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier") return;
        const declaration = node.parent;
        if (declaration.type !== "VariableDeclaration" || declaration.kind !== "const") return;

        const container = declaration.parent;
        const isModuleLevel =
          container.type === "Program" ||
          (container.type === "ExportNamedDeclaration" && container.parent.type === "Program");
        if (!isModuleLevel) return;

        const { name } = node.id;
        if (!isScreamingSnakeCase(name)) return;
        if (NEXTJS_ROUTE_HANDLER_NAMES.has(name)) return;

        context.report({
          node,
          message: `${name} must be camelCase, unless a framework requires this exact name. See docs/next-codebase-guide/rules/constants-rule.md`,
        });
      },
    };
  },
};
