import type { MonacoLanguageClient } from 'monaco-languageclient';
import { Wall } from './lib/wall.js';
import { Block } from './lib/block.js';
import { Robot } from './lib/robot.js';
import p5 from "./lib/sketch.js";
import type { ExecutionResult, SimulationData } from './simulation-data.js';

/**
 * Function to setup the simulator and the exchanges between the client and the server.
 * @param client the Monaco client, used to send requests.
 * @param uri the URI of the document, useful for the server to know which document is currently being edited.
 */
export function setup(client: MonacoLanguageClient, uri: string) {
    // Les fonctions et données partagées avec sketch.ts (p5) et les boutons de index.html
    // passent par l'objet global `window`.
    const win = window as any;

    // Fenêtres modales de index.html : fermeture par la croix ou par un clic en dehors.
    const errorModal = document.getElementById("errorModal")!;
    const validModal = document.getElementById("validModal")!;
    for (const modal of [errorModal, validModal]) {
        modal.querySelector<HTMLElement>(".close")!.onclick = () => modal.style.display = "none";
    }
    window.onclick = (event) => {
        if (event.target === validModal || event.target === errorModal) {
            (event.target as HTMLElement).style.display = "none";
        }
    };

    /** Affiche une erreur par ligne dans la modale d'erreurs (textContent : pas d'injection HTML). */
    function showErrors(errors: string[]) {
        const body = errorModal.querySelector(".modal-body")!;
        body.replaceChildren(...errors.map(error => {
            const line = document.createElement("p");
            line.textContent = error;
            return line;
        }));
        errorModal.style.display = "block";
    }

    /** Prépare l'affichage p5 à partir de la simulation calculée par le serveur. */
    function setupSimulator(simulation: SimulationData) {
        // Le canvas fait 1000 px et la scène est en mm (10 000 mm par défaut) :
        // `factor` convertit les mm en pixels.
        const factor = 1000 / Math.max(simulation.size.x, simulation.size.y);

        // Murs et blocs : leurs coordonnées sont converties en pixels dès maintenant.

        win.entities = simulation.entities.map(({ type, pos, size }) => {
            const Shape = type === "Block" ? Block : Wall;
            return new Shape(pos.x * factor, pos.y * factor, size.x * factor, size.y * factor, p5);
        });

        // sketch.ts lit win.scene.timestamps à chaque image pour animer le robot ;
        // resetSimulation remet l'animation au premier Timestamp.
        win.scene = simulation;
        win.resetSimulation();

        // Robot affiché : contrairement aux murs, sa position reste en mm (les Timestamps sont en mm)
        // et c'est Robot.show() qui la multiplie par `factor` au moment du dessin.

        const { robot } = simulation;
        win.p5robot = new Robot(
            factor,
            robot.pos.x,
            robot.pos.y,
            robot.size.x * factor,
            robot.size.y * factor,
            robot.rad,
            p5
        );
    }

    // Boutons de index.html (onclick="window.validate()" / "window.execute()").
    // sendRequest envoie une requête LSP au serveur (main-browser.ts) et attend sa réponse.
    win.validate = async () => {
        const { errors } = await client.sendRequest<ExecutionResult>('custom/validate', uri);
        if (errors.length > 0) {
            showErrors(errors);
        } else {
            validModal.style.display = "block";
        }
    };

    win.execute = async () => {
        const { errors, simulation } = await client.sendRequest<ExecutionResult>('custom/execute', uri);
        // Même avec une erreur d'exécution, on rejoue ce que le robot a fait avant l'erreur.
        if (simulation) {
            setupSimulator(simulation);
        }
        if (errors.length > 0) {
            showErrors(errors);
        }
    };

    // Les boutons sont désactivés dans le HTML tant que le client LSP n'est pas prêt.
    document.querySelectorAll<HTMLInputElement>("#buttons input").forEach(button => button.disabled = false);
}
