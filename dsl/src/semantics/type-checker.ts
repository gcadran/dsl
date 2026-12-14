/*
 * Vérificateur de types de RoboML.
 */
import type { ValidationAcceptor } from 'langium';
import {
    isBinaryExpr, isBooleanLiteral, isFunctionCall, isGetDistance, isGetTimestamp, isNumberLiteral, isUnaryExpr, isVarRef,
    type Assignment, type BinaryExpr, type ConditionStructure, type Expression, type FunctionCall, type Movement,
    type ReturnType, type Rotation, type SetSpeed, type Type, type UnaryExpr, type VarDecl,
} from '../language/generated/ast.js';

export class TypeChecker {

    /**
     * Type d'une expression, déduit de sa forme (sans l'exécuter).
     * `undefined` quand on ne peut pas le savoir (référence inconnue, code incomplet) :
     * Langium signale déjà ces erreurs, on n'en ajoute pas d'autres.
     */
    typeOf(expr: Expression | undefined): ReturnType | undefined {
        if (isNumberLiteral(expr) || isGetDistance(expr) || isGetTimestamp(expr)) return 'number';
        if (isBooleanLiteral(expr)) return 'boolean';
        if (isBinaryExpr(expr)) return ['+', '-', '*', '/'].includes(expr.operator) ? 'number' : 'boolean';
        if (isUnaryExpr(expr)) return expr.operator === '-' ? 'number' : 'boolean';
        if (isVarRef(expr)) return expr.variable?.ref?.type;
        if (isFunctionCall(expr)) return expr.function?.ref?.returnType;
        return undefined;
    }

    /** Renvoie le type réel de `expr` s'il est connu et différent du type attendu, sinon `undefined`. */
    mismatch(expr: Expression | undefined, expected: Type): ReturnType | undefined {
        const actual = this.typeOf(expr);
        return actual === expected ? undefined : actual;
    }

    // ---- Règles de validation ---------------------------------------

    /** Chaque opérateur impose le type de ses deux opérandes. */
    checkBinaryExpr(node: BinaryExpr, accept: ValidationAcceptor): void {
        const { left, right, operator } = node;
        if (operator === '==' || operator === '!=') {
            const a = this.typeOf(left);
            const b = this.typeOf(right);
            if (a && b && (a !== b || a === 'void')) {
                accept('error', `L'opérateur '${operator}' compare deux valeurs de même type, pas '${a}' et '${b}'.`,
                    { node, property: 'operator' });
            }
            return;
        }
        const expected: Type = operator === 'and' || operator === 'or' ? 'boolean' : 'number';
        this.expect(left, expected, `L'opérande de '${operator}'`, accept);
        this.expect(right, expected, `L'opérande de '${operator}'`, accept);
    }

    /** `-` s'applique à un nombre, `not` à un booléen. */
    checkUnaryExpr(node: UnaryExpr, accept: ValidationAcceptor): void {
        const expected: Type = node.operator === '-' ? 'number' : 'boolean';
        this.expect(node.operand, expected, `L'opérande de '${node.operator}'`, accept);
    }

    /** Vérifie le type de la valeur initiale d'une variable. */
    checkVarDecl(node: VarDecl, accept: ValidationAcceptor): void {
        this.expect(node.initialValue, node.type, `La valeur de '${node.name}'`, accept);
    }

    /** Vérifie le type de la valeur affectée à une variable. */
    checkAssignment(node: Assignment, accept: ValidationAcceptor): void {
        const variable = node.variable?.ref;
        if (variable) {
            this.expect(node.value, variable.type, `La valeur de '${variable.name}'`, accept);
        }
    }

    /** Conditions de `loop` et de `if`. */
    checkCondition(node: ConditionStructure, accept: ValidationAcceptor): void {
        this.expect(node.condition, 'boolean', 'La condition', accept);
    }

    /** Vérifie le type de la distance d'un mouvement. */
    checkMovement(node: Movement, accept: ValidationAcceptor): void {
        this.expect(node.distance, 'number', 'La distance', accept);
    }

    /** Vérifie le type de l'angle d'une rotation. */
    checkRotation(node: Rotation, accept: ValidationAcceptor): void {
        this.expect(node.angle, 'number', "L'angle", accept);
    }

    /** Vérifie le type de la vitesse d'un `setSpeed`. */
    checkSetSpeed(node: SetSpeed, accept: ValidationAcceptor): void {
        this.expect(node.speed, 'number', 'La vitesse', accept);
    }

    /** Chaque argument a le type du paramètre correspondant. */
    checkArgumentTypes(node: FunctionCall, accept: ValidationAcceptor): void {
        const fn = node.function?.ref;
        fn?.parameters.forEach((parameter, i) => {
            this.expect(node.arguments[i], parameter.type, `L'argument '${parameter.name}' de '${fn.name}'`, accept);
        });
    }

    /** Vérifie que la valeur renvoyée par une fonction correspond à son type de retour. */
    private expect(expr: Expression | undefined, expected: Type, subject: string, accept: ValidationAcceptor): void {
        const actual = this.mismatch(expr, expected);
        if (expr && actual) {
            accept('error', `${subject} doit être de type '${expected}', pas '${actual}'.`, { node: expr });
        }
    }
}
