import type { Program } from '../language/generated/ast.js';
import chalk from 'chalk';
import { Command } from 'commander';
import { RoboMlLanguageMetaData } from '../language/generated/module.js';
import { createRoboMlServices } from '../language/robo-ml-module.js';
import { extractAstNode, extractDocument } from './cli-util.js';
import { generateArduino } from './generator.js';
import { NodeFileSystem } from 'langium/node';
import * as url from 'node:url';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
const __dirname = url.fileURLToPath(new URL('.', import.meta.url));

const packagePath = path.resolve(__dirname, '..', '..', 'package.json');
const packageContent = await fs.readFile(packagePath, 'utf-8');

/**
 * Analyse et valide un programme sans rien générer.
 * `extractDocument` affiche les erreurs (syntaxe et validation) et arrête la commande s'il y en a.
 */
export const parseAndValidateAction = async (fileName: string): Promise<void> => {
    const services = createRoboMlServices(NodeFileSystem).RoboMl;
    const document = await extractDocument(fileName, services);
    const parseResult = document.parseResult;
    if (parseResult.lexerErrors.length === 0 && parseResult.parserErrors.length === 0) {
        console.log(chalk.green(`Parsed and validated ${fileName} successfully!`));
    } else {
        console.log(chalk.red(`Failed to parse and validate ${fileName}!`));
        process.exit(1);
    }
};

/** Compile un programme RoboML en sketch Arduino (.ino). */
export const compileAction = async (fileName: string, opts: GenerateOptions): Promise<void> => {
    const services = createRoboMlServices(NodeFileSystem).RoboMl;
    const model = await extractAstNode<Program>(fileName, services);
    const generatedFilePath = generateArduino(model, fileName, opts.destination);
    console.log(chalk.green(`Arduino code generated successfully: ${generatedFilePath}`));
};

export type GenerateOptions = {
    destination?: string;
}

export default function(): void {
    const program = new Command();

    program.version(JSON.parse(packageContent).version);

    const fileExtensions = RoboMlLanguageMetaData.fileExtensions.join(', ');
    program
        .command('parseAndValidate')
        .argument('<file>', `source file (possible file extensions: ${fileExtensions})`)
        .description('parses and validates a RoboML program, without generating anything')
        .action(parseAndValidateAction);

    program
        .command('compile')
        .alias('generate')
        .argument('<file>', `source file (possible file extensions: ${fileExtensions})`)
        .option('-d, --destination <dir>', 'destination directory of generating (default: ./generated)')
        .description('compiles a RoboML program to an Arduino sketch (<destination>/<name>/<name>.ino)')
        .action(compileAction);

    program.parse(process.argv);
}
