/*
 * Interpréteur RoboML (Partie 3 - sémantique par interprétation).
 *
 * Principe général :
 *  - Langium construit l'AST du programme ; le tisseur `RoboMlAcceptWeaver` (fichier généré)
 *    ajoute à chaque nœud une méthode `accept(visitor)` qui appelle `visitor.visitXxx(nœud)`.
 *  - Cette classe est le visiteur : chaque méthode `visitXxx` donne la sémantique d'un concept
 *    du métamodèle, souvent en appelant `accept(this)` sur les enfants du nœud.
 *  - Les instructions (`Forward`, `Clock`, ...) déplacent le robot de la scène du simulateur.
 *    Après chaque mouvement on enregistre un `Timestamp` (position + angle + instant) :
 *    la page web rejoue ensuite ces étapes une par une pour animer le robot.
 *
 * Unités utilisées dans tout l'interpréteur (celles du simulateur) :
 *  - longueurs en millimètres, vitesse en mm/s,
 *  - temps de la scène (`scene.time`) en millisecondes,
 *  - angles en degrés côté RoboML, convertis en radians par le robot du simulateur.
 */
import type {
    Assignment, BinaryExpr, Block, BooleanLiteral, ConditionStructure, EntryFunction, FunctionCall, FunctionDecl,
    Expression, GetDistance, GetTimestamp, If, Loop, Movement, NumberLiteral, Parameter, Program, Return, RoboMlVisitor,
    Rotation, SetSpeed, UnaryExpr, Unit, VarDecl, VarRef, Variable,
} from './robo-ml-visitor.js';
import { Timestamp } from '../web/simulator/entities.js';
import { BaseScene, type Scene } from '../web/simulator/scene.js';
import type { Expression as AstExpression, Type } from '../language/generated/ast.js';
import { TypeChecker } from './type-checker.js';

/** Valeur d'une variable ou d'une expression RoboML. */
export type Value = number | boolean;

/** Vitesse de rotation du robot, en degrés par seconde. */
const ROTATION_SPEED = 90;
/** Garde-fous contre les programmes qui ne s'arrêtent jamais. */
const MAX_STATEMENTS = 100_000; // nombre max d'instructions exécutées au total
const MAX_CALL_DEPTH = 500;     // nombre max d'appels de fonctions imbriqués (récursion)

/** Facteur de conversion d'une unité RoboML vers les millimètres du simulateur. */
const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10, m: 1000 };

/**
 * Erreur due au programme RoboML lui-même (division par zéro, boucle infinie, ...).
 * Elle est rattrapée par `interpret` et affichée à l'utilisateur.
 * Toute autre exception est un bug de l'interpréteur et n'est pas rattrapée.
 */
export class RuntimeError extends Error { }

/**
 * Sert à quitter la fonction en cours quand on rencontre un return.
 * Le return peut être enfoui dans plusieurs blocs / boucles / if : on le lance comme
 * une exception (throw), ce qui remonte la pile d'appels jusqu'au catch de
 * `visitFunctionDecl` (ou `visitEntryFunction`), qui récupère la valeur renvoyée.
 * Ce n'est volontairement pas une sous-classe d'`Error` car ce n'est pas une erreur.
 */
class ReturnSignal {
    constructor(readonly value: Value | undefined) { }
}

/**
 * Exécute un programme RoboML.
 * Les longueurs sont en millimètres et le temps en millisecondes.
 */
export class Interpreter implements RoboMlVisitor {

    /**
     * Variables de l'appel en cours, rangées par déclaration.
     *
     * La clé est le noeud de l'AST qui déclare la variable (`VarDecl` ou `Parameter`), et non
     * son nom : Langium a déjà résolu chaque référence (`VarRef`, `Assignment`) vers sa
     * déclaration, donc pas besoin de gérer nous-mêmes les portées ni les noms en double.
     *
     * Chaque appel de fonction a sa propre Map (voir `visitFunctionCall`) : une fonction ne
     * voit que ses paramètres et ses variables locales (il n'y a pas de variable globale).
     * Les blocs (`{ ... }` d'un loop / if) ne créent pas de nouvelle Map.
     */
    private frame = new Map<Variable, Value>();
    /** Profondeur actuelle des appels de fonctions (pour détecter une récursion infinie). */
    private callDepth = 0;
    /** Nombre d'instructions déjà exécutées (pour détecter une boucle infinie). */
    private executed = 0;

    private readonly types = new TypeChecker();

    /** La scène contient le robot, les murs et l'horloge que le programme va modifier. */
    constructor(readonly scene: Scene) { }

    // ---- Structure du programme -------------------------------------

    /** Point de départ : on exécute uniquement la fonction `entry`, les autres sont appelées par elle. */
    visitProgram(node: Program): void {
        node.entry.accept(this);
    }

    /** `entry` est `void` : un `return` sans valeur y arrête simplement le programme. */
    visitEntryFunction(node: EntryFunction): void {
        try {
            node.body.accept(this);
        } catch (signal) {
            if (!(signal instanceof ReturnSignal)) throw signal; // une vraie erreur : on la laisse remonter
        }
    }

    /**
     * Exécute le corps d'une fonction et renvoie sa valeur de retour.
     * N'est appelée que depuis `visitFunctionCall`, qui a déjà préparé les paramètres dans `frame`.
     */
    visitFunctionDecl(node: FunctionDecl): Value | undefined {
        try {
            node.body.accept(this);
        } catch (signal) {
            if (signal instanceof ReturnSignal) return signal.value;
            throw signal;
        }
        // erreur pour une fonction `number` / `boolean`.
        if (node.returnType !== 'void') {
            throw new RuntimeError(`La fonction '${node.name}' s'est terminée sans renvoyer de valeur.`);
        }
        return undefined;
    }

    /** Lecture d'un paramètre : sa valeur a été placée dans `frame` au moment de l'appel. */
    visitParameter(node: Parameter): Value {
        return this.read(node);
    }

    /** Exécute les instructions du bloc dans l'ordre. */
    visitBlock(node: Block): void {
        for (const statement of node.statements) {
            this.tick();
            statement.accept(this);
        }
    }

    // ---- Instructions -----------------------------------------------

    /**
     * `var number x = ...` : crée (ou réinitialise, si on repasse dessus dans une boucle)
     * la variable. Sans valeur initiale : 0 pour un nombre, false pour un booléen.
     */
    visitVarDecl(node: VarDecl): void {
        const defaultValue = node.type === 'number' ? 0 : false;
        if (node.initialValue) this.expectType(node.initialValue, node.type);
        this.frame.set(node, node.initialValue ? this.evaluate(node.initialValue) : defaultValue);
    }

    /** `x = ...` : la référence `variable` a déjà été résolue par Langium vers sa déclaration. */
    visitAssignment(node: Assignment): void {
        const variable = node.variable.ref!;
        this.expectType(node.value, variable.type);
        const value = this.evaluate(node.value);
        this.frame.set(variable, value);
    }

    /**
     * `ConditionStructure` est la super-classe abstraite de `Loop` et `If` dans le métamodèle :
     * aucun nœud de ce type n'existe dans l'AST, mais l'interface du visiteur générée l'exige.
     */
    visitConditionStructure(_node: ConditionStructure): never {
        throw new RuntimeError('ConditionStructure est abstraite.');
    }

    /** `loop condition { ... }` : équivalent d'un `while`. */
    visitLoop(node: Loop): void {
        while (this.boolean(node.condition)) {
            // Compte aussi chaque tour de boucle, pour arrêter une boucle infinie même si son corps est vide.
            this.tick();
            node.body.accept(this);
        }
    }

    /** if exécute le corps si la condition est vraie, sinon le bloc `else` s'il existe. */
    visitIf(node: If): void {
        if (this.boolean(node.condition)) {
            node.body.accept(this);
        } else {
            node.elseBlock?.accept(this); // le `else` est optionnel
        }
    }

    /** Lance le signal qui sera rattrapé par la fonction englobante (voir `ReturnSignal`). */
    visitReturn(node: Return): never {
        throw new ReturnSignal(node.value ? this.evaluate(node.value) : undefined);
    }

    /** Forward, Backward, Left, Right : déplace le robot et fait avancer l'horloge. */
    visitMovement(node: Movement): void {
        const distance = this.number(node.distance) * MM_PER_UNIT[node.unit]; // conversion en mm
        const robot = this.scene.robot;
        const start = robot.pos;
        switch (node.direction) {
            case 'Forward': robot.move(distance); break;
            case 'Backward': robot.move(-distance); break;
            case 'Right': robot.side(distance); break;
            case 'Left': robot.side(-distance); break;
        }
        // La durée dépend de la distance réellement parcourue (un mur peut arrêter le robot).
        // distance (mm) / vitesse (mm/s) = durée en secondes.
        this.record(robot.pos.minus(start).norm() / robot.speed);
    }

    /** `Clock 90` (sens horaire) ou `Anticlock 90`. L'angle est en degrés. */
    visitRotation(node: Rotation): void {
        const angle = this.number(node.angle);
        // Dans le simulateur, un angle positif tourne dans le sens des aiguilles d'une montre.
        this.scene.robot.turn(node.direction === 'Clock' ? angle : -angle);
        // On considère que le robot tourne à vitesse constante (ROTATION_SPEED degrés / s).
        this.record(Math.abs(angle) / ROTATION_SPEED);
    }


    visitSetSpeed(node: SetSpeed): void {
        const speed = this.number(node.speed) * MM_PER_UNIT[node.unit]; // conversion en mm/s
        if (speed <= 0) {
            throw new RuntimeError('La vitesse doit être strictement positive.');
        }
        this.scene.robot.speed = speed;
    }

    // ---- Expressions ------------------------------------------------

    /**
     * Appel de fonction, utilisé comme instruction (`square()`) ou comme expression (`x = f(2)`).
     * Renvoie `undefined` pour une fonction `void`.
     */
    visitFunctionCall(node: FunctionCall): Value | undefined {
        const fn = node.function.ref as FunctionDecl;
        const args = node.arguments.map((argument, i) => {
            this.expectType(argument, fn.parameters[i].type);
            return this.evaluate(argument);
        });
        if (this.callDepth >= MAX_CALL_DEPTH) {
            throw new RuntimeError(`Trop d'appels imbriqués (récursion sans fin dans '${fn.name}' ?).`);
        }
        // On sauvegarde les variables de l'appelant et on crée une nouvelle Map pour l'appelé,
        // qui contient au départ uniquement ses paramètres (le i-ème paramètre reçoit le i-ème argument).
        // Le nombre d'arguments est vérifié avant, par le validateur.
        const callerFrame = this.frame;
        this.frame = new Map(fn.parameters.map((parameter, i) => [parameter, args[i]]));
        this.callDepth++;
        try {
            return fn.accept(this); // -> visitFunctionDecl
        } finally {
            // Exécuté même si une exception remonte : on retrouve toujours les variables de l'appelant.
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

    /** Lecture d'une variable : la référence pointe vers sa déclaration (`VarDecl` ou `Parameter`). */
    visitVarRef(node: VarRef): Value {
        return this.read(node.variable.ref!);
    }

    /**
     * `getDistance() in cm` : distance entre l'avant du robot et le premier obstacle devant lui,
     * renvoyée dans l'unité demandée.
     */
    visitGetDistance(node: GetDistance): number {
        const robot = this.scene.robot;
        // Rayon partant du centre du robot dans la direction où il regarde : point d'impact le plus proche.
        const hit = robot.getRay().intersect(this.scene.entities);
        // Le capteur est à l'avant du robot et non en son centre : on retire une demi-longueur.
        // Si rien n'est touché (ne devrait pas arriver, la scène est fermée par des murs),
        // on renvoie la diagonale de la scène, plus grande que toute distance possible.
        const distance = hit ? Math.max(0, hit.minus(robot.pos).norm() - robot.size.x / 2) : this.scene.size.norm();
        return distance / MM_PER_UNIT[node.unit]; // conversion mm -> unité demandée
    }

    /** `getTimestamp()` : temps simulé écoulé depuis le début, en millisecondes. */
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
        // 1er groupe : opérateurs qui ne travaillent pas (forcément) sur des nombres.
        switch (operator) {
            case 'and': return this.boolean(left) && this.boolean(right);
            case 'or': return this.boolean(left) || this.boolean(right);
            case '==': return this.evaluate(left) === this.evaluate(right);
            case '!=': return this.evaluate(left) !== this.evaluate(right);
        }
        // 2e groupe : tous les autres opérateurs attendent deux nombres.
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
    /** Évalue une expression ; refuse le résultat d'une fonction `void`. */
    private evaluate(node: Expression): Value {
        const value = node.accept(this);
        if (value === undefined) {
            throw new RuntimeError('Une fonction void ne donne pas de valeur.');
        }
        return value;
    }

    /**
     * Demande au vérificateur de types si l'expression a bien le type attendu, avant de l'évaluer.
     * La validation l'a normalement déjà garanti : c'est une sécurité.
     */
    private expectType(node: Expression, expected: Type): void {
        if (this.types.mismatch(node as unknown as AstExpression, expected)) {
            throw new RuntimeError(expected === 'number' ? 'Un nombre est attendu ici.' : 'Un booléen est attendu ici.');
        }
    }

    /** Évalue une expression qui doit donner un nombre. */
    private number(node: Expression): number {
        this.expectType(node, 'number');
        return this.evaluate(node) as number;
    }

    /** Évalue une expression qui doit donner un booléen (conditions de `loop` / `if`, `and`, `or`, `not`). */
    private boolean(node: Expression): boolean {
        this.expectType(node, 'boolean');
        return this.evaluate(node) as boolean;
    }

    /**
     * Valeur actuelle d'une variable de l'appel en cours.
     * `undefined` si on lit la variable avant d'être passé sur sa déclaration
     * (ex. variable déclarée dans un `if` qui n'a pas été exécuté).
     */
    private read(variable: Variable): Value {
        const value = this.frame.get(variable);
        if (value === undefined) {
            throw new RuntimeError(`La variable '${variable.name}' est utilisée avant d'être déclarée.`);
        }
        return value;
    }

    /** Compte une instruction exécutée et arrête le programme s'il y en a trop (boucle sans fin). */
    private tick(): void {
        if (++this.executed > MAX_STATEMENTS) {
            throw new RuntimeError('Exécution interrompue : trop d\'instructions (boucle sans fin ?).');
        }
    }

    /**
     * Avance l'horloge et enregistre l'état du robot pour le rejouer dans la page.
     * Une action de durée nulle (ex. `Forward 0 in cm`, ou robot bloqué contre un mur) n'est
     * pas enregistrée : deux Timestamps au même instant feraient une division par zéro
     * dans l'interpolation de l'animation (`p.map` dans sketch.ts).
     */
    private record(seconds: number): void {
        if (seconds <= 0) return;
        this.scene.time += seconds * 1000; // secondes -> millisecondes
        // Timestamp copie la position et l'angle actuels du robot (le robot continuera de bouger ensuite).
        this.scene.timestamps.push(new Timestamp(this.scene.time, this.scene.robot));
    }
}

/** Résultat d'une exécution : la scène dans son état final (avec tous les Timestamps) et l'erreur éventuelle. */
export type Execution = {
    scene: Scene,
    /** Message de l'erreur qui a interrompu le programme, s'il y en a une. */
    error?: string
}

/**
 * Point d'entrée de l'interpréteur (appelé par main-browser.ts et par les tests).
 * Le programme doit avoir été construit sans erreur par Langium (sinon le tisseur
 * n'a pas ajouté les méthodes `accept`).
 *
 * `program` est typé `unknown` car l'appelant manipule le type `Program` de l'AST généré
 * par Langium, alors qu'ici on a besoin du type `Program` du visiteur (avec `accept`).
 *
 * En cas d'erreur d'exécution, on renvoie quand même la scène : la page peut ainsi
 * rejouer tout ce que le robot a fait avant l'erreur.
 */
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
