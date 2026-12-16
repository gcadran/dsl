import { type ValidationAcceptor, type ValidationChecks } from 'langium';
import {
    isFunctionDecl, isIf, isLoop, isVarDecl,
    type Block,
    type EntryFunction,
    type FunctionCall,
    type FunctionDecl,
    type Parameter,
    type Program,
    type RoboMlAstType,
    type VarDecl,
} from './generated/ast.js';
import { registerVisitorAsValidator } from '../semantics/robo-ml-visitor.js';
import { TypeChecker } from '../semantics/type-checker.js';
import type { RoboMlServices } from './robo-ml-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: RoboMlServices) {
    const registry = services.validation.ValidationRegistry;
    const validator = services.validation.RoboMlValidator;
    const checks: ValidationChecks<RoboMlAstType> = {
        FunctionCall: validator.checkArgumentCount,
        FunctionDecl: [validator.checkCamelCase, validator.checkUniqueVariables],
        EntryFunction: validator.checkUniqueVariables,
        Program: validator.checkUniqueFunctions,
        VarDecl: [validator.checkCamelCase, validator.checkInitialValue],
        Parameter: validator.checkCamelCase,
    };
    registry.register(checks, validator);

    // Règles de typage (dont les `return`) : un visiteur qui parcourt tout le programme.
    registerVisitorAsValidator(new TypeChecker(), services);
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

    /**
     * Règle 4 (erreur) : un paramètre ou une variable ne peut pas être redéclaré là où son nom est
     * déjà visible, sinon on ne sait pas lequel est utilisé. Deux blocs frères peuvent réutiliser un nom.
     */
    checkUniqueVariables(fn: FunctionDecl | EntryFunction, accept: ValidationAcceptor): void {
        const declare = (node: Parameter | VarDecl, visible: Set<string>) => {
            if (visible.has(node.name)) {
                accept('error', `Le nom '${node.name}' est déjà déclaré.`, { node, property: 'name' });
            }
            visible.add(node.name);
        };
        const visit = (block: Block | undefined, outer: Set<string>) => {
            const visible = new Set(outer); // ce qui est déclaré ici disparaît à la fin du bloc
            for (const statement of block?.statements ?? []) {
                if (isVarDecl(statement)) {
                    declare(statement, visible);
                } else if (isLoop(statement)) {
                    visit(statement.body, visible);
                } else if (isIf(statement)) {
                    visit(statement.body, visible);
                    visit(statement.elseBlock, visible);
                }
            }
        };
        const parameters = new Set<string>();
        if (isFunctionDecl(fn)) {
            fn.parameters.forEach(parameter => declare(parameter, parameters));
        }
        visit(fn.body, parameters);
    }

    /** Règle 5 (erreur) : deux fonctions ne peuvent pas porter le même nom. */
    checkUniqueFunctions(program: Program, accept: ValidationAcceptor): void {
        const names = new Set<string>();
        for (const fn of program.functions) {
            if (names.has(fn.name)) {
                accept('error', `La fonction '${fn.name}' est déjà déclarée.`, { node: fn, property: 'name' });
            }
            names.add(fn.name);
        }
    }

    /** Règle 6 (avertissement) : une variable sans valeur initiale vaut 0 ou false, ce qui peut être un oubli. */
    checkInitialValue(node: VarDecl, accept: ValidationAcceptor): void {
        if (node.name && !node.initialValue) {
            const value = node.type === 'number' ? '0' : 'false';
            accept('warning', `La variable '${node.name}' n'a pas de valeur initiale : elle vaudra ${value}.`,
                { node, property: 'name' });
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
