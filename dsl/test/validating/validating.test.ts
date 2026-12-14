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
            "error: La fonction est 'void' : elle ne peut pas renvoyer de valeur.",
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

    test('rule 4: a name cannot be declared twice where it is visible', async () => {
        expect(await diagnosticsOf(`
            let void entry () {
                var number a = 0
                if a == 0 { var number a = 1 }
                if a == 0 { var number b = 1 } else { var number b = 2 }
            }
            let void walk(number d) { var number d = 2 }
            let void walk(number e, number e) { }
        `)).toEqual([
            "error: La fonction 'walk' est déjà déclarée.",
            "error: Le nom 'a' est déjà déclaré.",
            "error: Le nom 'd' est déjà déclaré.",
            "error: Le nom 'e' est déjà déclaré.",
        ]);
    });

    test('type checking of expressions and instructions', async () => {
        const errors = async (body: string) =>
            diagnosticsOf(`let void entry () { ${body} } let void walk(number d) { }`);
        expect(await errors('var number count = 0 + true'))
            .toEqual(["error: L'opérande de '+' doit être de type 'number', pas 'boolean'."]);
        expect(await errors('var boolean b = 1 and true'))
            .toEqual(["error: L'opérande de 'and' doit être de type 'boolean', pas 'number'."]);
        expect(await errors('var number x = true'))
            .toEqual(["error: La valeur de 'x' doit être de type 'number', pas 'boolean'."]);
        expect(await errors('loop 1 { }')).toEqual(["error: La condition doit être de type 'boolean', pas 'number'."]);
        expect(await errors('walk(false)')).toEqual(["error: L'argument 'd' de 'walk' doit être de type 'number', pas 'boolean'."]);
        expect(await errors('Forward walk(1) in cm')).toEqual(["error: La distance doit être de type 'number', pas 'void'."]);
        expect(await errors('if 1 == true { }'))
            .toEqual(["error: L'opérateur '==' compare deux valeurs de même type, pas 'number' et 'boolean'."]);
    });

    test('chained comparisons are rejected by the type checker', async () => {
        expect(await diagnosticsOf('let void entry () { var number count = 0 loop count < 4 > 5 == true { } }'))
            .toEqual(["error: L'opérande de '>' doit être de type 'number', pas 'boolean'."]);
    });

    test('rule 6: warning for a variable without initial value', async () => {
        expect(await diagnosticsOf('let void entry () { var number x var boolean b x = x + 1 }')).toEqual([
            "warning: La variable 'x' n'a pas de valeur initiale : elle vaudra 0.",
            "warning: La variable 'b' n'a pas de valeur initiale : elle vaudra false.",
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
