import { execFileSync } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function build(source: string, output: string) {
    const compiler = resolve('node_modules/typescript/bin/tsc')
    execFileSync(process.execPath, [compiler, '-p', join(source, 'tsconfig.browser.json'), '--outDir', output], {
        stdio: 'inherit',
    })
    for (const path of ['assets', 'data', 'index.html', 'src/styles.css']) {
        cpSync(join(source, path), join(output, path), { recursive: true })
    }
}

if (import.meta.main) {
    rmSync('_site', { recursive: true, force: true })
    build('.', '_site')
}
