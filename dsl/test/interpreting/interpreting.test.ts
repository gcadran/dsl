import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem } from "langium";
import { parseHelper } from "langium/test";
import * as fs from "node:fs";
import { createRoboMlServices } from "../../src/language/robo-ml-module.js";
import type { Program } from "../../src/language/generated/ast.js";
import { interpret } from "../../src/semantics/interpreter.js";

let parse: ReturnType<typeof parseHelper<Program>>;

beforeAll(async () => {
    const services = createRoboMlServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.RoboMl);
});

async function run(input: string) {
    const document = await parse(input, { validation: true });
    expect(document.parseResult.parserErrors).toHaveLength(0);
    expect((document.diagnostics ?? []).filter(d => d.severity === 1)).toEqual([]);
    return interpret(document.parseResult.value);
}

/** Position finale du robot, relative au départ (en mm), son cap en degrés et le temps écoulé. */
function state({ scene }: Awaited<ReturnType<typeof run>>) {
    return {
        x: Math.round(scene.robot.pos.x - scene.size.x / 2) + 0, // + 0 évite -0
        y: Math.round(scene.robot.pos.y - scene.size.y / 2) + 0,
        angle: Math.round(scene.robot.rad * 180 / Math.PI),
        time: Math.round(scene.time)
    };
}

describe('Interpreting', () => {

    test('movements, units, speed and simulated time', async () => {
        const result = await run(`let void entry () {
            setSpeed(100 in mm)
            Forward 30 in cm
            Right 100 in mm
            Backward 1 in m
            Left 50 in mm
        }`);
        expect(result.error).toBeUndefined();
        expect(state(result)).toEqual({ x: -700, y: 50, angle: 0, time: 14500 });
    });

    test('rotations are clockwise on screen', async () => {
        const result = await run(`let void entry () { Clock 90 Forward 100 in mm Anticlock 180 }`);
        expect(state(result)).toMatchObject({ x: 0, y: 100, angle: -90 });
    });

    test('the square example comes back to its start', async () => {
        const result = await run(fs.readFileSync('examples/square.rob', 'utf-8'));
        expect(result.error).toBeUndefined();
        expect(state(result)).toEqual({ x: 0, y: 0, angle: 1800, time: 60000 });
        expect(result.scene.timestamps).toHaveLength(41);
    });

    test('the obstacle example terminates without leaving the arena', async () => {
        const result = await run(fs.readFileSync('examples/obstacle.rob', 'utf-8'));
        expect(result.error).toBeUndefined();
        expect(result.scene.time).toBeGreaterThanOrEqual(60000);
        for (const { pos } of result.scene.timestamps) {
            expect(Math.min(pos.x, pos.y)).toBeGreaterThanOrEqual(124);
            expect(Math.max(pos.x, pos.y)).toBeLessThanOrEqual(9876);
        }
    });

    test('walls stop the robot and the sensor measures them', async () => {
        const result = await run(`let void entry () {
            Forward 100 in m
            if getDistance() in cm < 1 { Backward 10 in cm }
        }`);
        expect(state(result)).toMatchObject({ x: 4775, y: 0 });
    });

    test('functions, recursion, variables and conditions', async () => {
        const result = await run(`
            let void entry () {
                var number d = sum(4)
                var boolean ok = d == 10 and not (d > 10) or false
                if ok { Forward d in mm } else { Backward d in mm }
            }
            let number sum(number n) {
                if n <= 0 { return 0 }
                return n + sum(n - 1)
            }
        `);
        expect(result.error).toBeUndefined();
        expect(state(result)).toMatchObject({ x: 10 });
    });

    test('the interpreter also checks types when validation is skipped', async () => {
        const document = await parse('let void entry () { var number x = 1 + true }');
        expect(interpret(document.parseResult.value).error).toBe("L'opérande de '+' doit être de type 'number', pas 'boolean'.");
    });

    test('an infinite loop is not an error: it is simulated up to a limit', async () => {
        const moving = await run('let void entry () { loop true { Forward 1 in m Clock 90 } }');
        expect(moving.error).toBeUndefined();
        expect(moving.truncated).toBe(true);
        expect(moving.scene.timestamps.length).toBeGreaterThan(10_000);

        const empty = await run('let void entry () { loop true { } }');
        expect(empty).toMatchObject({ truncated: true });
        expect(empty.error).toBeUndefined();
    });

    test('runtime errors stop the program with a message', async () => {
        const error = async (body: string) => (await run(`let void entry () { ${body} }`)).error;
        expect(await error('var number x = 1 / 0')).toBe('Division par zéro.');
        expect(await error('x = 1 var number x')).toBeUndefined();
        expect(await error('var number y = x var number x')).toContain('avant d\'être déclarée');
        const recursion = await run('let void entry () { f() } let void f() { f() }');
        expect(recursion.error).toContain('récursion');
    });
});
