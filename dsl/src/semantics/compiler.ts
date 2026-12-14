/*
 * Compilateur RoboML -> Arduino.
 * Chaque visitXxx renvoie le code C++ du nœud visité ; visitProgram renvoie le fichier .ino complet.
 */
import type {
    Assignment, BinaryExpr, Block, BooleanLiteral, ConditionStructure, EntryFunction, FunctionCall, FunctionDecl,
    GetDistance, GetTimestamp, If, Loop, Movement, NumberLiteral, Parameter, Program, Return, RoboMlVisitor,
    Rotation, SetSpeed, Statement, UnaryExpr, Unit, VarDecl, VarRef, Variable,
} from './robo-ml-visitor.js';

type Visitable = { accept: (visitor: RoboMlVisitor) => any };

const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10, m: 1000 };

const INDENT = '  ';

const DIRECTION_CONSTANT: Record<Movement['direction'], string> = {
    Forward: 'RB_FORWARD',
    Backward: 'RB_BACKWARD',
    Left: 'RB_LEFT',
    Right: 'RB_RIGHT',
};

const CPP_OPERATOR: Record<string, string> = { and: '&&', or: '||', not: '!' };

const ARDUINO_HEADER = `\
#include <PinChangeInt.h>
#include <PinChangeIntConfig.h>
#include <EEPROM.h>
#define _NAMIKI_MOTOR
#include <fuzzy_table.h>
#include <PID_Beta6.h>
#include <MotorWheel.h>
#include <Omni4WD.h>

irqISR(irq1, isr1);
MotorWheel wheel1(3, 2, 4, 5, &irq1);

irqISR(irq2, isr2);
MotorWheel wheel2(11, 12, 14, 15, &irq2);

irqISR(irq3, isr3);
MotorWheel wheel3(9, 8, 16, 17, &irq3);

irqISR(irq4, isr4);
MotorWheel wheel4(10, 7, 18, 19, &irq4);

Omni4WD Omni(&wheel1, &wheel2, &wheel3, &wheel4);

// Broches du capteur à ultrasons : à adapter au robot.
#define RB_TRIG_PIN 6
#define RB_ECHO_PIN 13
#define RB_MAX_DISTANCE_MM 4000.0
#define RB_ROTATION_DEG_PER_S 90.0
#define RB_PAUSE_MS 200

#define RB_FORWARD 0
#define RB_BACKWARD 1
#define RB_LEFT 2
#define RB_RIGHT 3

float rb_speed = 30.0;
unsigned long rb_start = 0;

void rb_stop() {
  Omni.setCarStop();
  Omni.delayMS(RB_PAUSE_MS);
}

int rb_opposite(int dir) {
  switch (dir) {
    case RB_FORWARD:  return RB_BACKWARD;
    case RB_BACKWARD: return RB_FORWARD;
    case RB_LEFT:     return RB_RIGHT;
    default:          return RB_LEFT;
  }
}

void rb_move(int dir, float mm) {
  if (mm < 0) {
    mm = -mm;
    dir = rb_opposite(dir);
  }
  if (mm == 0) return;
  int speed = (int) rb_speed;
  switch (dir) {
    case RB_FORWARD:  Omni.setCarAdvance(speed); break;
    case RB_BACKWARD: Omni.setCarBackoff(speed); break;
    case RB_LEFT:     Omni.setCarLeft(speed); break;
    default:          Omni.setCarRight(speed); break;
  }
  unsigned int durationMs = mm / rb_speed * 1000.0;
  Omni.delayMS(durationMs);
  rb_stop();
}

void rb_turn(bool clockwise, float degrees) {
  if (degrees < 0) {
    degrees = -degrees;
    clockwise = !clockwise;
  }
  if (degrees == 0) return;
  float wheelDistanceFromCenter = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2);
  int wheelSpeed = RB_ROTATION_DEG_PER_S * PI / 180.0 * wheelDistanceFromCenter;
  if (clockwise) Omni.setCarRotateRight(wheelSpeed);
  else Omni.setCarRotateLeft(wheelSpeed);
  unsigned int durationMs = degrees / RB_ROTATION_DEG_PER_S * 1000.0;
  Omni.delayMS(durationMs);
  rb_stop();
}

void rb_setSpeed(float mmPerSecond) {
  if (mmPerSecond > 0) rb_speed = mmPerSecond;
}

float rb_getDistance() {
  digitalWrite(RB_TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(RB_TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(RB_TRIG_PIN, LOW);
  unsigned long echoMicroseconds = pulseIn(RB_ECHO_PIN, HIGH, 30000UL);
  if (echoMicroseconds == 0) return RB_MAX_DISTANCE_MM;
  float soundSpeedMmPerMicrosecond = 0.343;
  return echoMicroseconds * soundSpeedMmPerMicrosecond / 2.0;
}

float rb_getTimestamp() {
  return millis() - rb_start;
}
`;

const ARDUINO_FOOTER = `\
void setup() {
  TCCR1B = TCCR1B & 0xf8 | 0x01;
  TCCR2B = TCCR2B & 0xf8 | 0x01;
  Omni.PIDEnable(0.31, 0.01, 0, 10);
  pinMode(RB_TRIG_PIN, OUTPUT);
  pinMode(RB_ECHO_PIN, INPUT);
}

bool rb_programDone = false;

void loop() {
  if (!rb_programDone) {
    rb_start = millis();
    f_entry();
    rb_programDone = true;
  }
  Omni.setCarStop();
  Omni.delayMS(100);
}
`;

export class Compiler implements RoboMlVisitor {

    private depth = 0;

    // ---- Structure du programme -------------------------------------

    visitProgram(node: Program): string {
        // En C++ une fonction doit être déclarée avant d'être appelée.
        const prototypes = [
            'void f_entry();',
            ...node.functions.map(fn => `${this.signature(fn)};`),
        ];
        const definitions = [
            node.entry.accept(this),
            ...node.functions.map(fn => fn.accept(this)),
        ];
        return [
            ARDUINO_HEADER,
            '// ===================== Programme RoboML =====================',
            '',
            prototypes.join('\n'),
            '',
            definitions.join('\n\n'),
            '',
            '// ===================== Arduino =====================',
            '',
            ARDUINO_FOOTER,
        ].join('\n');
    }

    visitEntryFunction(node: EntryFunction): string {
        return `void f_entry() ${node.body.accept(this)}`;
    }

    visitFunctionDecl(node: FunctionDecl): string {
        let body: string = node.body.accept(this);
        const lastStatement = node.body.statements.at(-1);
        if (node.returnType !== 'void' && lastStatement?.$type !== 'Return') {
            // Un return dans un if peut laisser un chemin sans valeur : comportement indéfini en C++.
            const fallbackReturn = `${INDENT}return ${this.defaultValue(node.returnType)};\n}`;
            body = body.slice(0, -1) + fallbackReturn;
        }
        return `${this.signature(node)} ${body}`;
    }

    visitParameter(node: Parameter): string {
        return `${this.cppType(node.type)} ${this.variableName(node)}`;
    }

    visitBlock(node: Block): string {
        const closingBrace = INDENT.repeat(this.depth) + '}';
        this.depth++;
        const lines = node.statements.map(statement => this.statement(statement));
        this.depth--;
        return ['{', ...lines, closingBrace].join('\n');
    }

    // ---- Instructions -----------------------------------------------

    visitVarDecl(node: VarDecl): string {
        const value = node.initialValue ? node.initialValue.accept(this) : this.defaultValue(node.type);
        return this.line(`${this.cppType(node.type)} ${this.variableName(node)} = ${value};`);
    }

    visitAssignment(node: Assignment): string {
        return this.line(`${this.variableName(node.variable.ref!)} = ${node.value.accept(this)};`);
    }

    visitConditionStructure(_node: ConditionStructure): never {
        throw new Error('ConditionStructure est abstraite.');
    }

    visitLoop(node: Loop): string {
        return this.line(`while (${node.condition.accept(this)}) ${node.body.accept(this)}`);
    }

    visitIf(node: If): string {
        let code = `if (${node.condition.accept(this)}) ${node.body.accept(this)}`;
        if (node.elseBlock) {
            code += ` else ${node.elseBlock.accept(this)}`;
        }
        return this.line(code);
    }

    visitReturn(node: Return): string {
        return this.line(node.value ? `return ${node.value.accept(this)};` : 'return;');
    }

    visitMovement(node: Movement): string {
        const distance = this.toMillimeters(node.distance, node.unit);
        return this.line(`rb_move(${DIRECTION_CONSTANT[node.direction]}, ${distance});`);
    }

    visitRotation(node: Rotation): string {
        const clockwise = node.direction === 'Clock';
        return this.line(`rb_turn(${clockwise}, ${node.angle.accept(this)});`);
    }

    visitSetSpeed(node: SetSpeed): string {
        return this.line(`rb_setSpeed(${this.toMillimeters(node.speed, node.unit)});`);
    }

    // ---- Expressions ------------------------------------------------

    visitFunctionCall(node: FunctionCall): string {
        const fn = node.function.ref as FunctionDecl;
        const args = node.arguments.map(argument => argument.accept(this));
        return `${this.functionName(fn)}(${args.join(', ')})`;
    }

    visitNumberLiteral(node: NumberLiteral): string {
        // "7.0" et non "7" : en C, 7 / 2 vaut 3.
        const text = String(node.value);
        const isAlreadyFloat = text.includes('.') || text.includes('e');
        return isAlreadyFloat ? text : `${text}.0`;
    }

    visitBooleanLiteral(node: BooleanLiteral): string {
        return node.value ? 'true' : 'false';
    }

    visitVarRef(node: VarRef): string {
        return this.variableName(node.variable.ref!);
    }

    visitGetDistance(node: GetDistance): string {
        const millimetersPerUnit = MM_PER_UNIT[node.unit];
        if (millimetersPerUnit === 1) return 'rb_getDistance()';
        return `(rb_getDistance() / ${millimetersPerUnit}.0)`;
    }

    visitGetTimestamp(_node: GetTimestamp): string {
        return 'rb_getTimestamp()';
    }

    visitUnaryExpr(node: UnaryExpr): string {
        const operator = CPP_OPERATOR[node.operator] ?? node.operator;
        return `(${operator}${node.operand.accept(this)})`;
    }

    visitBinaryExpr(node: BinaryExpr): string {
        const operator = CPP_OPERATOR[node.operator] ?? node.operator;
        return `(${node.left.accept(this)} ${operator} ${node.right.accept(this)})`;
    }

    // ---- Outils -----------------------------------------------------

    private statement(statement: Statement): string {
        const code: string = statement.accept(this);
        const isCallAlone = statement.$type === 'FunctionCall';
        return isCallAlone ? this.line(`${code};`) : code;
    }

    private line(code: string): string {
        return INDENT.repeat(this.depth) + code;
    }

    private toMillimeters(expression: Visitable, unit: Unit): string {
        const code = expression.accept(this);
        const millimetersPerUnit = MM_PER_UNIT[unit];
        if (millimetersPerUnit === 1) return code;
        return `(${code} * ${millimetersPerUnit}.0)`;
    }

    private signature(fn: FunctionDecl): string {
        const parameters = fn.parameters.map(parameter => parameter.accept(this));
        return `${this.cppType(fn.returnType)} ${this.functionName(fn)}(${parameters.join(', ')})`;
    }

    private cppType(type: 'number' | 'boolean' | 'void'): string {
        switch (type) {
            case 'number': return 'float';
            case 'boolean': return 'bool';
            case 'void': return 'void';
        }
    }

    private defaultValue(type: 'number' | 'boolean'): string {
        return type === 'number' ? '0.0' : 'false';
    }

    // Préfixes pour éviter les conflits avec le C++ et Arduino (ex. une fonction RoboML "delay").
    private functionName(fn: FunctionDecl): string {
        return `f_${fn.name}`;
    }

    private variableName(variable: Variable): string {
        return `v_${variable.name}`;
    }
}

export function compile(program: unknown): string {
    return (program as Program).accept(new Compiler());
}
