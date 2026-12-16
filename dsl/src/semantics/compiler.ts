/*
 * Compilateur RoboML -> Arduino.
 *
 * Même principe que l'interpréteur (patron visiteur), mais au lieu d'exécuter le programme,
 * chaque visitXxx renvoie le code C++ du nœud visité :
 *  - une expression renvoie une expression C++ (ex. "(v_count + 1.0)"),
 *  - une instruction renvoie une ligne déjà indentée,
 *  - visitProgram renvoie le fichier .ino complet.
 */
import type {
    Assignment, BinaryExpr, Block, BooleanLiteral, ConditionStructure, EntryFunction, FunctionCall, FunctionDecl,
    GetDistance, GetTimestamp, If, Loop, Movement, NumberLiteral, Parameter, Program, Return, RoboMlVisitor,
    Rotation, SetSpeed, Statement, UnaryExpr, Unit, VarDecl, VarRef, Variable,
} from './robo-ml-visitor.js';

/** N'importe quel nœud de l'AST (il a une méthode accept). */
type Visitable = { accept: (visitor: RoboMlVisitor) => any };

/** Tout est converti en millimètres dans le code généré, comme dans l'interpréteur. */
const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10, m: 1000 };

const INDENT = '  ';

/** Constantes définies dans ARDUINO_HEADER. */
const DIRECTION_CONSTANT: Record<Movement['direction'], string> = {
    Forward: 'RB_FORWARD',
    Backward: 'RB_BACKWARD',
    Left: 'RB_LEFT',
    Right: 'RB_RIGHT',
};

/** Opérateurs RoboML qui ne s'écrivent pas comme en C++ (les autres sont identiques). */
const CPP_OPERATOR: Record<string, string> = { and: '&&', or: '||', not: '!' };

/**
 * Début de chaque .ino : bibliothèques et roues (repris de l'exemple fourni),
 * puis les fonctions rb_* appelées par le code traduit (rb_move, rb_turn, ...).
 * Le robot ne mesure pas la distance parcourue : on roule pendant distance / vitesse.
 */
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
#define RB_PAUSE_MS 200

// Rotation : vitesse demandée à setCarRotateRight / setCarRotateLeft (mm/s), et vitesse
// à laquelle le robot tourne alors réellement, MESURÉE sur le robot (degrés par seconde).
// La formule de la bibliothèque Omni4WD (WHEELSPAN = 300 mm par défaut) prévoit 81 °/s,
// mais le robot tourne deux fois plus vite : Clock 90 calculé avec 81 °/s faisait 180°.
// Si les virages sont encore faux : nouvelle valeur = valeur actuelle x angle réel / angle demandé.
#define RB_ROTATION_SPEED 150
#define RB_ROTATION_DEG_PER_S 162.0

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
  if (clockwise) Omni.setCarRotateRight(RB_ROTATION_SPEED);
  else Omni.setCarRotateLeft(RB_ROTATION_SPEED);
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

/**
 * Fin de chaque .ino : setup() et loop() obligatoires en Arduino.
 * loop() est répétée à l'infini : le programme RoboML (f_entry) n'est lancé qu'une fois.
 */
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

/** Traduit un programme RoboML en programme Arduino. */
export class Compiler implements RoboMlVisitor {

    /** Niveau d'indentation des lignes générées (augmente à chaque bloc). */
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

    /** La fonction entry devient f_entry, appelée depuis loop(). */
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

    /** { ... } : les instructions sont indentées d'un niveau de plus que l'accolade. */
    visitBlock(node: Block): string {
        const closingBrace = INDENT.repeat(this.depth) + '}';
        this.depth++;
        const lines = node.statements.map(statement => this.statement(statement));
        this.depth--;
        return ['{', ...lines, closingBrace].join('\n');
    }

    // ---- Instructions -----------------------------------------------

    /** Sans valeur initiale : 0 pour un nombre, false pour un booléen (comme l'interpréteur). */
    visitVarDecl(node: VarDecl): string {
        const value = node.initialValue ? node.initialValue.accept(this) : this.defaultValue(node.type);
        return this.line(`${this.cppType(node.type)} ${this.variableName(node)} = ${value};`);
    }

    visitAssignment(node: Assignment): string {
        return this.line(`${this.variableName(node.variable.ref!)} = ${node.value.accept(this)};`);
    }

    /** Classe abstraite du métamodèle (parent de Loop et If) : jamais présente dans l'AST. */
    visitConditionStructure(_node: ConditionStructure): never {
        throw new Error('ConditionStructure est abstraite.');
    }

    /** loop condition { ... } est un while. */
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

    /** Forward 30 in cm -> rb_move(RB_FORWARD, (30.0 * 10.0)); */
    visitMovement(node: Movement): string {
        const distance = this.toMillimeters(node.distance, node.unit);
        return this.line(`rb_move(${DIRECTION_CONSTANT[node.direction]}, ${distance});`);
    }

    /** Clock 90 -> rb_turn(true, 90.0);  (true = sens horaire) */
    visitRotation(node: Rotation): string {
        const clockwise = node.direction === 'Clock';
        return this.line(`rb_turn(${clockwise}, ${node.angle.accept(this)});`);
    }

    /** setSpeed(15 in cm) -> rb_setSpeed((15.0 * 10.0)); vitesse en mm/s */
    visitSetSpeed(node: SetSpeed): string {
        return this.line(`rb_setSpeed(${this.toMillimeters(node.speed, node.unit)});`);
    }

    // ---- Expressions ------------------------------------------------

    /** Appel utilisé dans une expression ; utilisé seul sur une ligne, statement() ajoute le ";". */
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

    /** Le capteur mesure en mm : on divise pour obtenir l'unité demandée. */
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

    /** Toujours entre parenthèses : la priorité des opérateurs est déjà donnée par l'AST. */
    visitBinaryExpr(node: BinaryExpr): string {
        const operator = CPP_OPERATOR[node.operator] ?? node.operator;
        return `(${node.left.accept(this)} ${operator} ${node.right.accept(this)})`;
    }

    // ---- Outils -----------------------------------------------------

    /** Une instruction d'un bloc. Un appel de fonction seul sur sa ligne a besoin d'un ";". */
    private statement(statement: Statement): string {
        const code: string = statement.accept(this);
        const isCallAlone = statement.$type === 'FunctionCall';
        return isCallAlone ? this.line(`${code};`) : code;
    }

    /** Une ligne indentée au niveau courant. */
    private line(code: string): string {
        return INDENT.repeat(this.depth) + code;
    }

    /** Expression convertie en mm (ou mm/s) : multipliée seulement si l'unité n'est pas déjà mm. */
    private toMillimeters(expression: Visitable, unit: Unit): string {
        const code = expression.accept(this);
        const millimetersPerUnit = MM_PER_UNIT[unit];
        if (millimetersPerUnit === 1) return code;
        return `(${code} * ${millimetersPerUnit}.0)`;
    }

    /** Ex. : float f_fact(float v_n) */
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

/** Point d'entrée appelé par la CLI (generator.ts) : renvoie le contenu du fichier .ino. */
export function compile(program: unknown): string {
    return (program as Program).accept(new Compiler());
}
