import type {
    Assignment, BinaryExpr, Block, BooleanLiteral, ConditionStructure, EntryFunction, FunctionCall, FunctionDecl,
    GetDistance, GetTimestamp, If, Loop, Movement, NumberLiteral, Parameter, Program, Return, RoboMlVisitor,
    Rotation, SetSpeed, UnaryExpr, Unit, VarDecl, VarRef, Variable,
} from './robo-ml-visitor.js';
import { Timestamp } from '../web/simulator/entities.js';
import { BaseScene, type Scene } from '../web/simulator/scene.js';

/** Valeur d'une variable ou d'une expression RoboML. */
export type Value = number | boolean;

/** Vitesse de rotation du robot, en degrés par seconde. */
const ROTATION_SPEED = 90;
/** Garde-fous contre les programmes qui ne s'arrêtent jamais. */
const MAX_STATEMENTS = 100_000;
const MAX_CALL_DEPTH = 500;

/** Nombre de millimètres dans une unité : sert à tout convertir en mm. */
const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10, m: 1000 };

/** Erreur du programme RoboML détectée pendant l'exécution (et non un bug de l'interpréteur). */
export class RuntimeError extends Error { }

/** Sert à quitter la fonction en cours quand on rencontre un `return`. */
class ReturnSignal {
    constructor(readonly value: Value | undefined) { }
}

/**
 * Exécute un programme RoboML.
 * Les longueurs sont en millimètres et le temps en millisecondes.
 */
export class Interpreter implements RoboMlVisitor {

    /** Variables de l'appel en cours, rangées par déclaration. */
    private frame = new Map<Variable, Value>();
    /** Nombre d'appels de fonction imbriqués en ce moment. */
    private callDepth = 0;
    /** Nombre d'instructions et de tours de boucle exécutés depuis le début. */
    private executed = 0;

    /** La scène contient le robot, les murs et l'horloge que le programme va modifier. */
    constructor(readonly scene: Scene) { }

    // ---- Structure du programme -------------------------------------

    /** Point de départ : un programme s'exécute en lançant sa fonction `entry`. */
    visitProgram(node: Program): void {
        node.entry.accept(this);
    }

    /** Exécute le corps de `entry`. Un `return` y arrête simplement le programme. */
    visitEntryFunction(node: EntryFunction): void {
        try {
            node.body.accept(this);
        } catch (signal) {
            if (!(signal instanceof ReturnSignal)) throw signal;
        }
    }

    /**
     * Exécute le corps d'une fonction et renvoie la valeur de son `return`.
     * Appelée par `visitFunctionCall`, une fois les paramètres mis en place.
     */
    visitFunctionDecl(node: FunctionDecl): Value | undefined {
        try {
            node.body.accept(this);
        } catch (signal) {
            if (signal instanceof ReturnSignal) return signal.value;
            throw signal;
        }
        if (node.returnType !== 'void') {
            throw new RuntimeError(`La fonction '${node.name}' s'est terminée sans renvoyer de valeur.`);
        }
        return undefined;
    }

    /**
     * Renvoie la valeur d'un paramètre. Imposée par l'interface du visiteur, mais pas utilisée :
     * les paramètres reçoivent leur valeur dans `visitFunctionCall`.
     */
    visitParameter(node: Parameter): Value {
        return this.read(node);
    }

    /** Exécute dans l'ordre les instructions écrites entre accolades. */
    visitBlock(node: Block): void {
        for (const statement of node.statements) {
            this.tick();
            statement.accept(this);
        }
    }

    // ---- Instructions -----------------------------------------------

    /** varDecl crée la variable, avec sa valeur initiale ou à défaut 0 / false. */
    visitVarDecl(node: VarDecl): void {
        const defaultValue = node.type === 'number' ? 0 : false;
        this.frame.set(node, node.initialValue ? this.evaluate(node.initialValue) : defaultValue);
    }

    /** assignement remplace la valeur d'une variable, à condition de garder le même type. */
    visitAssignment(node: Assignment): void {
        const variable = node.variable.ref!;
        const value = this.evaluate(node.value);
        if (typeof value !== variable.type) {
            throw new RuntimeError(`La variable '${variable.name}' est de type '${variable.type}'.`);
        }
        this.frame.set(variable, value);
    }

    /**
     * Parent commun de Loop et If dans le métamodèle. Aucun noeud de l'AST n'a ce type,
     * donc cette méthode n'est jamais appelée : elle n'existe que pour respecter l'interface.
     */
    visitConditionStructure(_node: ConditionStructure): never {
        throw new RuntimeError('ConditionStructure est abstraite.');
    }

    /** loop répète le corps tant que la condition est vraie. */
    visitLoop(node: Loop): void {
        while (this.boolean(node.condition)) {
            this.tick();
            node.body.accept(this);
        }
    }

    /** if exécute le corps si la condition est vraie, sinon le bloc `else` s'il existe. */
    visitIf(node: If): void {
        if (this.boolean(node.condition)) {
            node.body.accept(this);
        } else {
            node.elseBlock?.accept(this);
        }
    }

    /** return lève un signal qui interrompt la fonction, même au milieu d'une boucle ou d'un `if`. */
    visitReturn(node: Return): never {
        throw new ReturnSignal(node.value ? this.evaluate(node.value) : undefined);
    }

    /** Forward, Backward, Left, Right : déplace le robot et fait avancer l'horloge. */
    visitMovement(node: Movement): void {
        const distance = this.number(node.distance) * MM_PER_UNIT[node.unit];
        const robot = this.scene.robot;
        const start = robot.pos;
        switch (node.direction) {
            case 'Forward': robot.move(distance); break;
            case 'Backward': robot.move(-distance); break;
            case 'Right': robot.side(distance); break;
            case 'Left': robot.side(-distance); break;
        }
        // La durée dépend de la distance réellement parcourue (un mur peut arrêter le robot).
        this.record(robot.pos.minus(start).norm() / robot.speed);
    }

    /** Clock / Anticlock fait pivoter le robot sur place, d'un angle en degrés. */
    visitRotation(node: Rotation): void {
        const angle = this.number(node.angle);
        this.scene.robot.turn(node.direction === 'Clock' ? angle : -angle);
        this.record(Math.abs(angle) / ROTATION_SPEED);
    }

    /** setSpeed change la vitesse des déplacements suivants (stockée en mm/s). */
    visitSetSpeed(node: SetSpeed): void {
        const speed = this.number(node.speed) * MM_PER_UNIT[node.unit];
        if (speed <= 0) {
            throw new RuntimeError('La vitesse doit être strictement positive.');
        }
        this.scene.robot.speed = speed;
    }

    // ---- Expressions ------------------------------------------------

    /**
     * Appel de fonction : on évalue les arguments, exécute la fonction avec ses propres variables,
     * puis revient à celles de l'appelant.
     */
    visitFunctionCall(node: FunctionCall): Value | undefined {
        const fn = node.function.ref as FunctionDecl;
        const args = node.arguments.map(argument => this.evaluate(argument));
        if (this.callDepth >= MAX_CALL_DEPTH) {
            throw new RuntimeError(`Trop d'appels imbriqués (récursion sans fin dans '${fn.name}' ?).`);
        }
        const callerFrame = this.frame;
        this.frame = new Map(fn.parameters.map((parameter, i) => [parameter, args[i]]));
        this.callDepth++;
        try {
            return fn.accept(this);
        } finally {
            this.frame = callerFrame;
            this.callDepth--;
        }
    }

    /** Un nombre écrit dans le programme. */
    visitNumberLiteral(node: NumberLiteral): number {
        return node.value;
    }

    /** true ou false. */
    visitBooleanLiteral(node: BooleanLiteral): boolean {
        return node.value;
    }

    /** Utilisation d'une variable dans une expression : renvoie sa valeur actuelle. */
    visitVarRef(node: VarRef): Value {
        return this.read(node.variable.ref!);
    }

    /** getDistance distance jusqu'à l'obstacle droit devant, dans l'unité demandée. */
    visitGetDistance(node: GetDistance): number {
        const robot = this.scene.robot;
        const hit = robot.getRay().intersect(this.scene.entities);
        // Le capteur est à l'avant du robot et non en son centre.
        const distance = hit ? Math.max(0, hit.minus(robot.pos).norm() - robot.size.x / 2) : this.scene.size.norm();
        return distance / MM_PER_UNIT[node.unit];
    }

    /** getTimestamp permer d'obtenir temps simulé écoulé depuis le départ, en millisecondes. */
    visitGetTimestamp(_node: GetTimestamp): number {
        return this.scene.time;
    }

    /** Opérateurs unaires : - (opposé) et not (négation). */
    visitUnaryExpr(node: UnaryExpr): Value {
        return node.operator === '-' ? -this.number(node.operand) : !this.boolean(node.operand);
    }

    /** Opérateurs binaires : and et or n'évaluent la droite que si nécessaire. */
    visitBinaryExpr(node: BinaryExpr): Value {
        const { left, right, operator } = node;
        switch (operator) {
            case 'and': return this.boolean(left) && this.boolean(right);
            case 'or': return this.boolean(left) || this.boolean(right);
            case '==': return this.evaluate(left) === this.evaluate(right);
            case '!=': return this.evaluate(left) !== this.evaluate(right);
        }
        const a = this.number(left);
        const b = this.number(right);
        switch (operator) {
            case '+': return a + b;
            case '-': return a - b;
            case '*': return a * b;
            case '/':
                if (b === 0) throw new RuntimeError('Division par zéro.');
                return a / b;
            case '<': return a < b;
            case '<=': return a <= b;
            case '>': return a > b;
            case '>=': return a >= b;
        }
    }

    // ---- Outils -----------------------------------------------------

    /** Calcule la valeur d'une expression, et refuse l'appel d'une fonction void. */
    private evaluate(node: { accept: (visitor: RoboMlVisitor) => any }): Value {
        const value = node.accept(this);
        if (value === undefined) {
            throw new RuntimeError('Une fonction void ne donne pas de valeur.');
        }
        return value;
    }

    /** Comme evaluate, mais exige un nombre. */
    private number(node: { accept: (visitor: RoboMlVisitor) => any }): number {
        const value = this.evaluate(node);
        if (typeof value !== 'number') throw new RuntimeError('Un nombre est attendu ici.');
        return value;
    }

    /** Comme evaluate, mais exige un booléen. */
    private boolean(node: { accept: (visitor: RoboMlVisitor) => any }): boolean {
        const value = this.evaluate(node);
        if (typeof value !== 'boolean') throw new RuntimeError('Un booléen est attendu ici.');
        return value;
    }

    /** Lit une variable de l'appel en cours. */
    private read(variable: Variable): Value {
        const value = this.frame.get(variable);
        if (value === undefined) {
            throw new RuntimeError(`La variable '${variable.name}' est utilisée avant d'être déclarée.`);
        }
        return value;
    }

    /** Compte une étape et arrête le programme s'il y en a trop (boucle sans fin). */
    private tick(): void {
        if (++this.executed > MAX_STATEMENTS) {
            throw new RuntimeError('Exécution interrompue : trop d\'instructions (boucle sans fin ?).');
        }
    }

    /** Avance l'horloge et enregistre l'état du robot pour le rejouer dans la page. */
    private record(seconds: number): void {
        if (seconds <= 0) return;
        this.scene.time += seconds * 1000;
        this.scene.timestamps.push(new Timestamp(this.scene.time, this.scene.robot));
    }
}

/** Résultat d'une exécution : la scène dans son état final, avec tout son historique. */
export type Execution = {
    scene: Scene,
    /** Message de l'erreur qui a interrompu le programme, s'il y en a une. */
    error?: string
}

/** Le programme doit avoir été construit sans erreur par Langium. */
export function interpret(program: unknown, scene: Scene = new BaseScene()): Execution {
    try {
        (program as Program).accept(new Interpreter(scene));
        return { scene };
    } catch (error) {
        if (error instanceof RuntimeError) {
            return { scene, error: error.message };
        }
        throw error;
    }
}
