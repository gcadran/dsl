import { AstUtils, type ValidationAcceptor, type ValidationChecks } from 'langium';
import {
    isReturn,
    type EntryFunction,
    type FunctionCall,
    type FunctionDecl,
    type Parameter,
    type Return,
    type RoboMlAstType,
    type VarDecl,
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
        for (const ret of returns.filter(r => !r.value)) {
            accept('error', `La fonction '${fn.name}' doit renvoyer une valeur de type '${fn.returnType}'.`,
                { node: ret });
        }
    }

    /** Règle 2 bis (erreur) : la fonction d'entrée est 'void', elle ne renvoie rien. */
    checkEntryReturns(entry: EntryFunction, accept: ValidationAcceptor): void {
        for (const ret of collectReturns(entry).filter(r => r.value)) {
            accept('error', `La fonction 'entry' est 'void' : elle ne peut pas renvoyer de valeur.`,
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
    return AstUtils.streamAllContents(fn.body).filter(isReturn).toArray();
}
