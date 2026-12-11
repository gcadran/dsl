import { EmptyFileSystem, URI } from 'langium';
import { startLanguageServer } from 'langium/lsp';
import { BrowserMessageReader, BrowserMessageWriter, createConnection } from 'vscode-languageserver/browser.js';
import { createRoboMlServices } from './robo-ml-module.js';
import { interpret } from '../semantics/interpreter.js';
import type { Scene } from '../web/simulator/scene.js';
import type { ExecutionResult, SimulationData } from '../web/simulation-data.js';

declare const self: DedicatedWorkerGlobalScope;

const messageReader = new BrowserMessageReader(self);
const messageWriter = new BrowserMessageWriter(self);

const connection = createConnection(messageReader, messageWriter);

const { shared } = createRoboMlServices({ connection, ...EmptyFileSystem });

startLanguageServer(shared);

/** Renvoie le programme du document et ses erreurs. */
async function getProgram(uri: string): Promise<{ program?: unknown, errors: string[] }> {
    // La lecture attend la fin des mises à jour du document en cours.
    return shared.workspace.WorkspaceLock.read(() => {
        const document = shared.workspace.LangiumDocuments.getDocument(URI.parse(uri));
        if (!document) {
            return { errors: ['Document introuvable.'] };
        }
        const errors = (document.diagnostics ?? [])
            .filter(d => d.severity === 1)
            .map(d => `Ligne ${d.range.start.line + 1} : ${d.message}`);
        return { program: errors.length === 0 ? document.parseResult.value : undefined, errors };
    });
}

function toSimulationData(scene: Scene): SimulationData {
    return {
        size: { ...scene.size },
        entities: scene.entities.map(e => ({ type: e.type, pos: { ...e.pos }, size: { ...e.size } })),
        robot: { pos: { ...scene.timestamps[0].pos }, size: { ...scene.robot.size }, rad: scene.timestamps[0].rad },
        timestamps: scene.timestamps.map(t => ({ time: t.time, pos: { ...t.pos }, rad: t.rad }))
    };
}

connection.onRequest('custom/validate', async (uri: string): Promise<ExecutionResult> => {
    const { errors } = await getProgram(uri);
    return { errors };
});

connection.onRequest('custom/execute', async (uri: string): Promise<ExecutionResult> => {
    const { program, errors } = await getProgram(uri);
    if (!program) {
        return { errors };
    }
    const { scene, error } = interpret(program);
    return { errors: error ? [error] : [], simulation: toSimulationData(scene) };
});
