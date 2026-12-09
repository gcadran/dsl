import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem, type LangiumDocument } from "langium";
import { expandToString as s } from "langium/generate";
import { parseHelper } from "langium/test";
import * as fs from "node:fs";
import { createRoboMlServices } from "../../src/language/robo-ml-module.js";
import { Program, isProgram, isBinaryExpr, isVarDecl, type Expression } from "../../src/language/generated/ast.js";

let services: ReturnType<typeof createRoboMlServices>;
let parse:    ReturnType<typeof parseHelper<Program>>;

beforeAll(async () => {
    services = createRoboMlServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.RoboMl);
});

describe('Parsing tests', () => {

    test('parse the square example of the subject', async () => {
        const document = await parse(fs.readFileSync('examples/square.rob', 'utf-8'));
        expect(checkDocumentValid(document)).toBeUndefined();

        const program = document.parseResult.value;
        expect(program.entry.body.statements.map(st => st.$type)).toEqual(['SetSpeed', 'VarDecl', 'Loop']);
        expect(program.functions.map(fn => fn.name)).toEqual(['square']);
        expect(program.functions[0].body.statements.map(st => st.$type))
            .toEqual(['Movement', 'Rotation', 'Movement', 'Rotation', 'Movement', 'Rotation', 'Movement', 'Rotation']);
    });

    test('parse the obstacle example of the subject', async () => {
        const document = await parse(fs.readFileSync('examples/obstacle.rob', 'utf-8'));
        expect(checkDocumentValid(document)).toBeUndefined();
    });

    test('operator precedence: * before +, comparison before and', async () => {
        const document = await parse(s`
            let void entry () {
                var boolean b = 1 + 2 * 3 < 10 and not false
            }
        `);
        expect(checkDocumentValid(document)).toBeUndefined();
        const decl = document.parseResult.value.entry.body.statements[0];
        expect(isVarDecl(decl) && show(decl.initialValue!)).toBe('(((1 + (2 * 3)) < 10) and (not false))');
    });

    test('exactly one entry function is required', async () => {
        const document = await parse(`let void square() { Clock 90 }`);
        expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
    });
});

/** Réécrit une expression avec toutes ses parenthèses, pour vérifier les priorités. */
function show(e: Expression): string {
    switch (e.$type) {
        case 'BinaryExpr': return isBinaryExpr(e) ? `(${show(e.left)} ${e.operator} ${show(e.right)})` : '';
        case 'UnaryExpr': return `(${e.operator} ${show(e.operand)})`;
        case 'NumberLiteral': return String(e.value);
        case 'BooleanLiteral': return String(e.value);
        default: return e.$type;
    }
}

function checkDocumentValid(document: LangiumDocument): string | undefined {
    return document.parseResult.parserErrors.length && s`
        Parser errors:
          ${document.parseResult.parserErrors.map(e => e.message).join('\n  ')}
    `
        || document.parseResult.value === undefined && `ParseResult is 'undefined'.`
        || !isProgram(document.parseResult.value) && `Root AST object is a ${document.parseResult.value.$type}, expected a '${Program}'.`
        || undefined;
}
