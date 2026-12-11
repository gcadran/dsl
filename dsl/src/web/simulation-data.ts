// Données échangées entre le serveur de langage et la page : uniquement des objets simples.

export type Point = { x: number, y: number };

export type SimulationData = {
    size: Point,
    entities: Array<{ type: string, pos: Point, size: Point }>,
    robot: { pos: Point, size: Point, rad: number },
    timestamps: Array<{ time: number, pos: Point, rad: number }>
}

export type ExecutionResult = {
    /** Erreurs du programme : de validation (rien n'est exécuté) ou d'exécution. */
    errors: string[],
    simulation?: SimulationData
}
