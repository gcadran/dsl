import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem } from "langium";
import { parseHelper } from "langium/test";
import { createRoboMlServices } from "../../src/language/robo-ml-module.js";
import type { Program } from "../../src/language/generated/ast.js";
import { compile } from "../../src/semantics/compiler.js";

let parse: ReturnType<typeof parseHelper<Program>>;

beforeAll(async () => {
    const services = createRoboMlServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.RoboMl);
});

async function compileProgram(input: string): Promise<string> {
    const document = await parse(input, { validation: true });
    expect(document.parseResult.parserErrors).toHaveLength(0);
    expect((document.diagnostics ?? []).filter(d => d.severity === 1)).toEqual([]);
    return compile(document.parseResult.value);
}

/** Partie du fichier générée à partir du programme RoboML (sans le prélude ni setup/loop). */
function userCode(code: string): string {
    const start = code.indexOf('// ===================== Programme RoboML');
    const end = code.indexOf('// ===================== Arduino =====');
    return code.slice(start, end).split('\n').slice(2).join('\n').trim();
}

describe('Compiling', () => {

    test('generates the Arduino skeleton', async () => {
        const code = await compileProgram(`let void entry () { }`);
        expect(code).toContain('#include <Omni4WD.h>');
        expect(code).toContain('void setup() {');
        expect(code).toContain('void loop() {');
        expect(code).toContain('f_entry();');
    });

    test('movements, units and speed', async () => {
        const code = await compileProgram(`let void entry () {
            setSpeed(15 in cm)
            Forward 30 in cm
            Backward 1 in m
            Left 20 in mm
            Right 2 in cm
            Clock 90
            Anticlock 45
        }`);
        expect(userCode(code)).toBe(`\
void f_entry();

void f_entry() {
  rb_setSpeed((15.0 * 10.0));
  rb_move(RB_FORWARD, (30.0 * 10.0));
  rb_move(RB_BACKWARD, (1.0 * 1000.0));
  rb_move(RB_LEFT, 20.0);
  rb_move(RB_RIGHT, (2.0 * 10.0));
  rb_turn(true, 90.0);
  rb_turn(false, 45.0);
}`);
    });

    test('functions, variables, control flow and expressions', async () => {
        const code = await compileProgram(`
        let number fact(number n) {
            if n <= 1 { return 1 } else { return n * fact(n - 1) }
        }
        let void entry () {
            var boolean done
            var number d = getDistance() in cm
            loop not done and d > 0.5 {
                d = -fact(3) / 2
                done = getTimestamp() >= 1000 or false
            }
        }`);
        expect(userCode(code)).toBe(`\
void f_entry();
float f_fact(float v_n);

void f_entry() {
  bool v_done = false;
  float v_d = (rb_getDistance() / 10.0);
  while (((!v_done) && (v_d > 0.5))) {
    v_d = ((-f_fact(3.0)) / 2.0);
    v_done = ((rb_getTimestamp() >= 1000.0) || false);
  }
}

float f_fact(float v_n) {
  if ((v_n <= 1.0)) {
    return 1.0;
  } else {
    return (v_n * f_fact((v_n - 1.0)));
  }
  return 0.0;
}`);
    });

    test('a function call used as a statement ends with a semicolon', async () => {
        const code = await compileProgram(`
        let void entry () { square() }
        let void square () { return }`);
        expect(userCode(code)).toContain('  f_square();\n');
        expect(userCode(code)).toContain('void f_square() {\n  return;\n}');
    });
});
