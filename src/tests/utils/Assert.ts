namespace Assert {
    interface Options {
        message?: string,
        skip?: number,
    }

    export function assert(
        assertion: boolean,
        { message, skip=0 }: Options = {},
    ) {
        if (assertion) {
            return;
        }

        if (message != undefined) {
            console.assert(assertion, message);
        } else {
            console.assert(assertion);
        }

        console.log(getStackTrace(skip+1));

        console.log("Random branches:");
        if (runLog !== undefined) {
            for (const message of runLog) {
                console.log("    " + message);
            }
        }

        process.exit(1);
    }

    function getStackTrace(skip: number) {
        return new Error().stack!.split("\n").slice(skip+2).join("\n");
    }

    function appendMessage(base: string, message?: string) {
        if (message === undefined) {
            return base;
        }
        return `${base}
    Message: ${message}`;
    }

    function buildMessage(actual: any, expected: any, header: string, message?: string) {
        return appendMessage(
            `${header}
    Expected: ${expected}
    Actual: ${actual}`,
            message,
        );
    }

    export function equal(
        actual: any,
        expected: any,
        { message, skip=0 }: Options = {},
    ) {
        assert(
            expected === actual,
            {
                message: buildMessage(actual, expected, "Values not equal", message),
                skip: skip + 1,
            },
        );
    }

    export function equalArrays(
        actual: any[],
        expected: any[],
        { message, skip=0 }: Options = {},
    ) {
        assert(
            actual.length === expected.length && actual.every((item, index) => item === expected[index]),
            {
                message: buildMessage(actual, expected, "Arrays not equal", message),
                skip: skip + 1,
            },
        );
    }

    export function between(
        actual: any,
        min: any,
        max: any,
        { message, skip=0 }: Options = {},
    ) {
        assert(
            actual >= min && actual <= max,
            {
                message: buildMessage(actual, `[${min}, ${max}]`, "Value not in range", message),
                skip: skip + 1,
            },
        );
    }







}
