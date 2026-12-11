import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem, type LangiumDocument } from "langium";
import { parseHelper } from "langium/test";
import * as fs from "node:fs";
import type { Diagnostic } from "vscode-languageserver-types";
import { createRoboMlServices } from "../../src/language/robo-ml-module.js";
import { Program } from "../../src/language/generated/ast.js";

let services: ReturnType<typeof createRoboMlServices>;
let parse:    (input: string) => Promise<LangiumDocument<Program>>;

beforeAll(async () => {
    services = createRoboMlServices(EmptyFileSystem);
    const doParse = parseHelper<Program>(services.RoboMl);
    parse = (input: string) => doParse(input, { validation: true });
});

async function diagnosticsOf(input: string): Promise<string[]> {
    const document = await parse(input);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    return (document.diagnostics ?? []).map(diagnosticToString);
}

describe('Validating', () => {

    test('the examples of the subject have no diagnostics', async () => {
        expect(await diagnosticsOf(fs.readFileSync('examples/square.rob', 'utf-8'))).toEqual([]);
        expect(await diagnosticsOf(fs.readFileSync('examples/obstacle.rob', 'utf-8'))).toEqual([]);
    });

    test('incomplete code does not crash the validator', async () => {
        const document = await parse('let void entry () { } let number f(');
        expect((document.diagnostics ?? []).map(d => d.message).join()).not.toContain('Root node must be an AstNode');
    });

    test('rule 1: wrong number of arguments', async () => {
        expect(await diagnosticsOf(`
            let void entry () { walk(1, 2) }
            let void walk(number d) { Forward d in cm }
        `)).toEqual([
            "error: La fonction 'walk' attend 1 argument(s), mais 2 ont été donné(s)."
        ]);
    });

    test('rule 2: returns must match the return type', async () => {
        expect(await diagnosticsOf(`
            let void entry () { return 1 }
            let void stop() { return true }
            let number twice(number x) { Forward x in cm }
            let number half(number x) { return }
        `)).toEqual([
            "error: La fonction 'entry' est 'void' : elle ne peut pas renvoyer de valeur.",
            "error: La fonction 'stop' est 'void' : elle ne peut pas renvoyer de valeur.",
            "error: La fonction 'twice' doit renvoyer une valeur de type 'number'.",
            "error: La fonction 'half' doit renvoyer une valeur de type 'number'.",
        ]);
    });

    test('rule 2: the returned value must have the declared type', async () => {
        expect(await diagnosticsOf(`
            let void entry () { }
            let number double(number x) { return true }
            let boolean isFar(number d) { return d * 2 }
            let number triple(number x) { return x * 3 }
            let boolean isNear(number d) { return d < 10 and not isFar(d) }
            let number again(number x) { return triple(x) }
        `)).toEqual([
            "error: La fonction 'double' doit renvoyer une valeur de type 'number', pas 'boolean'.",
            "error: La fonction 'isFar' doit renvoyer une valeur de type 'boolean', pas 'number'.",
        ]);
    });

    test('rule 3: names should be in camelCase', async () => {
        expect(await diagnosticsOf(`
            let void entry () { var number My_Count = 0 }
            let void Turn(number Angle) { Clock Angle }
        `)).toEqual([
            "warning: Le nom 'My_Count' devrait être en camelCase (ex. : maVariable).",
            "warning: Le nom 'Angle' devrait être en camelCase (ex. : maVariable).",
            "warning: Le nom 'Turn' devrait être en camelCase (ex. : maVariable).",
        ]);
    });
});

function diagnosticToString(d: Diagnostic) {
    return `${d.severity === 1 ? 'error' : 'warning'}: ${d.message}`;
}
