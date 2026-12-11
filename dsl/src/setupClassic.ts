import { MonacoEditorLanguageClientWrapper, UserConfig } from 'monaco-editor-wrapper';
import { configureWorker, defineUserServices } from './setupCommon.js';
import monarchSyntax from "./syntaxes/robo-ml.monarch.js";

const defaultCode = `let void entry () {
    setSpeed(500 in mm)
    var number count = 0
    loop count < 4
    {
        count = count + 1
        square()
    }
    lateralMovements()
    nearWallsUntilUpLeft()
}
// This function moves the robot in a square pattern.
let void square() {
    Forward 200 in cm
    Clock 90
}

// This function moves the robot in a square pattern, but with a twist: it moves forward, then right, then backward, then left, creating a lateral movement pattern.
let void lateralMovements() {
    setSpeed(1000 in mm)
    Forward 2 in m
    Right 2 in m
    Backward 2 in m
    Left 2 in m
}

// This function moves the robot close to the walls until it reaches the upper left corner of the room.
let void nearWallsUntilUpLeft () {
    setSpeed(5000 in mm)
    var number turns = 0
    loop turns < 4 {
        var number d = getDistance() in cm
        Forward d - 50 in cm
        Clock 90
        turns = turns + 1
    }
}
`;

export const setupConfigClassic = (code = defaultCode): UserConfig => {
    return {
        wrapperConfig: {
            serviceConfig: defineUserServices(),
            editorAppConfig: {
                $type: 'classic',
                languageId: 'robo-ml',
                code,
                useDiffEditor: false,
                languageExtensionConfig: { id: 'langium' },
                languageDef: monarchSyntax,
                editorOptions: {
                    'semanticHighlighting.enabled': true,
                    theme: 'vs-dark'
                }
            }
        },
        languageClientConfig: configureWorker()
    };
};

export const executeClassic = async (htmlElement: HTMLElement) => {
    const userConfig = setupConfigClassic();
    const wrapper = new MonacoEditorLanguageClientWrapper();
    await wrapper.initAndStart(userConfig, htmlElement);
    return wrapper;
};
