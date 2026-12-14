import type { Program } from '../language/generated/ast.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extractDestinationAndName } from './cli-util.js';
import { compile } from '../semantics/compiler.js';

/**
 * Compile le programme en Arduino et écrit le résultat dans `<destination>/<nom>/<nom>.ino`.
 * L'IDE Arduino exige qu'un sketch soit dans un dossier portant le même nom que le fichier .ino.
 * Renvoie le chemin du fichier généré.
 */
export function generateArduino(program: Program, filePath: string, destination: string | undefined): string {
    const data = extractDestinationAndName(filePath, destination);
    const sketchFolder = path.join(data.destination, data.name);
    const generatedFilePath = path.join(sketchFolder, `${data.name}.ino`);

    fs.mkdirSync(sketchFolder, { recursive: true });
    fs.writeFileSync(generatedFilePath, compile(program));
    return generatedFilePath;
}
