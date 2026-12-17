import type { CSSRuleDefinition } from "@eslint/css";
import type { Rule } from "eslint";
import type { ProjectIndex } from "../project/index";
import { getProjectIndex } from "../project/load-project";
import { refineProjectIndexWithTypes } from "../project/typed-export-kinds";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

/** ESLint-facing rule definition with its project data supplied explicitly. */
export interface ProjectRule<Context = Rule.RuleContext, Listener = Rule.RuleListener, Meta = Rule.RuleMetaData> {
  meta: Meta;
  create: (context: Context, project: ProjectIndex | undefined) => Listener;
}

export type CssProjectRule = ProjectRule<
  Parameters<CSSRuleDefinition["create"]>[0],
  ReturnType<CSSRuleDefinition["create"]>,
  NonNullable<CSSRuleDefinition["meta"]>
>;

export function projectRule<Context extends { cwd?: string }, Listener, Meta>(
  definition: ProjectRule<Context, Listener, Meta>,
  projectFor: (context: Context) => ProjectIndex | undefined = (context) => getProjectIndex(sourceRootOf(context)),
): { meta: Meta; create: (context: Context) => Listener } {
  return {
    meta: definition.meta,
    create: (context) => {
      const index = projectFor(context);
      if (index === undefined) return definition.create(context, undefined);
      const sourceCode: unknown = "sourceCode" in context ? context.sourceCode : undefined;
      const services = typedParserServices(
        typeof sourceCode === "object" && sourceCode !== null && "parserServices" in sourceCode
          ? sourceCode.parserServices
          : undefined,
      );
      const refined = services === undefined ? index : refineProjectIndexWithTypes(index, services.program);
      return definition.create(context, refined);
    },
  };
}
