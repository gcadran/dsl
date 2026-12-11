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
    const win = window as any;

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

    function showErrors(errors: string[]) {
        const body = errorModal.querySelector(".modal-body")!;
        body.replaceChildren(...errors.map(error => {
            const line = document.createElement("p");
            line.textContent = error;
            return line;
        }));
        errorModal.style.display = "block";
    }

    function setupSimulator(simulation: SimulationData) {
        const factor = 1000 / Math.max(simulation.size.x, simulation.size.y);

        win.entities = simulation.entities.map(({ type, pos, size }) => {
            const Shape = type === "Block" ? Block : Wall;
            return new Shape(pos.x * factor, pos.y * factor, size.x * factor, size.y * factor, p5);
        });

        win.scene = simulation;
        win.resetSimulation();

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
        if (simulation) {
            setupSimulator(simulation);
        }
        if (errors.length > 0) {
            showErrors(errors);
        }
    };

    document.querySelectorAll<HTMLInputElement>("#buttons input").forEach(button => button.disabled = false);
}
