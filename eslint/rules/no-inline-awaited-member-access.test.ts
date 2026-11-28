import { describe, ruleTester } from "../rule-tester";
import { noInlineAwaitedMemberAccessRule } from "./no-inline-awaited-member-access";

const DOC = "See docs/next-codebase-guide/rules/redundant-aliases-rule.md";
const MESSAGE = `Bind the awaited result or destructure its properties before accessing a property. ${DOC}`;

void describe("A property MUST NOT be accessed directly on an await expression; bind the awaited result or destructure its properties first.", () => {
  ruleTester.run("no-inline-awaited-member-access", noInlineAwaitedMemberAccessRule, {
    valid: [
      "async function run(params) { const { id } = await params; return id; }",
      "async function run(params) { const result = await params; return result.id; }",
      "async function run(response) { return await response.json(); }",
      "async function run(load) { const { id, name } = await load(); return { id, name }; }",
      "async function run(params, use) { const { id } = await params; return use({ credentialId: id }); }",
      "async function run(params, key) { const result = await params; return result?.[key]; }",
      "async function run(params) { return await params.id; }",
    ],
    invalid: [
      {
        code: "async function run(params, account, deleteCredential) { await deleteCredential(account.id, (await params).id); }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(params, renameCredential) { return renameCredential({ credentialId: (await params).id }); }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(load) { const id = (await load()).id; return id; }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(load, key) { return (await load())[key]; }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(load) { return (await load())?.id; }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(load) { return (await load()).method(); }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(load) { return (await load()).user.id; }",
        errors: [{ message: MESSAGE }],
        output: null,
      },
      {
        code: "async function run(first, second) { return [(await first).id, (await second).id]; }",
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
        output: null,
      },
    ],
  });
});
