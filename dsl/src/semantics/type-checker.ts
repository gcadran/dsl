/*
 * Vérificateur de types de RoboML.
 *
 * Chaque `visitXxx` vérifie son nœud et ses enfants. Pour une expression, il renvoie son type ;
 * pour le reste, rien. Le type est `undefined` quand on ne peut pas le savoir (référence inconnue,
 * code incomplet) : Langium signale déjà ces erreurs, on n'en ajoute pas d'autres.
 *
 * Il est utilisé à deux endroits :
 *  - par Langium à chaque modification du document, pour souligner les erreurs dans l'éditeur ;
 *  - une fois par `interpret`, avant d'exécuter le programme.
 */
import {
    RoboMlValidationVisitor,
    type Assignment, type BinaryExpr, type Block, type BooleanLiteral, type ConditionStructure, type EntryFunction,
    type Expression, type FunctionCall, type FunctionDecl, type GetDistance, type GetTimestamp, type If, type Loop,
    type Movement, type NumberLiteral, type Parameter, type Program, type Return, type ReturnType, type Rotation,
    type SetSpeed, type Type, type UnaryExpr, type VarDecl, type VarRef,
} from './robo-ml-visitor.js';

export class TypeChecker extends RoboMlValidationVisitor {

    /** Fonction en cours de vérification (`undefined` dans `entry`). */
    private currentFunction: FunctionDecl | undefined;
    /** Nombre de `return` rencontrés dans la fonction en cours. */
    private returnCount = 0;

    /** Vérifie tout un programme et renvoie les messages d'erreur. */
    check(program: Program): string[] {
        const errors: string[] = [];
        this.visitRoot(program, (severity, message) => {
            if (severity === 'error') errors.push(message);
        });
        return errors;
    }

    // ---- Structure du programme -------------------------------------

    visitProgram(node: Program): void {
        this.visit(node.entry);
        node.functions.forEach(fn => this.visit(fn));
    }

    visitEntryFunction(node: EntryFunction): void {
        this.currentFunction = undefined;
        this.visit(node.body);
    }

    /** Une fonction `number` ou `boolean` doit contenir au moins un `return`. */
    visitFunctionDecl(node: FunctionDecl): void {
        this.currentFunction = node;
        this.returnCount = 0;
        this.visit(node.body);
        if (node.returnType !== 'void' && this.returnCount === 0) {
            this.validationAccept('error', `La fonction '${node.name}' doit renvoyer une valeur de type '${node.returnType}'.`,
                { node, property: 'name' });
        }
    }

    /** Rien à vérifier : le type d'un paramètre est celui qui est écrit. */
    visitParameter(node: Parameter): Type {
        return node.type;
    }

    visitBlock(node: Block): void {
        node.statements.forEach(statement => this.visit(statement));
    }

    // ---- Instructions -----------------------------------------------

    visitVarDecl(node: VarDecl): void {
        this.expect(node.initialValue, node.type, `La valeur de '${node.name}'`);
    }

    visitAssignment(node: Assignment): void {
        const variable = node.variable?.ref;
        this.expect(node.value, variable?.type, `La valeur de '${variable?.name}'`);
    }

    /** `ConditionStructure` est abstraite : on ne passe ici que par `visitLoop` et `visitIf`. */
    visitConditionStructure(node: ConditionStructure): void {
        this.expect(node.condition, 'boolean', 'La condition');
        this.visit(node.body);
    }

    visitLoop(node: Loop): void {
        this.visitConditionStructure(node);
    }

    visitIf(node: If): void {
        this.visitConditionStructure(node);
        this.visit(node.elseBlock);
    }

    /** La valeur renvoyée doit correspondre au type de retour de la fonction. */
    visitReturn(node: Return): void {
        this.returnCount++;
        const actual = this.visit(node.value);
        const fn = this.currentFunction;

        if (!fn || fn.returnType === 'void') {
            if (node.value) {
                const subject = fn ? `La fonction '${fn.name}'` : 'La fonction';
                this.validationAccept('error', `${subject} est 'void' : elle ne peut pas renvoyer de valeur.`,
                    { node, property: 'value' });
            }
        } else if (!node.value) {
            this.validationAccept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}'.`,
                { node });
        } else if (actual && actual !== fn.returnType) {
            this.validationAccept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}', pas '${actual}'.`,
                { node, property: 'value' });
        }
    }

    visitMovement(node: Movement): void {
        this.expect(node.distance, 'number', 'La distance');
    }

    visitRotation(node: Rotation): void {
        this.expect(node.angle, 'number', "L'angle");
    }

    visitSetSpeed(node: SetSpeed): void {
        this.expect(node.speed, 'number', 'La vitesse');
    }

    // ---- Expressions ------------------------------------------------

    /** Chaque argument a le type du paramètre correspondant (leur nombre est vérifié par le validateur). */
    visitFunctionCall(node: FunctionCall): ReturnType | undefined {
        const fn = node.function?.ref;
        node.arguments.forEach((argument, i) => {
            const parameter = fn?.parameters[i];
            this.expect(argument, parameter?.type, `L'argument '${parameter?.name}' de '${fn?.name}'`);
        });
        return fn?.returnType;
    }

    visitNumberLiteral(_node: NumberLiteral): Type {
        return 'number';
    }

    visitBooleanLiteral(_node: BooleanLiteral): Type {
        return 'boolean';
    }

    visitVarRef(node: VarRef): Type | undefined {
        return node.variable?.ref?.type;
    }

    visitGetDistance(_node: GetDistance): Type {
        return 'number';
    }

    visitGetTimestamp(_node: GetTimestamp): Type {
        return 'number';
    }

    /** `-` s'applique à un nombre, `not` à un booléen, et le résultat garde ce type. */
    visitUnaryExpr(node: UnaryExpr): Type {
        const type: Type = node.operator === '-' ? 'number' : 'boolean';
        this.expect(node.operand, type, `L'opérande de '${node.operator}'`);
        return type;
    }

    /** Chaque opérateur impose le type de ses deux opérandes et détermine celui du résultat. */
    visitBinaryExpr(node: BinaryExpr): Type {
        const { left, right, operator } = node;
        if (operator === '==' || operator === '!=') {
            const a = this.visit(left);
            const b = this.visit(right);
            if (a && b && (a !== b || a === 'void')) {
                this.validationAccept('error', `L'opérateur '${operator}' compare deux valeurs de même type, pas '${a}' et '${b}'.`,
                    { node, property: 'operator' });
            }
            return 'boolean';
        }
        const operands: Type = operator === 'and' || operator === 'or' ? 'boolean' : 'number';
        this.expect(left, operands, `L'opérande de '${operator}'`);
        this.expect(right, operands, `L'opérande de '${operator}'`);
        return ['+', '-', '*', '/'].includes(operator) ? 'number' : 'boolean';
    }

    // ---- Outils -----------------------------------------------------

    /**
     * Visite un enfant et renvoie son type.
     */
    private visit(node: { accept?: Expression['accept'] } | undefined): ReturnType | undefined {
        return node?.accept?.(this);
    }

    /** Visite l'expression et signale une erreur si elle n'a pas le type attendu. */
    private expect(expr: Expression | undefined, expected: Type | undefined, subject: string): void {
        const actual = this.visit(expr);
        if (expr && expected && actual && actual !== expected) {
            this.validationAccept('error', `${subject} doit être de type '${expected}', pas '${actual}'.`, { node: expr });
        }
    }
}
