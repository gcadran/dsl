import { EmptyFileSystem, URI } from 'langium';
import { startLanguageServer } from 'langium/lsp';
import { BrowserMessageReader, BrowserMessageWriter, createConnection } from 'vscode-languageserver/browser.js';
import { createRoboMlServices } from './robo-ml-module.js';
import { interpret } from '../semantics/interpreter.js';
import type { Scene } from '../web/simulator/scene.js';
import type { ExecutionResult, SimulationData } from '../web/simulation-data.js';
import type { Program as AstProgram } from '../language/generated/ast.js';

declare const self: DedicatedWorkerGlobalScope;

const messageReader = new BrowserMessageReader(self);
const messageWriter = new BrowserMessageWriter(self);

const connection = createConnection(messageReader, messageWriter);

const { shared } = createRoboMlServices({ connection, ...EmptyFileSystem });

startLanguageServer(shared);

// =====================================================================
//  Partie 3 : actions personnalisées du serveur de langage
//  La page web (src/web/setup.ts) envoie des requêtes LSP 'custom/validate' et
//  'custom/execute' avec l'URI du document ouvert dans l'éditeur ; le serveur
//  (ce fichier, qui tourne dans un Web Worker) répond avec un ExecutionResult.
// =====================================================================

/**
 * Renvoie le programme du document et ses erreurs.
 * `program` n'est renseigné que s'il n'y a aucune erreur (le programme est alors exécutable).
 */
async function getProgram(uri: string): Promise<{ program?: AstProgram, errors: string[] }> {
    // La lecture attend la fin des mises à jour du document en cours.
    return shared.workspace.WorkspaceLock.read(() => {
        const document = shared.workspace.LangiumDocuments.getDocument(URI.parse(uri));
        if (!document) {
            return { errors: ['Document introuvable.'] };
        }
        // Les diagnostics regroupent erreurs de syntaxe, de liaison (référence inconnue) et de validation.
        // severity === 1 correspond à DiagnosticSeverity.Error (on ignore les warnings, ex. camelCase).
        const errors = (document.diagnostics ?? [])
            .filter(d => d.severity === 1)
            .map(d => `Ligne ${d.range.start.line + 1} : ${d.message}`);
        // parseResult.value = racine de l'AST (le nœud Program)
        return { program: errors.length === 0 ? document.parseResult.value as AstProgram : undefined, errors };
    });
}

/**
 * Convertit la scène en objets simples pour l'envoyer à la page.
 * Les messages LSP sont transmis en JSON : on ne peut pas envoyer directement les classes du
 * simulateur (méthodes perdues, et `Robot.scene` pointe vers la scène qui contient le robot :
 * référence circulaire impossible à sérialiser). On ne garde donc que les champs utiles.
 */
function toSimulationData(scene: Scene): SimulationData {
    return {
        size: { ...scene.size },
        entities: scene.entities.map(e => ({ type: e.type, pos: { ...e.pos }, size: { ...e.size } })),
        // Après l'exécution, scene.robot est à sa position FINALE : la position de départ de
        // l'animation est celle du premier Timestamp (enregistré à t = 0 par BaseScene).
        robot: { pos: { ...scene.timestamps[0].pos }, size: { ...scene.robot.size }, rad: scene.timestamps[0].rad },
        timestamps: scene.timestamps.map(t => ({ time: t.time, pos: { ...t.pos }, rad: t.rad }))
    };
}

/** Bouton « Parse and Validate » : renvoie seulement la liste des erreurs (vide si le programme est valide). */
connection.onRequest('custom/validate', async (uri: string): Promise<ExecutionResult> => {
    const { errors } = await getProgram(uri);
    return { errors };
});

/** Bouton « Execute Simulation » : exécute le programme s'il est valide et renvoie la simulation à rejouer. */
connection.onRequest('custom/execute', async (uri: string): Promise<ExecutionResult> => {
    const { program, errors } = await getProgram(uri);
    if (!program) {
        return { errors }; // programme invalide : on n'exécute rien
    }
    // Une nouvelle scène (BaseScene) est créée à chaque exécution.
    // En cas d'erreur d'exécution, on renvoie quand même la simulation jusqu'à l'erreur.
    const { scene, error } = interpret(program);
    return { errors: error ? [error] : [], simulation: toSimulationData(scene) };
});
