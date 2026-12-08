var Module = typeof Module != "undefined" ? Module : {};

// The native startup trace lists command-line arguments, including credentials.
var readingStartupArguments = false;
function workerPrint(message) {
    const safe = [];
    for (const line of String(message).split('\n')) {
        if (line.includes('Main received args:')) {
            readingStartupArguments = true;
            continue;
        }
        if (readingStartupArguments && (!line || /^\s/.test(line))) continue;
        readingStartupArguments = false;
        safe.push(line);
    }
    if (!safe.length) return;
    const text = safe.join('\n');
    console.log(text);
    try {
        postMessage({ luantiLog: `${text}` });
    } catch (e) {
        // The line still reached the javascript console.
    }
}

Module['print'] = workerPrint;
Module['printErr'] = workerPrint;

// SDL_ShowSimpleMessageBox calls alert(), which dedicated workers do not have.
// Forward its native title and message through the same log as engine startup.
self.alert = message => workerPrint('[SDL] ' + String(message));

importScripts('luanti.js');
