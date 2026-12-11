import { AstUtils, type ValidationAcceptor, type ValidationChecks } from 'langium';
import {
    isReturn,
    type BinaryExpr,
    type EntryFunction,
    type Expression,
    type FunctionCall,
    type FunctionDecl,
    type Parameter,
    type Return,
    type ReturnType,
    type RoboMlAstType,
    type UnaryExpr,
    type VarDecl,
    type VarRef,
} from './generated/ast.js';
import type { RoboMlServices } from './robo-ml-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: RoboMlServices) {
    const registry = services.validation.ValidationRegistry;
    const validator = services.validation.RoboMlValidator;
    const checks: ValidationChecks<RoboMlAstType> = {
        FunctionCall: validator.checkArgumentCount,
        FunctionDecl: [validator.checkReturns, validator.checkCamelCase],
        EntryFunction: validator.checkEntryReturns,
        VarDecl: validator.checkCamelCase,
        Parameter: validator.checkCamelCase,
    };
    registry.register(checks, validator);
}

const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/;

/**
 * Implementation of custom validations.
 */
export class RoboMlValidator {

    /** Règle 1 (erreur) : un appel doit donner autant d'arguments que la fonction a de paramètres. */
    checkArgumentCount(call: FunctionCall, accept: ValidationAcceptor): void {
        const fn = call.function.ref;
        if (!fn) {
            return; // référence non résolue : Langium signale déjà l'erreur
        }
        const expected = fn.parameters.length;
        const given = call.arguments.length;
        if (given !== expected) {
            accept('error', `La fonction '${fn.name}' attend ${expected} argument(s), mais ${given} ont été donné(s).`,
                { node: call, property: 'function' });
        }
    }

    /** Règle 2 (erreur) : les `return` doivent correspondre au type de retour de la fonction. */
    checkReturns(fn: FunctionDecl, accept: ValidationAcceptor): void {
        const returns = collectReturns(fn);
        if (fn.returnType === 'void') {
            for (const ret of returns.filter(r => r.value)) {
                accept('error', `La fonction '${fn.name}' est 'void' : elle ne peut pas renvoyer de valeur.`,
                    { node: ret, property: 'value' });
            }
            return;
        }
        if (returns.length === 0) {
            accept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}'.`,
                { node: fn, property: 'name' });
        }
        for (const ret of returns) {
            if (!ret.value) {
                accept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}'.`,
                    { node: ret });
                continue;
            }
            const actual = typeOf(ret.value);
            if (actual !== fn.returnType) {
                accept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}', pas '${actual}'.`,
                    { node: ret, property: 'value' });
            }
        }
    }

    /** Règle 2 bis (erreur) : si la fonction est 'void', elle ne renvoie rien. */
    checkEntryReturns(entry: EntryFunction, accept: ValidationAcceptor): void {
        for (const ret of collectReturns(entry).filter(r => r.value)) {
            accept('error', `La fonction est 'void' : elle ne peut pas renvoyer de valeur.`,
                { node: ret, property: 'value' });
        }
    }

    /** Règle 3 (avertissement) : les noms de fonctions, variables et paramètres sont en camelCase. */
    checkCamelCase(node: FunctionDecl | VarDecl | Parameter, accept: ValidationAcceptor): void {
        if (node.name && !CAMEL_CASE.test(node.name)) {
            accept('warning', `Le nom '${node.name}' devrait être en camelCase (ex. : maVariable).`,
                { node, property: 'name' });
        }
    }

}

function collectReturns(fn: FunctionDecl | EntryFunction): Return[] {
    // pendant la frappe, le corps de la fonction peut ne pas encore exister
    return fn.body ? AstUtils.streamAllContents(fn.body).filter(isReturn).toArray() : [];
}

/**
 * Type d'une expression, déduit de la brique qui la compose.
 * Renvoie undefined quand on ne peut pas le savoir (référence non résolue).
 */
function typeOf(expr: Expression): ReturnType | undefined {
    switch (expr.$type) {
        case 'NumberLiteral':
        case 'GetDistance':
        case 'GetTimestamp':
            return 'number';
        case 'BooleanLiteral':
            return 'boolean';
        case 'BinaryExpr':
            return ['+', '-', '*', '/'].includes((expr as BinaryExpr).operator) ? 'number' : 'boolean';
        case 'UnaryExpr':
            return (expr as UnaryExpr).operator === '-' ? 'number' : 'boolean';
        case 'VarRef':
            return (expr as VarRef).variable.ref?.type;
        case 'FunctionCall':
            return (expr as FunctionCall).function.ref?.returnType;
    }
    return undefined;
}
