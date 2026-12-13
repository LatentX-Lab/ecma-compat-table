import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, join } from 'node:path'

// Both local builds and Pages use the same transform without executing browser code.
export function writeAsset(directory: string, path: string, data: Buffer) {
    const destination = join(directory, path.replace(/\.mts$/, '.mjs'))
    mkdirSync(dirname(destination), { recursive: true })
    writeFileSync(destination, path.endsWith('.mts') ? stripTypeScriptTypes(data.toString('utf8')) : data)
}

if (import.meta.main) {
    writeAsset('_site', 'index.html', readFileSync('index.html'))
    for (const directory of ['src', 'assets', 'data']) {
        for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
            const path = join(file.parentPath, file.name)
            if (file.isFile() && !path.split(/[\\/]/).some(part => part.startsWith('.'))) {
                writeAsset('_site', path, readFileSync(path))
            }
        }
    }
}
