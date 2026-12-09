import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { AstUtils, EmptyFileSystem, type LangiumDocument } from "langium";
import { clearDocuments, parseHelper } from "langium/test";
import * as fs from "node:fs";
import { createRoboMlServices } from "../../src/language/robo-ml-module.js";
import { Program, isAssignment, isFunctionCall, isVarRef } from "../../src/language/generated/ast.js";

let services: ReturnType<typeof createRoboMlServices>;
let parse:    ReturnType<typeof parseHelper<Program>>;
let document: LangiumDocument<Program> | undefined;

beforeAll(async () => {
    services = createRoboMlServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.RoboMl);
});

afterEach(async () => {
    document && clearDocuments(services.shared, [ document ]);
});

describe('Linking tests', () => {

    test('variables and functions are resolved in the square example', async () => {
        document = await parse(fs.readFileSync('examples/square.rob', 'utf-8'));
        const nodes = AstUtils.streamAst(document.parseResult.value).toArray();

        const varRefs = nodes.filter(isVarRef).map(r => `${r.variable.ref?.$type} ${r.variable.ref?.name}`);
        const assigns = nodes.filter(isAssignment).map(a => `${a.variable.ref?.$type} ${a.variable.ref?.name}`);
        const calls   = nodes.filter(isFunctionCall).map(c => `${c.function.ref?.$type} ${c.function.ref?.name}`);

        expect(varRefs).toEqual(['VarDecl count', 'VarDecl count']);
        expect(assigns).toEqual(['VarDecl count']);
        expect(calls).toEqual(['FunctionDecl square']);  // déclarée après entry : l'ordre n'a pas d'importance
    });

    test('a parameter can be used inside its function', async () => {
        document = await parse(`
            let void entry () { walk(10) }
            let void walk(number d) { Forward d in cm }
        `);
        const refs = AstUtils.streamAst(document.parseResult.value).filter(isVarRef).toArray();
        expect(refs.map(r => `${r.variable.ref?.$type} ${r.variable.ref?.name}`)).toEqual(['Parameter d']);
    });

    test('an unknown variable is reported', async () => {
        document = await parse(`let void entry () { Forward unknown in cm }`);
        const ref = AstUtils.streamAst(document.parseResult.value).filter(isVarRef).head();
        expect(ref?.variable.ref).toBeUndefined();
        expect(ref?.variable.error?.message).toContain('unknown');
    });
});
